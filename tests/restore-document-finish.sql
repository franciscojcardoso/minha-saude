-- Testa metadados fictícios; não verifica o Storage real.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004') on conflict do nothing;
create temporary table restore_doc_test(batch uuid, manifest jsonb);
grant all on restore_doc_test to authenticated,service_role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
insert into restore_doc_test values(public.begin_document_restore(),'{"version":1,"timezone":"America/Fortaleza","records":[{"id":"70000000-0000-4000-8000-000000000001","kind":"exam","at":null,"observed_date":"2026-01-01","data":{"title":"Exame fictício","status":"Pendente"},"created_at":"2026-01-01T12:00:00Z","updated_at":"2026-01-01T12:00:00Z"}],"routines":[],"doses":[],"legacy_imports":[{"source_id":"origem-ficticia","fingerprint":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","record_id":"70000000-0000-4000-8000-000000000001","imported_at":"2026-01-01T12:00:00Z"}],"documents":[{"id":"70000000-0000-4000-8000-000000000002","size":5,"mime":"application/pdf"}],"document_links":[{"id":"70000000-0000-4000-8000-000000000003","record_id":"70000000-0000-4000-8000-000000000001","document_id":"70000000-0000-4000-8000-000000000002","page_number":1,"source_excerpt":"Fictício","created_at":"2026-01-01T12:00:00Z"}]}'::jsonb);
do $$ begin
 begin perform public.finish_document_restore((select manifest from restore_doc_test),(select batch from restore_doc_test)); raise exception 'Documento ausente aceito'; exception when raise_exception then if sqlerrm='Documento ausente aceito' then raise; end if; end;
 if exists(select 1 from public.health_records) then raise exception 'Restauração parcial'; end if;
end $$;
reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select public.register_restore_file((select batch from restore_doc_test),'00000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000001','teste.pdf','application/pdf',5,'2026-01-01T12:00:00Z');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin begin perform public.finish_document_restore((select manifest from restore_doc_test),(select batch from restore_doc_test)); raise exception 'Upload pendente aceito'; exception when raise_exception then if sqlerrm='Upload pendente aceito' then raise; end if; end; end $$;
reset role;
set local role service_role;
select public.complete_restore_upload((select batch from restore_doc_test),'00000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000001');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ begin begin perform public.finish_document_restore((select manifest from restore_doc_test),(select batch from restore_doc_test)); raise exception 'Outra conta concluiu lote'; exception when raise_exception then if sqlerrm='Outra conta concluiu lote' then raise; end if; end; end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin
 perform public.finish_document_restore((select manifest from restore_doc_test),(select batch from restore_doc_test));
 if not exists(select 1 from public.record_document_links l join public.health_documents d on l.document_id=d.id join public.health_records r on l.record_id=r.id where d.id='80000000-0000-4000-8000-000000000001' and r.observed_date='2026-01-01' and l.source_excerpt='Fictício') then raise exception 'Vínculo não preservado'; end if;
 if not exists(select 1 from pg_catalog.jsonb_array_elements(public.export_legacy_imports()) l join public.health_records r on r.id=(l->>'record_id')::uuid where l->>'source_id'='origem-ficticia' and r.observed_date='2026-01-01') then raise exception 'Histórico importado não remapeado'; end if;
 begin perform public.finish_document_restore((select manifest from restore_doc_test),(select batch from restore_doc_test)); raise exception 'Lote finalizado duas vezes'; exception when raise_exception then if sqlerrm='Lote finalizado duas vezes' then raise; end if; end;
end $$;
rollback;
