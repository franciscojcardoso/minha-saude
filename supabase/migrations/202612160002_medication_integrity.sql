-- Medication confirmations must be changed only by the authenticated RPCs below.
-- Apply after the initial migration and test in a disposable Supabase project.
alter table public.health_records add constraint health_records_owner_id_id_unique unique(owner_id,id);
alter table public.medication_doses drop constraint medication_doses_record_id_fkey;
alter table public.medication_doses add constraint medication_doses_record_owner_fkey
  foreign key(owner_id,record_id) references public.health_records(owner_id,id);
create unique index medication_doses_record_unique on public.medication_doses(record_id);

create or replace function public.validate_medication_routine() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from unnest(new.times) as t where t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
     or cardinality(new.times) <> (select count(distinct t) from unnest(new.times) as t)
     or cardinality(new.days) <> (select count(distinct d) from unnest(new.days) as d) then
    raise exception 'Horários ou dias inválidos ou duplicados';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger validate_medication_routine before insert or update on public.medication_routines
for each row execute function public.validate_medication_routine();

create or replace function public.protect_linked_medication_record() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.medication_doses d where d.owner_id = old.owner_id and d.record_id = old.id) then
    raise exception 'Desfaça a confirmação pela agenda antes de alterar este registro';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger protect_linked_medication_record before update or delete on public.health_records
for each row execute function public.protect_linked_medication_record();

create or replace function public.confirm_medication_dose(p_routine_id uuid, p_scheduled_at timestamptz, p_confirm_early boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_routine public.medication_routines%rowtype;
  v_local timestamp;
  v_now_local timestamp;
  v_record uuid;
  v_dose uuid;
begin
  if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
  if p_routine_id is null or p_scheduled_at is null then raise exception 'Ocorrência inválida'; end if;
  -- Serialize concurrent confirmations of the same occurrence, including two devices.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_owner::text || ':' || p_routine_id::text || ':' || extract(epoch from p_scheduled_at)::text, 0));
  select id into v_dose from public.medication_doses where owner_id=v_owner and routine_id=p_routine_id and scheduled_at=p_scheduled_at;
  if found then return v_dose; end if;
  select * into v_routine from public.medication_routines where owner_id=v_owner and id=p_routine_id for share;
  if not found or not v_routine.active then raise exception 'Rotina não encontrada ou pausada'; end if;
  v_local := p_scheduled_at at time zone 'America/Fortaleza';
  v_now_local := now() at time zone 'America/Fortaleza';
  if v_local::date > v_now_local::date then raise exception 'Não é possível confirmar uma data futura'; end if;
  if p_scheduled_at > now() and not coalesce(p_confirm_early,false) then raise exception 'Confirme que a tomada já ocorreu antes do horário'; end if;
  if v_local::date < v_routine.start_date or (v_routine.end_date is not null and v_local::date > v_routine.end_date)
     or not (extract(dow from v_local)::integer = any(v_routine.days))
     or not (to_char(v_local,'HH24:MI') = any(v_routine.times))
     or extract(second from v_local) <> 0 then
    raise exception 'Horário não pertence à rotina atual';
  end if;
  insert into public.health_records(owner_id,kind,at,data)
  values(v_owner,'medication',now(),jsonb_build_object('title',v_routine.title,'quantity',v_routine.quantity,'status','Tomado','notes','Confirmado na agenda (' || to_char(v_local,'HH24:MI') || ' · America/Fortaleza)'))
  returning id into v_record;
  insert into public.medication_doses(owner_id,routine_id,scheduled_at,record_id,title_snapshot,quantity_snapshot)
  values(v_owner,p_routine_id,p_scheduled_at,v_record,v_routine.title,v_routine.quantity)
  returning id into v_dose;
  return v_dose;
end $$;

create or replace function public.undo_medication_dose(p_dose_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_owner uuid := auth.uid(); v_record uuid;
begin
  if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
  delete from public.medication_doses where id=p_dose_id and owner_id=v_owner returning record_id into v_record;
  if not found then return false; end if;
  delete from public.health_records where id=v_record and owner_id=v_owner;
  return true;
end $$;
revoke all on function public.confirm_medication_dose(uuid,timestamptz,boolean) from public, anon;
revoke all on function public.undo_medication_dose(uuid) from public, anon;
grant execute on function public.confirm_medication_dose(uuid,timestamptz,boolean) to authenticated;
grant execute on function public.undo_medication_dose(uuid) to authenticated;
