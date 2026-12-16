-- One database snapshot; private object contents are downloaded separately by the owner.
create or replace function public.export_health_backup()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_owner uuid:=auth.uid();
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 return jsonb_build_object(
  'version',1,'exported_at',now(),'timezone','America/Fortaleza',
  'records',coalesce((select jsonb_agg(to_jsonb(r)-'owner_id' order by r.id) from public.health_records r where r.owner_id=v_owner),'[]'::jsonb),
  'routines',coalesce((select jsonb_agg(to_jsonb(r)-'owner_id' order by r.id) from public.medication_routines r where r.owner_id=v_owner),'[]'::jsonb),
  'doses',coalesce((select jsonb_agg(to_jsonb(d)-'owner_id' order by d.id) from public.medication_doses d where d.owner_id=v_owner),'[]'::jsonb),
  'documents',coalesce((select jsonb_agg(to_jsonb(d)-'owner_id' order by d.id) from public.health_documents d where d.owner_id=v_owner),'[]'::jsonb),
  'document_links',coalesce((select jsonb_agg(to_jsonb(l)-'owner_id' order by l.id) from public.record_document_links l where l.owner_id=v_owner),'[]'::jsonb)
 );
end $$;
revoke all on function public.export_health_backup() from public,anon;
grant execute on function public.export_health_backup() to authenticated;
