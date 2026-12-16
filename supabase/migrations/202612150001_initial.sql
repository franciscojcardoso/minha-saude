-- Esquema inicial. Não aplicar em produção sem revisão e testes de isolamento.
create table public.health_records (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 kind text not null check (kind in ('glucose','pressure','appointment','exam','exercise','medication','wellbeing')),
 at timestamptz not null, data jsonb not null check (jsonb_typeof(data) = 'object'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index health_records_owner_at on public.health_records(owner_id, at desc);
create table public.medication_routines (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check(length(trim(title)) between 1 and 200), quantity text not null default '' check(length(quantity)<=150),
 times text[] not null check(cardinality(times) between 1 and 24), days integer[] not null check(cardinality(days) between 1 and 7 and days <@ array[0,1,2,3,4,5,6]),
 start_date date not null, end_date date, active boolean not null default true, notes text not null default '' check(length(notes)<=1000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), check(end_date is null or end_date >= start_date), unique(owner_id,id)
);
create unique index medication_routines_owner_title on public.medication_routines(owner_id, lower(trim(title)));
create table public.medication_doses (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 routine_id uuid not null, scheduled_at timestamptz not null, confirmed_at timestamptz not null default now(), record_id uuid not null references public.health_records(id),
 title_snapshot text not null, quantity_snapshot text not null default '', unique(owner_id,routine_id,scheduled_at),
 foreign key(owner_id,routine_id) references public.medication_routines(owner_id,id)
);
create table public.health_documents (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 filename text not null, mime text not null, size bigint not null check(size between 1 and 12582912), storage_path text not null, uploaded_at timestamptz not null default now()
);
alter table public.health_records enable row level security;
alter table public.medication_routines enable row level security;
alter table public.medication_doses enable row level security;
alter table public.health_documents enable row level security;
create policy records_owner on public.health_records for all to authenticated using (auth.uid()=owner_id) with check (auth.uid()=owner_id);
create policy routines_owner on public.medication_routines for all to authenticated using (auth.uid()=owner_id) with check (auth.uid()=owner_id);
-- Doses are read-only until atomic confirmation and undo RPCs are implemented.
create policy doses_read_owner on public.medication_doses for select to authenticated using (auth.uid()=owner_id);
create policy documents_owner on public.health_documents for all to authenticated using (auth.uid()=owner_id) with check (auth.uid()=owner_id);
