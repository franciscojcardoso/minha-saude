-- Simulação de metadados e papéis; a remoção de objetos exige teste no Storage real.
begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000003') on conflict do nothing;
create temporary table restore_lifecycle(batch uuid);
grant all on restore_lifecycle to authenticated,service_role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
insert into restore_lifecycle select public.begin_document_restore();
reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
select public.register_restore_file((select batch from restore_lifecycle),'00000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000001','teste.pdf','application/pdf',5,now());
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin
 if (public.open_document_restore()->>'uploading')::int<>1 or (select count(*) from public.pending_restore_uploads((select batch from restore_lifecycle)))<>1 then raise exception 'Reserva não visível'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
 begin perform public.pending_restore_uploads((select batch from restore_lifecycle)); raise exception 'Outro usuário acessou reserva'; exception when raise_exception then if sqlerrm='Outro usuário acessou reserva' then raise; end if; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
 begin perform public.prepare_document_restore_cleanup((select batch from restore_lifecycle)); raise exception 'Limpeza aceitou upload em andamento'; exception when raise_exception then if sqlerrm='Limpeza aceitou upload em andamento' then raise; end if; end;
end $$;
reset role;
set local role service_role;
select public.complete_restore_upload((select batch from restore_lifecycle),'00000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000001');
reset role;
set local role authenticated;
do $$ declare first_paths jsonb; second_paths jsonb; begin
 first_paths:=public.prepare_document_restore_cleanup((select batch from restore_lifecycle));
 second_paths:=public.prepare_document_restore_cleanup((select batch from restore_lifecycle));
 if first_paths<>second_paths or pg_catalog.jsonb_array_length(first_paths)<>1 then raise exception 'Limpeza não repetível'; end if;
end $$;
reset role;
set local role service_role;
do $$ begin
 if not public.complete_document_restore_cleanup((select batch from restore_lifecycle),'00000000-0000-4000-8000-000000000003') then raise exception 'Limpeza não concluída'; end if;
 if public.complete_restore_upload((select batch from restore_lifecycle),'00000000-0000-4000-8000-000000000003','80000000-0000-4000-8000-000000000001') then raise exception 'Upload aceito após limpeza'; end if;
end $$;
reset role;
set local role authenticated;
do $$ begin if public.open_document_restore() is not null then raise exception 'Lote limpo permanece aberto'; end if; end $$;
rollback;
