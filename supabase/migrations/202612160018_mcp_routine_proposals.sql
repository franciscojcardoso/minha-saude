-- Proposals carry the reviewed before/after state; applying fails if a routine changed meanwhile.
create table public.mcp_routine_proposals (
 owner_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null, request jsonb not null, changes jsonb not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '24 hours',
 decided_at timestamptz, applied_count integer, primary key(owner_id,id)
);
alter table public.mcp_routine_proposals enable row level security;
create policy mcp_routine_proposals_select_owner on public.mcp_routine_proposals for select to authenticated using(owner_id=auth.uid());
revoke all on public.mcp_routine_proposals from public,anon,authenticated;
grant select on public.mcp_routine_proposals to authenticated;

create function public.propose_mcp_routines_scoped(p_hash text,p_id uuid,p_routines jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid; v_old public.mcp_routine_proposals%rowtype; v_item jsonb; v_existing public.medication_routines%rowtype; v_before jsonb; v_after jsonb; v_changes jsonb:='[]'::jsonb; v_id uuid; v_start date; v_end date; v_notes text; v_times text[]; v_days integer[];
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Serviço obrigatório'; end if;
 select owner_id into v_owner from public.mcp_access_tokens where token_hash=p_hash and can_propose and revoked_at is null and expires_at>now() for share;
 if v_owner is null then raise exception 'Credencial inválida ou sem permissão'; end if;
 if p_id is null or pg_catalog.jsonb_typeof(p_routines) is distinct from 'array' or pg_catalog.jsonb_array_length(p_routines) not between 1 and 20 or pg_catalog.octet_length(p_routines::text)>65536 then raise exception 'Proposta inválida'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mcp-routines:'||v_owner::text,0));
 select * into v_old from public.mcp_routine_proposals where owner_id=v_owner and id=p_id;
 if found then
  if v_old.request is distinct from p_routines then raise exception 'Identificador já usado para outra proposta'; end if;
  return pg_catalog.jsonb_build_object('id',v_old.id,'status',v_old.status,'expires_at',v_old.expires_at);
 end if;
 if (select count(*) from public.mcp_routine_proposals where owner_id=v_owner and status='pending' and expires_at>now())>=20 then raise exception 'Limite de propostas pendentes'; end if;
 if exists(select 1 from pg_catalog.jsonb_array_elements(p_routines) r where r ? 'id' group by (r->>'id')::uuid having count(*)>1) then raise exception 'Rotina duplicada'; end if;
 for v_item in select value from pg_catalog.jsonb_array_elements(p_routines) loop
  if pg_catalog.jsonb_typeof(v_item) is distinct from 'object' or (v_item-array['id','title','quantity','times','days','startDate','endDate','notes']) <> '{}'::jsonb or pg_catalog.jsonb_typeof(v_item->'title') is distinct from 'string' or length(btrim(v_item->>'title')) not between 1 and 200 or pg_catalog.jsonb_typeof(v_item->'quantity') is distinct from 'string' or length(v_item->>'quantity')>150 or pg_catalog.jsonb_typeof(v_item->'times') is distinct from 'array' or pg_catalog.jsonb_typeof(v_item->'days') is distinct from 'array' or (v_item ? 'notes' and (pg_catalog.jsonb_typeof(v_item->'notes') is distinct from 'string' or length(v_item->>'notes')>1000)) then raise exception 'Rotina inválida'; end if;
  if exists(select 1 from pg_catalog.jsonb_array_elements(v_item->'times') t where pg_catalog.jsonb_typeof(t)<>'string' or (t #>> '{}') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') or exists(select 1 from pg_catalog.jsonb_array_elements(v_item->'days') d where pg_catalog.jsonb_typeof(d)<>'number' or (d #>> '{}') !~ '^[0-6]$') then raise exception 'Horários ou dias inválidos'; end if;
  select array_agg(t #>> '{}') into v_times from pg_catalog.jsonb_array_elements(v_item->'times') t;
  select array_agg((d #>> '{}')::integer) into v_days from pg_catalog.jsonb_array_elements(v_item->'days') d;
  if coalesce(cardinality(v_times),0) not between 1 and 24 or coalesce(cardinality(v_days),0) not between 1 and 7 or cardinality(v_times)<>(select count(distinct x) from unnest(v_times) x) or cardinality(v_days)<>(select count(distinct x) from unnest(v_days) x) then raise exception 'Horários ou dias duplicados ou ausentes'; end if;
  if (v_item ? 'startDate' and (pg_catalog.jsonb_typeof(v_item->'startDate') is distinct from 'string' or (v_item->>'startDate') !~ '^\d{4}-\d{2}-\d{2}$')) or (v_item ? 'endDate' and pg_catalog.jsonb_typeof(v_item->'endDate')<>'null' and (pg_catalog.jsonb_typeof(v_item->'endDate') is distinct from 'string' or (v_item->>'endDate') !~ '^\d{4}-\d{2}-\d{2}$')) then raise exception 'Data inválida'; end if;
  v_id:=null; v_before:=null;
  if v_item ? 'id' then
   v_id:=(v_item->>'id')::uuid;
   if v_id is null then raise exception 'Identificador inválido'; end if;
   select * into v_existing from public.medication_routines where owner_id=v_owner and id=v_id;
   if not found then raise exception 'Rotina não encontrada'; end if;
   v_before:=pg_catalog.to_jsonb(v_existing)-'owner_id';
  end if;
  if v_item ? 'startDate' then v_start:=(v_item->>'startDate')::date; elsif v_id is not null then v_start:=v_existing.start_date; else raise exception 'Informe data inicial da nova rotina'; end if;
  if v_start is null then raise exception 'Data inicial inválida'; end if;
  if v_item ? 'endDate' then v_end:=(v_item->>'endDate')::date; elsif v_id is not null then v_end:=v_existing.end_date; else v_end:=null; end if;
  if v_end is not null and v_end<v_start then raise exception 'Data final inválida'; end if;
  if v_item ? 'notes' then v_notes:=v_item->>'notes'; elsif v_id is not null then v_notes:=v_existing.notes; else v_notes:=''; end if;
  v_after:=pg_catalog.jsonb_build_object('id',v_id,'title',btrim(v_item->>'title'),'quantity',v_item->>'quantity','times',v_times,'days',v_days,'start_date',v_start,'end_date',v_end,'notes',v_notes,'active',case when v_id is null then true else v_existing.active end);
  v_changes:=v_changes||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('before',v_before,'after',v_after));
 end loop;
 insert into public.mcp_routine_proposals(owner_id,id,request,changes) values(v_owner,p_id,p_routines,v_changes) returning * into v_old;
 return pg_catalog.jsonb_build_object('id',v_old.id,'status',v_old.status,'expires_at',v_old.expires_at);
end $$;

create function public.decide_mcp_routines(p_id uuid,p_approve boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_proposal public.mcp_routine_proposals%rowtype; v_change jsonb; v_before jsonb; v_after jsonb; v_existing public.medication_routines%rowtype; v_count integer:=0;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if p_id is null or p_approve is null then raise exception 'Decisão inválida'; end if;
 select * into v_proposal from public.mcp_routine_proposals where owner_id=v_owner and id=p_id for update;
 if not found then raise exception 'Proposta não encontrada'; end if;
 if v_proposal.status<>'pending' then return pg_catalog.jsonb_build_object('status',v_proposal.status,'applied',v_proposal.applied_count); end if;
 if v_proposal.expires_at<=now() then raise exception 'Proposta expirada'; end if;
 if p_approve then
  for v_change in select value from pg_catalog.jsonb_array_elements(v_proposal.changes) loop
   v_before:=v_change->'before';v_after:=v_change->'after';
   if v_before <> 'null'::jsonb then
    select * into v_existing from public.medication_routines where owner_id=v_owner and id=(v_after->>'id')::uuid for update;
    if not found or (pg_catalog.to_jsonb(v_existing)-'owner_id') is distinct from v_before then raise exception 'Uma rotina mudou desde a proposta; solicite nova revisão'; end if;
    update public.medication_routines set title=v_after->>'title',quantity=v_after->>'quantity',times=array(select pg_catalog.jsonb_array_elements_text(v_after->'times')),days=array(select (x #>> '{}')::integer from pg_catalog.jsonb_array_elements(v_after->'days') x),start_date=(v_after->>'start_date')::date,end_date=(v_after->>'end_date')::date,notes=v_after->>'notes' where owner_id=v_owner and id=v_existing.id;
   else
    insert into public.medication_routines(owner_id,title,quantity,times,days,start_date,end_date,active,notes) values(v_owner,v_after->>'title',v_after->>'quantity',array(select pg_catalog.jsonb_array_elements_text(v_after->'times')),array(select (x #>> '{}')::integer from pg_catalog.jsonb_array_elements(v_after->'days') x),(v_after->>'start_date')::date,(v_after->>'end_date')::date,true,v_after->>'notes');
   end if;
   v_count:=v_count+1;
  end loop;
  update public.mcp_routine_proposals set status='approved',decided_at=now(),applied_count=v_count where owner_id=v_owner and id=p_id;
  return pg_catalog.jsonb_build_object('status','approved','applied',v_count);
 end if;
 update public.mcp_routine_proposals set status='rejected',decided_at=now(),applied_count=0 where owner_id=v_owner and id=p_id;
 return pg_catalog.jsonb_build_object('status','rejected','applied',0);
end $$;
revoke all on function public.propose_mcp_routines_scoped(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.propose_mcp_routines_scoped(text,uuid,jsonb) to service_role;
revoke all on function public.decide_mcp_routines(uuid,boolean) from public,anon;
grant execute on function public.decide_mcp_routines(uuid,boolean) to authenticated;
