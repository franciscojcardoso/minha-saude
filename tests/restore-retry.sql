begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000003') on conflict do nothing;
create temporary table retry_batch(id uuid); grant all on retry_batch to authenticated,service_role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
insert into retry_batch select public.begin_document_restore();
reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $$ begin
 begin perform public.register_restore_file_v2((select id from retry_batch),'00000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000001','teste.pdf','application/pdf',5,now(),'invalido'); raise exception 'Digest inválido aceito'; exception when raise_exception then if sqlerrm='Digest inválido aceito' then raise; end if; end;
 perform public.register_restore_file_v2((select id from retry_batch),'00000000-0000-4000-8000-000000000003','70000000-0000-4000-8000-000000000002','80000000-0000-4000-8000-000000000001','teste.pdf','application/pdf',5,now(),repeat('a',64));
 if not exists(select 1 from public.restore_staged_files where batch_id=(select id from retry_batch) and sha256=repeat('a',64)) then raise exception 'Digest não registrado'; end if;
end $$;
reset role;
set local role authenticated;
do $$ begin if not exists(select 1 from public.pending_restore_uploads((select id from retry_batch)) where source_id='70000000-0000-4000-8000-000000000002') then raise exception 'Origem pendente não encontrada'; end if; end $$;
rollback;
