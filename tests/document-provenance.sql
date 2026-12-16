-- Run after migrations in a disposable test database with the synthetic users from database-smoke.sql.
insert into public.health_documents(id,owner_id,filename,mime,size,storage_path) values
 ('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','ficticio.pdf','application/pdf',50,'00000000-0000-4000-8000-000000000001/20000000-0000-4000-8000-000000000001');
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$ declare v_id uuid; v_at timestamptz; v_date date; n int; begin
 v_id:=public.save_document_suggestion('20000000-0000-4000-8000-000000000001',null,'2026-12-15','exam','{"title":"Glicose","status":"Resultado recebido","result":"98 mg/dL"}',1,'Glicose 98 mg/dL');
 select at,observed_date into v_at,v_date from public.health_records where id=v_id;
 if v_at is not null or v_date<>'2026-12-15' then raise exception 'Precisão de data não preservada'; end if;
 select count(*) into n from public.record_document_links where record_id=v_id and page_number=1;
 if n<>1 then raise exception 'Origem não vinculada'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 begin
  perform public.save_document_suggestion('20000000-0000-4000-8000-000000000001',null,'2026-12-15','exam','{"title":"X","status":"Pendente"}',1,'');
  raise exception 'Usuário diferente conseguiu usar documento';
 exception when raise_exception then if sqlerrm='Usuário diferente conseguiu usar documento' then raise; end if;
 end;
end $$;
reset role;
delete from public.health_documents where id='20000000-0000-4000-8000-000000000001';
do $$ begin
 if not exists(select 1 from public.record_document_links where document_id is null and source_excerpt='Glicose 98 mg/dL') then raise exception 'Exclusão do documento apagou a origem'; end if;
 if not exists(select 1 from public.health_records where observed_date='2026-12-15' and data->>'result'='98 mg/dL') then raise exception 'Exclusão apagou registro'; end if;
end $$;
