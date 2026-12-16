-- Somente em banco descartável. Objetos de Storage não são criados neste teste.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004') on conflict do nothing;
create temporary table restore_test(batch uuid);
grant all on restore_test to authenticated,service_role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
insert into restore_test select public.begin_document_restore();
do $$ begin
 begin perform public.begin_document_restore(); raise exception 'Segundo lote aceito'; exception when unique_violation then null; end;
 begin perform public.register_restore_file((select batch from restore_test),'00000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','a.pdf','application/pdf',5,now()); raise exception 'Cliente registrou arquivo'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
 if public.cancel_empty_document_restore((select batch from restore_test)) then raise exception 'Outra conta cancelou lote'; end if;
end $$;
reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $$ begin
 begin perform public.register_restore_file((select batch from restore_test),'00000000-0000-4000-8000-000000000004','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','a.pdf','application/pdf',5,now()); raise exception 'Arquivo aceito para dono errado'; exception when raise_exception then if sqlerrm='Arquivo aceito para dono errado' then raise; end if; end;
 perform public.register_restore_file((select batch from restore_test),'00000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','a.pdf','application/pdf',5,now());
 begin perform public.register_restore_file((select batch from restore_test),'00000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','b.pdf','application/pdf',5,now()); raise exception 'Origem duplicada aceita'; exception when unique_violation then null; end;
 begin perform public.register_restore_file((select batch from restore_test),'00000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002','b.pdf','application/pdf',12582913,now()); raise exception 'Arquivo grande aceito'; exception when raise_exception then if sqlerrm='Arquivo grande aceito' then raise; end if; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin if public.cancel_empty_document_restore((select batch from restore_test)) then raise exception 'Cancelou lote com arquivos'; end if; end $$;
rollback;
