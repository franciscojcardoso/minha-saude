-- Preserve the import ledger, including tombstones, across backup and restore.
create function public.export_legacy_imports() returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid();
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 return coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(x)-'owner_id' order by x.source_id) from public.legacy_record_imports x where x.owner_id=v_owner),'[]'::jsonb);
end $$;
revoke all on function public.export_legacy_imports() from public,anon;
grant execute on function public.export_legacy_imports() to authenticated;

create or replace function public.export_health_backup()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_owner uuid:=auth.uid();
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 return jsonb_build_object(
  'version',1,'exported_at',now(),'timezone','America/Fortaleza',
  'records',coalesce((select jsonb_agg(to_jsonb(r)-'owner_id' order by r.id) from public.health_records r where r.owner_id=v_owner),'[]'::jsonb),
  'routines',coalesce((select jsonb_agg(to_jsonb(r)-'owner_id' order by r.id) from public.medication_routines r where r.owner_id=v_owner),'[]'::jsonb),
  'doses',coalesce((select jsonb_agg(to_jsonb(d)-'owner_id' order by d.id) from public.medication_doses d where d.owner_id=v_owner),'[]'::jsonb),
  'documents',coalesce((select jsonb_agg(to_jsonb(d)-'owner_id' order by d.id) from public.health_documents d where d.owner_id=v_owner),'[]'::jsonb),
  'document_links',coalesce((select jsonb_agg(to_jsonb(l)-'owner_id' order by l.id) from public.record_document_links l where l.owner_id=v_owner),'[]'::jsonb),
  'legacy_imports',public.export_legacy_imports()
 );
end $$;

create or replace function public.begin_document_restore() returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_id uuid;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('restore:'||v_owner::text,0));
 lock table public.health_records, public.medication_routines, public.medication_doses, public.health_documents, public.record_document_links, public.legacy_record_imports in share row exclusive mode;
 if exists(select 1 from public.health_records where owner_id=v_owner) or exists(select 1 from public.medication_routines where owner_id=v_owner) or exists(select 1 from public.medication_doses where owner_id=v_owner) or exists(select 1 from public.health_documents where owner_id=v_owner) or exists(select 1 from public.record_document_links where owner_id=v_owner) or exists(select 1 from public.legacy_record_imports where owner_id=v_owner) then raise exception 'A conta precisa estar vazia para restaurar'; end if;
 insert into public.restore_batches(owner_id) values(v_owner) returning id into v_id;
 return v_id;
end $$;


