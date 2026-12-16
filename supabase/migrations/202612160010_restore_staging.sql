-- Private staging for a future coordinated document restore. No binary upload policy is granted.
create table public.restore_batches (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'active' check(status in ('active','cleaning','committed','cleaned')),
 created_at timestamptz not null default now(),
 unique(owner_id,id)
);
create unique index restore_one_open_batch on public.restore_batches(owner_id) where status in ('active','cleaning');
create table public.restore_staged_files (
 batch_id uuid not null, owner_id uuid not null,
 source_id uuid not null, document_id uuid not null unique,
 filename text not null check(length(filename) between 1 and 255),
 mime text not null check(mime in ('application/pdf','image/jpeg','image/png','image/webp')),
 size bigint not null check(size between 1 and 12582912),
 storage_path text not null unique,
 uploaded_at timestamptz not null,
 primary key(batch_id,source_id),
 foreign key(owner_id,batch_id) references public.restore_batches(owner_id,id) on delete cascade,
 check(storage_path=owner_id::text||'/'||document_id::text)
);
alter table public.restore_batches enable row level security;
alter table public.restore_staged_files enable row level security;
revoke all on public.restore_batches,public.restore_staged_files from public,anon,authenticated;

create function public.begin_document_restore() returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_id uuid;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('restore:'||v_owner::text,0));
 lock table public.health_records, public.medication_routines, public.medication_doses, public.health_documents, public.record_document_links in share row exclusive mode;
 if exists(select 1 from public.health_records where owner_id=v_owner) or exists(select 1 from public.medication_routines where owner_id=v_owner) or exists(select 1 from public.medication_doses where owner_id=v_owner) or exists(select 1 from public.health_documents where owner_id=v_owner) or exists(select 1 from public.record_document_links where owner_id=v_owner) then raise exception 'A conta precisa estar vazia para restaurar'; end if;
 insert into public.restore_batches(owner_id) values(v_owner) returning id into v_id;
 return v_id;
end $$;

-- Only the authenticated Edge service may register an already validated private object.
create function public.register_restore_file(p_batch uuid,p_owner uuid,p_source uuid,p_document uuid,p_filename text,p_mime text,p_size bigint,p_uploaded_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare v_batch public.restore_batches%rowtype; v_count bigint; v_total bigint;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Serviço obrigatório'; end if;
 select * into v_batch from public.restore_batches where id=p_batch and owner_id=p_owner for update;
 if not found or v_batch.status<>'active' or v_batch.created_at < now()-interval '24 hours' then raise exception 'Lote inválido ou expirado'; end if;
 select count(*),coalesce(sum(size),0) into v_count,v_total from public.restore_staged_files where batch_id=p_batch;
 if v_count>=1000 or p_size is null or p_size<1 or p_size>12582912 or v_total+p_size>104857600 or p_uploaded_at is null or p_source is null or p_document is null then raise exception 'Limite ou dados inválidos'; end if;
 insert into public.restore_staged_files(batch_id,owner_id,source_id,document_id,filename,mime,size,storage_path,uploaded_at)
 values(p_batch,p_owner,p_source,p_document,p_filename,p_mime,p_size,p_owner::text||'/'||p_document::text,p_uploaded_at);
end $$;
revoke all on function public.begin_document_restore() from public,anon;
grant execute on function public.begin_document_restore() to authenticated;
revoke all on function public.register_restore_file(uuid,uuid,uuid,uuid,text,text,bigint,timestamptz) from public,anon,authenticated;
grant execute on function public.register_restore_file(uuid,uuid,uuid,uuid,text,text,bigint,timestamptz) to service_role;
-- Empty batches can be cancelled without touching Storage.
create function public.cancel_empty_document_restore(p_batch uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_batch public.restore_batches%rowtype;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 select * into v_batch from public.restore_batches where id=p_batch and owner_id=v_owner for update;
 if not found or v_batch.status<>'active' or exists(select 1 from public.restore_staged_files where batch_id=p_batch) then return false; end if;
 update public.restore_batches set status='cleaned' where id=p_batch;
 return true;
end $$;
revoke all on function public.cancel_empty_document_restore(uuid) from public,anon;
grant execute on function public.cancel_empty_document_restore(uuid) to authenticated;
