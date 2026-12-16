-- MCP can submit proposals, but only the account holder can review and apply them in the app.
create table public.mcp_record_proposals (
 owner_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null, records jsonb not null,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '24 hours',
 decided_at timestamptz, inserted_count integer,
 primary key(owner_id,id)
);
alter table public.mcp_record_proposals enable row level security;
create policy mcp_proposals_select_owner on public.mcp_record_proposals for select to authenticated using(owner_id=auth.uid());
revoke all on public.mcp_record_proposals from public,anon,authenticated;
grant select on public.mcp_record_proposals to authenticated;

create function public.propose_mcp_records(p_id uuid,p_records jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_old public.mcp_record_proposals%rowtype; v_item jsonb;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if p_id is null or pg_catalog.jsonb_typeof(p_records) is distinct from 'array' or pg_catalog.jsonb_array_length(p_records) not between 1 and 50 or pg_catalog.octet_length(p_records::text)>65536 then raise exception 'Proposta inválida'; end if;
 for v_item in select value from pg_catalog.jsonb_array_elements(p_records) loop
  if pg_catalog.jsonb_typeof(v_item) is distinct from 'object' or (v_item - array['kind','at','data']) <> '{}'::jsonb or v_item->>'kind' not in ('glucose','pressure','appointment','exam','exercise','medication','wellbeing','meal') or v_item->>'kind' is null or pg_catalog.jsonb_typeof(v_item->'data') is distinct from 'object' or coalesce(v_item->>'at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$' then raise exception 'Registro inválido'; end if;
  perform (v_item->>'at')::timestamptz;
  if exists(select 1 from pg_catalog.jsonb_each(v_item->'data') f where pg_catalog.jsonb_typeof(f.value)<>'string' or length(f.value #>> '{}')>4000) then raise exception 'Campo inválido'; end if;
 end loop;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mcp-proposal:'||v_owner::text,0));
 select * into v_old from public.mcp_record_proposals where owner_id=v_owner and id=p_id;
 if found then
  if v_old.records is distinct from p_records then raise exception 'Identificador já usado para outra proposta'; end if;
  return pg_catalog.jsonb_build_object('id',v_old.id,'status',v_old.status,'expires_at',v_old.expires_at);
 end if;
 if (select count(*) from public.mcp_record_proposals where owner_id=v_owner and status='pending' and expires_at>now())>=20 then raise exception 'Limite de propostas pendentes'; end if;
 insert into public.mcp_record_proposals(owner_id,id,records) values(v_owner,p_id,p_records) returning * into v_old;
 return pg_catalog.jsonb_build_object('id',v_old.id,'status',v_old.status,'expires_at',v_old.expires_at);
end $$;

create function public.decide_mcp_records(p_id uuid,p_approve boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_proposal public.mcp_record_proposals%rowtype; v_count integer;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if p_id is null or p_approve is null then raise exception 'Decisão inválida'; end if;
 select * into v_proposal from public.mcp_record_proposals where owner_id=v_owner and id=p_id for update;
 if not found then raise exception 'Proposta não encontrada'; end if;
 if v_proposal.status<>'pending' then return pg_catalog.jsonb_build_object('status',v_proposal.status,'inserted',v_proposal.inserted_count); end if;
 if v_proposal.expires_at<=now() then raise exception 'Proposta expirada'; end if;
 if p_approve then
  insert into public.health_records(owner_id,kind,at,data)
  select v_owner,x.kind,x.at,x.data from pg_catalog.jsonb_to_recordset(v_proposal.records) as x(kind text,at timestamptz,data jsonb);
  get diagnostics v_count = row_count;
  update public.mcp_record_proposals set status='approved',decided_at=now(),inserted_count=v_count where owner_id=v_owner and id=p_id;
  return pg_catalog.jsonb_build_object('status','approved','inserted',v_count);
 end if;
 update public.mcp_record_proposals set status='rejected',decided_at=now(),inserted_count=0 where owner_id=v_owner and id=p_id;
 return pg_catalog.jsonb_build_object('status','rejected','inserted',0);
end $$;
revoke all on function public.propose_mcp_records(uuid,jsonb),public.decide_mcp_records(uuid,boolean) from public,anon;
grant execute on function public.propose_mcp_records(uuid,jsonb),public.decide_mcp_records(uuid,boolean) to authenticated;
