begin;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000003') on conflict do nothing;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$
declare b jsonb; result jsonb; n integer;
begin
 b:='{"version":1,"timezone":"America/Fortaleza","records":[{"id":"70000000-0000-4000-8000-000000000001","kind":"medication","at":"2026-01-01T12:01:00Z","observed_date":null,"data":{"title":"Exemplo","status":"Tomado"},"created_at":"2026-01-01T12:01:00Z","updated_at":"2026-01-01T12:01:00Z"},{"id":"70000000-0000-4000-8000-000000000002","kind":"medication","at":"2026-01-01T12:02:00Z","observed_date":null,"data":{"title":"Outro","status":"Agendado"},"created_at":"2026-01-01T12:02:00Z","updated_at":"2026-01-01T12:02:00Z"}],"routines":[{"id":"70000000-0000-4000-8000-000000000003","title":"Exemplo","quantity":"","times":["09:00"],"days":[0,1,2,3,4,5,6],"start_date":"2026-01-01","end_date":null,"active":true,"notes":"","created_at":"2026-01-01T00:00:00Z","updated_at":"2026-01-01T00:00:00Z"}],"doses":[{"id":"70000000-0000-4000-8000-000000000004","routine_id":"70000000-0000-4000-8000-000000000003","record_id":"70000000-0000-4000-8000-000000000001","scheduled_at":"2026-01-01T12:00:00Z","confirmed_at":"2026-01-01T12:01:00Z","title_snapshot":"Exemplo","quantity_snapshot":""}],"documents":[],"document_links":[]}'::jsonb;
 -- Invalid dose fails atomically, including records inserted earlier in the function.
 begin
  perform public.restore_structured_backup(jsonb_set(b,'{doses,0,confirmed_at}','null'));
  raise exception 'Falha esperada não ocorreu';
 exception when raise_exception then if sqlerrm='Falha esperada não ocorreu' then raise; end if; end;
 begin
  perform public.restore_structured_backup(jsonb_set(b,'{records,1,data,status}','"Inválido"'));
  raise exception 'Validação deveria falhar';
 exception when raise_exception then if sqlerrm='Validação deveria falhar' then raise; end if; end;
 if exists(select 1 from public.health_records) or exists(select 1 from public.medication_routines) then raise exception 'Restauração parcial'; end if;
 result:=public.restore_structured_backup(b);
 select count(*) into n from public.medication_doses d join public.health_records r on r.id=d.record_id join public.medication_routines t on t.id=d.routine_id where r.data->>'status'='Tomado' and d.confirmed_at='2026-01-01T12:01:00Z';
 if n<>1 or (result->>'records')::int<>2 or (select count(*) from public.medication_doses)<>1 then raise exception 'Dados ou vínculos incorretos'; end if;
 if exists(select 1 from public.health_records where id='70000000-0000-4000-8000-000000000001') then raise exception 'ID não foi remapeado'; end if;
 begin perform public.restore_structured_backup(b); raise exception 'Conta não vazia aceita'; exception when raise_exception then if sqlerrm='Conta não vazia aceita' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub','',true);
do $$ begin begin perform public.restore_structured_backup('{}'); raise exception 'Sem sessão aceito'; exception when raise_exception then if sqlerrm='Sem sessão aceito' then raise; end if; end; end $$;
rollback;
