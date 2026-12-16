-- One audited boundary for MCP reads. The opaque credential never conveys a user JWT.
create function public.read_mcp_scoped(p_hash text,p_operation text,p_kind text default null,p_date date default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid; v_result jsonb; v_routines jsonb; v_doses jsonb;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Serviço obrigatório'; end if;
 select owner_id into v_owner from public.mcp_access_tokens where token_hash=p_hash and revoked_at is null and expires_at>now() for share;
 if v_owner is null then raise exception 'Credencial inválida ou expirada'; end if;
 case p_operation
 when 'records' then
  if p_date is not null or (p_kind is not null and p_kind not in ('glucose','pressure','appointment','exam','exercise','medication','wellbeing','meal')) then raise exception 'Filtro inválido'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]'::jsonb) into v_result from (
   select id,kind,at,observed_date,data,updated_at from public.health_records
   where owner_id=v_owner and (p_kind is null or kind=p_kind)
   order by coalesce(at,observed_date::timestamp at time zone 'America/Fortaleza') desc,id desc limit 500
  ) x;
 when 'documents' then
  if p_kind is not null or p_date is not null then raise exception 'Filtro inválido'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]'::jsonb) into v_result from (
   select id,filename,mime,size,uploaded_at from public.health_documents where owner_id=v_owner order by uploaded_at desc,id desc limit 100
  ) x;
 when 'routines' then
  if p_kind is not null or p_date is not null then raise exception 'Filtro inválido'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]'::jsonb) into v_result from (
   select id,title,quantity,times,days,start_date,end_date,active,notes,updated_at from public.medication_routines where owner_id=v_owner order by title,id limit 500
  ) x;
 when 'agenda' then
  if p_kind is not null or p_date is null or p_date<'0100-01-01'::date or p_date>'9998-12-31'::date then raise exception 'Filtro inválido'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]'::jsonb) into v_routines from (
   select id,title,quantity,times,days,start_date,end_date,active,notes from public.medication_routines where owner_id=v_owner order by id limit 501
  ) x;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)),'[]'::jsonb) into v_doses from (
   select id,routine_id,scheduled_at,confirmed_at,record_id,title_snapshot,quantity_snapshot from public.medication_doses
   where owner_id=v_owner and scheduled_at >= (p_date::timestamp at time zone 'America/Fortaleza') and scheduled_at < ((p_date+1)::timestamp at time zone 'America/Fortaleza') order by scheduled_at,id limit 501
  ) x;
  if pg_catalog.jsonb_array_length(v_routines)>500 or pg_catalog.jsonb_array_length(v_doses)>500 then raise exception 'Agenda excede limite'; end if;
  v_result:=pg_catalog.jsonb_build_object('routines',v_routines,'doses',v_doses);
 else raise exception 'Operação inválida';
 end case;
 return v_result;
end $$;
revoke all on function public.read_mcp_scoped(text,text,text,date) from public,anon,authenticated;
grant execute on function public.read_mcp_scoped(text,text,text,date) to service_role;
