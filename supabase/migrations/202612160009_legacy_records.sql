-- An import ledger supports repeatable imports without updating existing records.
create table public.legacy_record_imports (
 owner_id uuid not null references auth.users(id) on delete cascade,
 source_id text not null check(length(source_id) between 1 and 300),
 fingerprint text not null,
 record_id uuid references public.health_records(id) on delete set null,
 imported_at timestamptz not null default now(),
 primary key(owner_id,source_id)
);
alter table public.legacy_record_imports enable row level security;
revoke all on public.legacy_record_imports from public,anon,authenticated;

create function public.import_legacy_records(p_records jsonb, p_preview boolean default true)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_item jsonb; v_fingerprint text; v_existing public.legacy_record_imports%rowtype; v_record uuid; v_new int:=0; v_same int:=0; v_conflict int:=0;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if p_preview is null or pg_catalog.jsonb_typeof(p_records) is distinct from 'array' or pg_catalog.octet_length(p_records::text)>4194304 or pg_catalog.jsonb_array_length(p_records)>1000 then raise exception 'Arquivo inválido ou grande demais'; end if;
 if exists(select 1 from pg_catalog.jsonb_array_elements(p_records) x group by x->>'id' having count(*)>1) then raise exception 'Identificadores duplicados'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('legacy:'||v_owner::text,0));
 for v_item in select value from pg_catalog.jsonb_array_elements(p_records) loop
  if pg_catalog.jsonb_typeof(v_item) is distinct from 'object' or pg_catalog.jsonb_typeof(v_item->'id') is distinct from 'string' or length(v_item->>'id') not between 1 and 300 or pg_catalog.jsonb_typeof(v_item->'data') is distinct from 'object' or v_item->>'kind' not in ('glucose','pressure','appointment','exam','exercise','medication','wellbeing','meal') or v_item->>'kind' is null or (coalesce((v_item->>'dateOnly')::boolean,false) and coalesce(v_item->>'at','') !~ '^\d{4}-\d{2}-\d{2}$') or (not coalesce((v_item->>'dateOnly')::boolean,false) and coalesce(v_item->>'at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$') then raise exception 'Registro inválido'; end if;
  v_fingerprint:=pg_catalog.md5(pg_catalog.jsonb_build_object('kind',v_item->'kind','at',v_item->'at','dateOnly',coalesce(v_item->'dateOnly','false'::jsonb),'data',v_item->'data')::text);
  select * into v_existing from public.legacy_record_imports where owner_id=v_owner and source_id=v_item->>'id';
  if found then
   if v_existing.fingerprint=v_fingerprint then v_same:=v_same+1; else v_conflict:=v_conflict+1; end if;
  else
   v_new:=v_new+1;
   if not p_preview then
    insert into public.health_records(owner_id,kind,at,observed_date,data) values(v_owner,v_item->>'kind',case when coalesce((v_item->>'dateOnly')::boolean,false) then null else (v_item->>'at')::timestamptz end,case when coalesce((v_item->>'dateOnly')::boolean,false) then (v_item->>'at')::date else null end,v_item->'data') returning id into v_record;
    insert into public.legacy_record_imports(owner_id,source_id,fingerprint,record_id) values(v_owner,v_item->>'id',v_fingerprint,v_record);
   end if;
  end if;
 end loop;
 if not p_preview and v_conflict>0 then raise exception 'Há registros com identificador já usado e conteúdo diferente'; end if;
 return pg_catalog.jsonb_build_object('new',v_new,'unchanged',v_same,'conflicts',v_conflict);
end $$;
revoke all on function public.import_legacy_records(jsonb,boolean) from public,anon;
grant execute on function public.import_legacy_records(jsonb,boolean) to authenticated;
