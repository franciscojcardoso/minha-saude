-- Executar apenas no banco descartável, após database-smoke.sql.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ declare items jsonb; result jsonb; r uuid; begin
 items:='[{"id":"antigo-1","kind":"medication","at":"2026-01-01T12:00:00Z","data":{"title":"Fictício","status":"Agendado"}},{"id":"antigo-2","kind":"meal","at":"2026-01-02T12:00:00Z","data":{"description":"Teste"}}]'::jsonb;
 result:=public.import_legacy_records(items,true);
 if (result->>'new')::int<>2 or exists(select 1 from public.health_records) then raise exception 'Prévia gravou dados'; end if;
 result:=public.import_legacy_records(items,false);
 if (result->>'new')::int<>2 or (select count(*) from public.health_records)<>2 or exists(select 1 from public.medication_doses) then raise exception 'Importação inválida'; end if;
 result:=public.import_legacy_records(items,false);
 if (result->>'unchanged')::int<>2 or (select count(*) from public.health_records)<>2 then raise exception 'Importação não idempotente'; end if;
 result:=public.import_legacy_records(jsonb_set(items,'{0,data,title}','"Mudou"'),true);
 if (result->>'conflicts')::int<>1 then raise exception 'Conflito não identificado'; end if;
 begin
  perform public.import_legacy_records(jsonb_set(items,'{0,data,title}','"Mudou"')||'[{"id":"novo","kind":"meal","at":"2026-01-01T12:00:00Z","data":{"description":"Outro"}}]'::jsonb,false);
  raise exception 'Conflito aceito';
 exception when raise_exception then if sqlerrm='Conflito aceito' then raise; end if; end;
 if (select count(*) from public.health_records)<>2 then raise exception 'Gravação parcial'; end if;
 select id into r from public.health_records where kind='meal'; delete from public.health_records where id=r;
 result:=public.import_legacy_records(items,false);
 if (result->>'unchanged')::int<>2 or (select count(*) from public.health_records)<>1 then raise exception 'Registro apagado ressuscitou'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
 result:=public.import_legacy_records(items,true);
 if (result->>'new')::int<>2 then raise exception 'Importações de outras contas expostas'; end if;
end $$;
select set_config('request.jwt.claim.sub','',true);
do $$ begin begin perform public.import_legacy_records('[]',true); raise exception 'Sem sessão aceito'; exception when raise_exception then if sqlerrm='Sem sessão aceito' then raise; end if; end; end $$;
rollback;
