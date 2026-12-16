-- Synthetic smoke test. Run only on a disposable database after migrations.
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
grant select,insert,update,delete on public.health_records, public.medication_routines, public.medication_doses, public.health_documents to authenticated;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
insert into public.medication_routines(id,title,times,days,start_date) values
 ('10000000-0000-4000-8000-000000000001','Exemplo fictício',array['00:00'],array[0,1,2,3,4,5,6],(now() at time zone 'America/Fortaleza')::date);
do $$
declare v_scheduled timestamptz := date_trunc('day',now() at time zone 'America/Fortaleza') at time zone 'America/Fortaleza'; a uuid; b uuid; n int;
begin
  a:=public.confirm_medication_dose('10000000-0000-4000-8000-000000000001',v_scheduled,false);
  b:=public.confirm_medication_dose('10000000-0000-4000-8000-000000000001',v_scheduled,false);
  if a <> b then raise exception 'Confirmação duplicada'; end if;
  select count(*) into n from public.health_records where kind='medication';
  if n<>1 then raise exception 'Número incorreto de registros'; end if;
  begin
    update public.health_records set data=jsonb_set(data,'{title}','"Alterado"') where kind='medication';
    raise exception 'Edição de registro vinculado deveria falhar';
  exception when raise_exception then
    if sqlerrm = 'Edição de registro vinculado deveria falhar' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
  select count(*) into n from public.health_records;
  if n<>0 then raise exception 'Isolamento RLS falhou'; end if;
  if public.undo_medication_dose(a) then raise exception 'Outro usuário desfez uma tomada'; end if;
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  if not public.undo_medication_dose(a) then raise exception 'Desfazer falhou'; end if;
  select count(*) into n from public.health_records;
  if n<>0 then raise exception 'Desfazer deixou registro vinculado'; end if;
  begin
    insert into public.health_records(kind,at,data) values('glucose',now(),'{"value":"-1","context":"Em jejum"}');
    raise exception 'Validação numérica deveria falhar';
  exception when raise_exception then
    if sqlerrm = 'Validação numérica deveria falhar' then raise; end if;
  end;
end $$;
reset role;

-- Empty identity cannot see user data or call the protected RPCs.
set role authenticated;
select set_config('request.jwt.claim.sub','',false);
do $$ begin
  if exists(select 1 from public.medication_routines) then raise exception 'Sessão ausente leu rotina'; end if;
  begin
    perform public.undo_medication_dose('10000000-0000-4000-8000-000000000001');
    raise exception 'RPC sem sessão deveria falhar';
  exception when raise_exception then
    if sqlerrm = 'RPC sem sessão deveria falhar' then raise; end if;
  end;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$ begin
  begin
    insert into storage.objects(bucket_id,name) values ('health-documents','00000000-0000-4000-8000-000000000001/test');
    raise exception 'Upload direto deveria falhar';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.health_documents(filename,mime,size,storage_path) values ('x.pdf','application/pdf',10,'00000000-0000-4000-8000-000000000001/test');
    raise exception 'Cadastro direto deveria falhar';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
