-- Date-only observations retain their precision without inventing a time.
alter table public.health_records alter column at drop not null;
alter table public.health_records add column observed_date date;
alter table public.health_records add constraint health_records_date_precision check ((at is not null and observed_date is null) or (at is null and observed_date is not null));
create index health_records_owner_observed_date on public.health_records(owner_id,observed_date desc);

-- A document can be deleted without deleting the record extracted from it.
alter table public.health_documents add constraint health_documents_owner_id_id_unique unique(owner_id,id);
create table public.record_document_links (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 record_id uuid not null,
 document_id uuid,
 page_number integer check(page_number between 1 and 10),
 source_excerpt text not null default '' check(length(source_excerpt)<=500),
 created_at timestamptz not null default now(),
 foreign key(owner_id,record_id) references public.health_records(owner_id,id) on delete cascade,
 foreign key(owner_id,document_id) references public.health_documents(owner_id,id) on delete set null (document_id),
 unique(owner_id,record_id,document_id,page_number)
);
alter table public.record_document_links enable row level security;
create policy document_links_select on public.record_document_links for select to authenticated using(auth.uid()=owner_id);
create policy document_links_insert on public.record_document_links for insert to authenticated with check(auth.uid()=owner_id);
grant select,insert on public.record_document_links to authenticated;

create or replace function public.save_document_suggestion(p_document_id uuid,p_at timestamptz,p_date date,p_kind text,p_data jsonb,p_page integer,p_excerpt text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_record uuid;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if p_kind not in ('exam','pressure') or ((p_at is null) = (p_date is null)) or p_page is null or p_page not between 1 and 10 or length(coalesce(p_excerpt,''))>500 then raise exception 'Sugestão inválida'; end if;
 if not exists(select 1 from public.health_documents where id=p_document_id and owner_id=v_owner) then raise exception 'Documento não encontrado'; end if;
 insert into public.health_records(owner_id,kind,at,observed_date,data) values(v_owner,p_kind,p_at,p_date,p_data) returning id into v_record;
 insert into public.record_document_links(owner_id,record_id,document_id,page_number,source_excerpt) values(v_owner,v_record,p_document_id,p_page,coalesce(p_excerpt,''));
 return v_record;
end $$;
revoke all on function public.save_document_suggestion(uuid,timestamptz,date,text,jsonb,integer,text) from public,anon;
grant execute on function public.save_document_suggestion(uuid,timestamptz,date,text,jsonb,integer,text) to authenticated;
