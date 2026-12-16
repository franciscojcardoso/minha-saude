-- Requires the disposable database and the synthetic users from database-smoke.sql.
begin;
insert into public.health_records(id,owner_id,kind,at,data) values
 ('70000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','meal',now(),'{"description":"Pessoa A"}'),
 ('70000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000002','meal',now(),'{"description":"Pessoa B"}');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $$ declare backup jsonb; begin
 backup:=public.export_health_backup();
 if not (backup->'records' @> '[{"id":"70000000-0000-4000-8000-000000000001"}]') then raise exception 'Registro próprio ausente'; end if;
 if backup->'records' @> '[{"id":"70000000-0000-4000-8000-000000000002"}]' then raise exception 'Registro de outra pessoa exposto'; end if;
 if exists(select 1 from jsonb_array_elements(backup->'records') r where r ? 'owner_id') then raise exception 'Identificador do dono exposto'; end if;
end $$;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 begin
  perform public.export_health_backup();
  raise exception 'Exportação sem sessão permitida';
 exception when raise_exception then if sqlerrm='Exportação sem sessão permitida' then raise; end if;
 end;
end $$;
rollback;
