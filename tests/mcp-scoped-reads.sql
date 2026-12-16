begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004') on conflict do nothing;
insert into public.health_records(id,owner_id,kind,at,data) values
 ('70000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000003','meal','2026-01-01T12:00:00Z','{"description":"Conta A"}'),
 ('70000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000004','meal','2026-01-01T12:00:00Z','{"description":"Conta B"}');
insert into public.health_documents(id,owner_id,filename,mime,size,storage_path) values
 ('70000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000003','A.pdf','application/pdf',5,'privado-A'),
 ('70000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000004','B.pdf','application/pdf',5,'privado-B');
insert into public.medication_routines(id,owner_id,title,times,days,start_date) values
 ('70000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000003','Rotina A',array['08:00'],array[0,1,2,3,4,5,6],'2026-01-01'),
 ('70000000-0000-4000-8000-000000000016','00000000-0000-4000-8000-000000000004','Rotina B',array['08:00'],array[0,1,2,3,4,5,6],'2026-01-01');
insert into public.health_records(id,owner_id,kind,at,data) values
 ('70000000-0000-4000-8000-000000000017','00000000-0000-4000-8000-000000000003','medication','2026-01-01T11:05:00Z','{"title":"Rotina A","status":"Tomado"}'),
 ('70000000-0000-4000-8000-000000000018','00000000-0000-4000-8000-000000000004','medication','2026-01-01T11:05:00Z','{"title":"Rotina B","status":"Tomado"}');
insert into public.medication_doses(owner_id,routine_id,scheduled_at,confirmed_at,record_id,title_snapshot) values
 ('00000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000015','2026-01-01T11:00:00Z','2026-01-01T11:05:00Z','70000000-0000-4000-8000-000000000017','Rotina A'),
 ('00000000-0000-4000-8000-000000000004','70000000-0000-4000-8000-000000000016','2026-01-01T11:00:00Z','2026-01-01T11:05:00Z','70000000-0000-4000-8000-000000000018','Rotina B');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.issue_mcp_token(repeat('c',64),'Teste leitura',false);
do $$ begin begin perform public.read_mcp_scoped(repeat('c',64),'records'); raise exception 'Cliente chamou função de serviço'; exception when insufficient_privilege then null; end; end $$;
reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $$ declare r jsonb; begin
 r:=public.read_mcp_scoped(repeat('c',64),'records','meal');
 if pg_catalog.jsonb_array_length(r)<>1 or r->0->'data'->>'description'<>'Conta A' or r->0 ? 'owner_id' then raise exception 'Isolamento dos registros falhou'; end if;
 r:=public.read_mcp_scoped(repeat('c',64),'records','glucose'); if pg_catalog.jsonb_array_length(r)<>0 then raise exception 'Filtro de categoria falhou'; end if;
 r:=public.read_mcp_scoped(repeat('c',64),'documents'); if pg_catalog.jsonb_array_length(r)<>1 or r->0->>'filename'<>'A.pdf' or r->0 ? 'storage_path' then raise exception 'Isolamento de documentos falhou'; end if;
 r:=public.read_mcp_scoped(repeat('c',64),'routines'); if pg_catalog.jsonb_array_length(r)<>1 or r->0->>'title'<>'Rotina A' then raise exception 'Isolamento de rotinas falhou'; end if;
 r:=public.read_mcp_scoped(repeat('c',64),'agenda',null,'2026-01-01'); if pg_catalog.jsonb_array_length(r->'routines')<>1 or r->'routines'->0->>'title'<>'Rotina A' or pg_catalog.jsonb_array_length(r->'doses')<>1 or r->'doses'->0->>'title_snapshot'<>'Rotina A' then raise exception 'Isolamento de agenda falhou'; end if;
 begin perform public.read_mcp_scoped(repeat('d',64),'records'); raise exception 'Credencial desconhecida aceita'; exception when raise_exception then if sqlerrm='Credencial desconhecida aceita' then raise; end if; end;
 begin perform public.read_mcp_scoped(repeat('c',64),'records','outra'); raise exception 'Filtro inválido aceito'; exception when raise_exception then if sqlerrm='Filtro inválido aceito' then raise; end if; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
select public.revoke_mcp_token((select id from public.mcp_access_tokens where label='Teste leitura'));
reset role;
set local role service_role;
do $$ begin begin perform public.read_mcp_scoped(repeat('c',64),'records'); raise exception 'Credencial revogada aceita'; exception when raise_exception then if sqlerrm='Credencial revogada aceita' then raise; end if; end; end $$;
rollback;