create or replace function public.restore_structured_backup(p_backup jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_counts jsonb; v_records jsonb; v_routines jsonb;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if p_backup is not null and p_backup ? 'legacy_imports' and (pg_catalog.jsonb_typeof(p_backup->'legacy_imports') is distinct from 'array' or pg_catalog.jsonb_array_length(p_backup->'legacy_imports')>50000) then raise exception 'Histórico de importação inválido'; end if;
 if p_backup is null or pg_catalog.octet_length(p_backup::text)>8388608 or p_backup->>'version' is distinct from '1' or p_backup->>'timezone' is distinct from 'America/Fortaleza' then raise exception 'Backup inválido'; end if;
 if pg_catalog.jsonb_typeof(p_backup->'records') is distinct from 'array' or pg_catalog.jsonb_typeof(p_backup->'routines') is distinct from 'array' or pg_catalog.jsonb_typeof(p_backup->'doses') is distinct from 'array' or pg_catalog.jsonb_typeof(p_backup->'documents') is distinct from 'array' or pg_catalog.jsonb_typeof(p_backup->'document_links') is distinct from 'array' then raise exception 'Backup inválido'; end if;
 if pg_catalog.jsonb_array_length(p_backup->'records')>50000 or pg_catalog.jsonb_array_length(p_backup->'routines')>5000 or pg_catalog.jsonb_array_length(p_backup->'doses')>50000 or pg_catalog.jsonb_array_length(p_backup->'document_links')>50000 or pg_catalog.jsonb_array_length(p_backup->'documents')<>0 then raise exception 'Backup não suportado'; end if;
 -- Serialize restorations for this account. Unique constraints and FKs remain final concurrency guards.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('restore:'||v_owner::text,0));
 -- Prevent other writers from populating this account between the empty check and inserts.
 lock table public.health_records, public.medication_routines, public.medication_doses, public.health_documents, public.record_document_links, public.legacy_record_imports in share row exclusive mode;
 if exists(select 1 from public.health_records where owner_id=v_owner) or exists(select 1 from public.medication_routines where owner_id=v_owner) or exists(select 1 from public.medication_doses where owner_id=v_owner) or exists(select 1 from public.health_documents where owner_id=v_owner) or exists(select 1 from public.record_document_links where owner_id=v_owner) or exists(select 1 from public.legacy_record_imports where owner_id=v_owner) then raise exception 'A conta precisa estar vazia para restaurar'; end if;
 if exists(select 1 from pg_catalog.jsonb_array_elements(p_backup->'doses') x group by (x->>'id')::uuid having count(*)>1) or exists(select 1 from pg_catalog.jsonb_array_elements(p_backup->'document_links') x group by (x->>'id')::uuid having count(*)>1) then raise exception 'Identificadores duplicados'; end if;
 -- All referenced records and routines must be included in the submitted backup.
 if exists (
  select 1 from pg_catalog.jsonb_array_elements(p_backup->'doses') d
  left join pg_catalog.jsonb_array_elements(p_backup->'records') r on r->>'id'=d->>'record_id'
  left join pg_catalog.jsonb_array_elements(p_backup->'routines') t on t->>'id'=d->>'routine_id'
  where r is null or r->>'kind' is distinct from 'medication' or r->'data'->>'status' is distinct from 'Tomado' or d->>'confirmed_at' is null or t is null
 ) then raise exception 'Confirmação inválida no backup'; end if;
 if exists (
  select 1 from pg_catalog.jsonb_array_elements(p_backup->'document_links') l
  left join pg_catalog.jsonb_array_elements(p_backup->'records') r on r->>'id'=l->>'record_id'
  where l->>'document_id' is not null or r is null
 ) then raise exception 'Vínculo inválido no backup'; end if;
 select coalesce(pg_catalog.jsonb_object_agg(x->>'id',pg_catalog.gen_random_uuid()),'{}'::jsonb) into v_records from pg_catalog.jsonb_array_elements(p_backup->'records') x;
 select coalesce(pg_catalog.jsonb_object_agg(x->>'id',pg_catalog.gen_random_uuid()),'{}'::jsonb) into v_routines from pg_catalog.jsonb_array_elements(p_backup->'routines') x;
 if (select count(*) from pg_catalog.jsonb_object_keys(v_records)) <> pg_catalog.jsonb_array_length(p_backup->'records') or (select count(*) from pg_catalog.jsonb_object_keys(v_routines)) <> pg_catalog.jsonb_array_length(p_backup->'routines') then raise exception 'Identificadores duplicados'; end if;
 insert into public.medication_routines(id,owner_id,title,quantity,times,days,start_date,end_date,active,notes,created_at,updated_at)
 select (v_routines->>x.id::text)::uuid,v_owner,x.title,x.quantity,x.times,x.days,x.start_date,x.end_date,x.active,x.notes,x.created_at,x.updated_at
 from pg_catalog.jsonb_to_recordset(p_backup->'routines') as x(id uuid,title text,quantity text,times text[],days integer[],start_date date,end_date date,active boolean,notes text,created_at timestamptz,updated_at timestamptz);
 insert into public.health_records(id,owner_id,kind,at,observed_date,data,created_at,updated_at)
 select (v_records->>x.id::text)::uuid,v_owner,x.kind,x.at,x.observed_date,x.data,x.created_at,x.updated_at
 from pg_catalog.jsonb_to_recordset(p_backup->'records') as x(id uuid,kind text,at timestamptz,observed_date date,data jsonb,created_at timestamptz,updated_at timestamptz);
 if exists(select 1 from pg_catalog.jsonb_array_elements(coalesce(p_backup->'legacy_imports','[]'::jsonb)) l where pg_catalog.jsonb_typeof(l->'source_id') is distinct from 'string' or length(l->>'source_id') not between 1 and 300 or coalesce(l->>'fingerprint','') !~ '^[0-9a-f]{32}$' or pg_catalog.jsonb_typeof(l->'imported_at') is distinct from 'string') then raise exception 'Histórico de importação inválido'; end if;
 if exists(select 1 from pg_catalog.jsonb_array_elements(coalesce(p_backup->'legacy_imports','[]'::jsonb)) l where l->>'record_id' is not null and not (v_records ? (l->>'record_id'))) then raise exception 'Histórico de importação sem registro correspondente'; end if;
 insert into public.legacy_record_imports(owner_id,source_id,fingerprint,record_id,imported_at)
 select v_owner,x.source_id,x.fingerprint,(v_records->>x.record_id::text)::uuid,x.imported_at
 from pg_catalog.jsonb_to_recordset(coalesce(p_backup->'legacy_imports','[]'::jsonb)) as x(source_id text,fingerprint text,record_id uuid,imported_at timestamptz);
 insert into public.medication_doses(id,owner_id,routine_id,scheduled_at,confirmed_at,record_id,title_snapshot,quantity_snapshot)
 select pg_catalog.gen_random_uuid(),v_owner,(v_routines->>x.routine_id::text)::uuid,x.scheduled_at,x.confirmed_at,(v_records->>x.record_id::text)::uuid,x.title_snapshot,x.quantity_snapshot
 from pg_catalog.jsonb_to_recordset(p_backup->'doses') as x(id uuid,routine_id uuid,scheduled_at timestamptz,confirmed_at timestamptz,record_id uuid,title_snapshot text,quantity_snapshot text);
 insert into public.record_document_links(id,owner_id,record_id,document_id,page_number,source_excerpt,created_at)
 select pg_catalog.gen_random_uuid(),v_owner,(v_records->>x.record_id::text)::uuid,null,x.page_number,x.source_excerpt,x.created_at
 from pg_catalog.jsonb_to_recordset(p_backup->'document_links') as x(id uuid,record_id uuid,page_number integer,source_excerpt text,created_at timestamptz);
 v_counts:=pg_catalog.jsonb_build_object('records',pg_catalog.jsonb_array_length(p_backup->'records'),'routines',pg_catalog.jsonb_array_length(p_backup->'routines'),'doses',pg_catalog.jsonb_array_length(p_backup->'doses'),'document_links',pg_catalog.jsonb_array_length(p_backup->'document_links'));
 return v_counts;
