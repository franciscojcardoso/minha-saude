-- Backup/restauração de registros e exclusões fictícias em contas distintas.
begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004'),('00000000-0000-4000-8000-000000000005') on conflict do nothing;
create temporary table ledger_fixture(backup jsonb, source jsonb);
grant all on ledger_fixture to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
insert into ledger_fixture(source) values('[{"id":"antigo-a","kind":"meal","at":"2026-01-01T12:00:00Z","data":{"description":"Fictício A"}},{"id":"antigo-b","kind":"meal","at":"2026-01-02T12:00:00Z","data":{"description":"Fictício B"}}]');
select public.import_legacy_records((select source from ledger_fixture),false);
delete from public.health_records where data->>'description'='Fictício B';
update ledger_fixture set backup=public.export_health_backup();
do $$ begin
 if pg_catalog.jsonb_array_length((select backup->'legacy_imports' from ledger_fixture))<>2 or not exists(select 1 from pg_catalog.jsonb_array_elements((select backup->'legacy_imports' from ledger_fixture)) x where x->>'source_id'='antigo-b' and x->>'record_id' is null) then raise exception 'Exclusão ausente do backup'; end if;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $$ declare result jsonb; begin
 if pg_catalog.jsonb_array_length(public.export_legacy_imports())<>0 then raise exception 'Histórico de outra conta exposto'; end if;
 perform public.restore_structured_backup((select backup from ledger_fixture));
 result:=public.import_legacy_records((select source from ledger_fixture),true);
 if (result->>'unchanged')::int<>2 or (result->>'new')::int<>0 or (select count(*) from public.health_records)<>1 then raise exception 'Importação duplicada ou exclusão perdida'; end if;
 perform public.import_legacy_records((select source from ledger_fixture),false);
 if (select count(*) from public.health_records)<>1 then raise exception 'Registro apagado ressuscitou'; end if;
end $$;
-- A ledger-only account is not empty and must not be overwritten by a restore.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',true);
select public.import_legacy_records((select source from ledger_fixture),false);
delete from public.health_records;
do $$ begin
 begin perform public.restore_structured_backup((select backup from ledger_fixture));raise exception 'Histórico existente sobrescrito';exception when raise_exception then if sqlerrm='Histórico existente sobrescrito' then raise;end if;end;
 begin perform public.begin_document_restore();raise exception 'Lote iniciado em conta com histórico';exception when raise_exception then if sqlerrm='Lote iniciado em conta com histórico' then raise;end if;end;
end $$;
rollback;