end $$;

create or replace function public.finish_document_restore(p_backup jsonb,p_batch uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_counts jsonb; v_records jsonb; v_routines jsonb; v_documents jsonb; v_batch public.restore_batches%rowtype;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if p_backup is not null and p_backup ? 'legacy_imports' and (pg_catalog.jsonb_typeof(p_backup->'legacy_imports') is distinct from 'array' or pg_catalog.jsonb_array_length(p_backup->'legacy_imports')>50000) then raise exception 'Histórico de importação inválido'; end if;
 if p_backup is null or pg_catalog.octet_length(p_backup::text)>8388608 or p_backup->>'version' is distinct from '1' or p_backup->>'timezone' is distinct from 'America/Fortaleza' then raise exception 'Backup inválido'; end if;
 if pg_catalog.jsonb_typeof(p_backup->'records') is distinct from 'array' or pg_catalog.jsonb_typeof(p_backup->'routines') is distinct from 'array' or pg_catalog.jsonb_typeof(p_backup->'doses') is distinct from 'array' or pg_catalog.jsonb_typeof(p_backup->'documents') is distinct from 'array' or pg_catalog.jsonb_typeof(p_backup->'document_links') is distinct from 'array' then raise exception 'Backup inválido'; end if;
 if pg_catalog.jsonb_array_length(p_backup->'records')>50000 or pg_catalog.jsonb_array_length(p_backup->'routines')>5000 or pg_catalog.jsonb_array_length(p_backup->'doses')>50000 or pg_catalog.jsonb_array_length(p_backup->'document_links')>50000 or pg_catalog.jsonb_array_length(p_backup->'documents')>1000 then raise exception 'Backup não suportado'; end if;
 -- Serialize restorations for this account. Unique constraints and FKs remain final concurrency guards.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('restore:'||v_owner::text,0));
 -- Prevent other writers from populating this account between the empty check and inserts.
 lock table public.health_records, public.medication_routines, public.medication_doses, public.health_documents, public.record_document_links, public.legacy_record_imports in share row exclusive mode;
 select * into v_batch from public.restore_batches where id=p_batch and owner_id=v_owner for update;
 if not found or v_batch.status<>'active' or v_batch.created_at<now()-interval '24 hours' then raise exception 'Lote inválido ou expirado'; end if;
 if (select count(*) from public.restore_staged_files where batch_id=p_batch)<>pg_catalog.jsonb_array_length(p_backup->'documents') or exists(
  select 1 from pg_catalog.jsonb_array_elements(p_backup->'documents') d
  left join public.restore_staged_files f on f.batch_id=p_batch and f.owner_id=v_owner and f.source_id=(d->>'id')::uuid
  where f.source_id is null or f.state <> 'ready' or f.size is distinct from (d->>'size')::bigint or f.mime is distinct from d->>'mime'
 ) or exists(select 1 from pg_catalog.jsonb_array_elements(p_backup->'documents') d group by (d->>'id')::uuid having count(*)>1) then raise exception 'Documentos ausentes ou divergentes'; end if;
 if exists(select 1 from public.health_records where owner_id=v_owner) or exists(select 1 from public.medication_routines where owner_id=v_owner) or exists(select 1 from public.medication_doses where owner_id=v_owner) or exists(select 1 from public.health_documents where owner_id=v_owner) or exists(select 1 from public.record_document_links where owner_id=v_owner) or exists(select 1 from public.legacy_record_imports where owner_id=v_owner) then raise exception 'A conta precisa estar vazia para restaurar'; end if;
 if exists(select 1 from pg_catalog.jsonb_array_elements(p_backup->'doses') x group by (x->>'id')::uuid having count(*)>1) or exists(select 1 from pg_catalog.jsonb_array_elements(p_backup->'document_links') x group by (x->>'id')::uuid having count(*)>1) then raise exception 'Identificadores duplicados'; end if;
 -- All referenced records and routines must be included in the submitted backup.
 if exists (
  select 1 from pg_catalog.jsonb_array_elements(p_backup->'doses') d
  left join pg_catalog.jsonb_array_elements(p_backup->'records') r on r->>'id'=d->>'record_id'
  left join pg_catalog.jsonb_array_elements(p_backup->'routines') t on t->>'id'=d->>'routine_id'
  where r is null or r->>'kind' is distinct from 'medication' or r->'data'->>'status' is distinct from 'Tomado' or d->>'confirmed_at' is null or t is null
 ) then raise exception 'Confirmação inválida no backup'; end if;
 if exists (
  select 1 from pg_catalog.jsonb_array_elements(p_backup->'document_links') l
  left join pg_catalog.jsonb_array_elements(p_backup->'records') r on r->>'id'=l->>'record_id'
  where r is null or (l->>'document_id' is not null and not exists(select 1 from public.restore_staged_files f where f.batch_id=p_batch and f.owner_id=v_owner and f.source_id=(l->>'document_id')::uuid))
 ) then raise exception 'Vínculo inválido no backup'; end if;
 select coalesce(pg_catalog.jsonb_object_agg(x->>'id',pg_catalog.gen_random_uuid()),'{}'::jsonb) into v_records from pg_catalog.jsonb_array_elements(p_backup->'records') x;
 select coalesce(pg_catalog.jsonb_object_agg(x->>'id',pg_catalog.gen_random_uuid()),'{}'::jsonb) into v_routines from pg_catalog.jsonb_array_elements(p_backup->'routines') x;
 if (select count(*) from pg_catalog.jsonb_object_keys(v_records)) <> pg_catalog.jsonb_array_length(p_backup->'records') or (select count(*) from pg_catalog.jsonb_object_keys(v_routines)) <> pg_catalog.jsonb_array_length(p_backup->'routines') then raise exception 'Identificadores duplicados'; end if;
 insert into public.medication_routines(id,owner_id,title,quantity,times,days,start_date,end_date,active,notes,created_at,updated_at)
 select (v_routines->>x.id::text)::uuid,v_owner,x.title,x.quantity,x.times,x.days,x.start_date,x.end_date,x.active,x.notes,x.created_at,x.updated_at
 from pg_catalog.jsonb_to_recordset(p_backup->'routines') as x(id uuid,title text,quantity text,times text[],days integer[],start_date date,end_date date,active boolean,notes text,created_at timestamptz,updated_at timestamptz);
 insert into public.health_records(id,owner_id,kind,at,observed_date,data,created_at,updated_at)
 select (v_records->>x.id::text)::uuid,v_owner,x.kind,x.at,x.observed_date,x.data,x.created_at,x.updated_at
 from pg_catalog.jsonb_to_recordset(p_backup->'records') as x(id uuid,kind text,at timestamptz,observed_date date,data jsonb,created_at timestamptz,updated_at timestamptz);
 if exists(select 1 from pg_catalog.jsonb_array_elements(coalesce(p_backup->'legacy_imports','[]'::jsonb)) l where pg_catalog.jsonb_typeof(l->'source_id') is distinct from 'string' or length(l->>'source_id') not between 1 and 300 or coalesce(l->>'fingerprint','') !~ '^[0-9a-f]{32}$' or pg_catalog.jsonb_typeof(l->'imported_at') is distinct from 'string') then raise exception 'Histórico de importação inválido'; end if;
 if exists(select 1 from pg_catalog.jsonb_array_elements(coalesce(p_backup->'legacy_imports','[]'::jsonb)) l where l->>'record_id' is not null and not (v_records ? (l->>'record_id'))) then raise exception 'Histórico de importação sem registro correspondente'; end if;
 insert into public.legacy_record_imports(owner_id,source_id,fingerprint,record_id,imported_at)
 select v_owner,x.source_id,x.fingerprint,(v_records->>x.record_id::text)::uuid,x.imported_at
 from pg_catalog.jsonb_to_recordset(coalesce(p_backup->'legacy_imports','[]'::jsonb)) as x(source_id text,fingerprint text,record_id uuid,imported_at timestamptz);
 insert into public.medication_doses(id,owner_id,routine_id,scheduled_at,confirmed_at,record_id,title_snapshot,quantity_snapshot)
 select pg_catalog.gen_random_uuid(),v_owner,(v_routines->>x.routine_id::text)::uuid,x.scheduled_at,x.confirmed_at,(v_records->>x.record_id::text)::uuid,x.title_snapshot,x.quantity_snapshot
 from pg_catalog.jsonb_to_recordset(p_backup->'doses') as x(id uuid,routine_id uuid,scheduled_at timestamptz,confirmed_at timestamptz,record_id uuid,title_snapshot text,quantity_snapshot text);
 select coalesce(pg_catalog.jsonb_object_agg(source_id::text,document_id),'{}'::jsonb) into v_documents from public.restore_staged_files where batch_id=p_batch and owner_id=v_owner;
 insert into public.health_documents(id,owner_id,filename,mime,size,storage_path,uploaded_at)
 select document_id,owner_id,filename,mime,size,storage_path,uploaded_at from public.restore_staged_files where batch_id=p_batch and owner_id=v_owner;
 insert into public.record_document_links(id,owner_id,record_id,document_id,page_number,source_excerpt,created_at)
 select pg_catalog.gen_random_uuid(),v_owner,(v_records->>x.record_id::text)::uuid,(v_documents->>x.document_id::text)::uuid,x.page_number,x.source_excerpt,x.created_at
 from pg_catalog.jsonb_to_recordset(p_backup->'document_links') as x(id uuid,record_id uuid,document_id uuid,page_number integer,source_excerpt text,created_at timestamptz);
 update public.restore_batches set status='committed' where id=p_batch and owner_id=v_owner;
 v_counts:=pg_catalog.jsonb_build_object('records',pg_catalog.jsonb_array_length(p_backup->'records'),'routines',pg_catalog.jsonb_array_length(p_backup->'routines'),'doses',pg_catalog.jsonb_array_length(p_backup->'doses'),'document_links',pg_catalog.jsonb_array_length(p_backup->'document_links'));
 return v_counts;
end $$;

