-- Device subscriptions and delivery attempts. Only a server role can claim or send.
create table public.push_subscriptions (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 endpoint text not null unique check(length(endpoint) between 10 and 2048), p256dh text not null, auth_key text not null,
 device_label text not null default 'Este dispositivo' check(length(device_label) between 1 and 100),
 enabled boolean not null default true, created_at timestamptz not null default now(), last_seen timestamptz not null default now(),
 unique(owner_id,id)
);
alter table public.push_subscriptions enable row level security;
create policy push_subscriptions_read on public.push_subscriptions for select to authenticated using(auth.uid()=owner_id);
create policy push_subscriptions_delete on public.push_subscriptions for delete to authenticated using(auth.uid()=owner_id);
grant select,delete on public.push_subscriptions to authenticated;

create table public.notification_deliveries (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 routine_id uuid not null, subscription_id uuid not null, scheduled_at timestamptz not null,
 status text not null default 'pending' check(status in ('pending','attempting','sent','failed','expired','cancelled')),
 attempts integer not null default 0 check(attempts between 0 and 3), attempted_at timestamptz, sent_at timestamptz, next_attempt_at timestamptz not null default now(), error_code text,
 foreign key(owner_id,routine_id) references public.medication_routines(owner_id,id) on delete cascade,
 foreign key(owner_id,subscription_id) references public.push_subscriptions(owner_id,id) on delete cascade,
 constraint notification_delivery_occurrence_unique unique(owner_id,routine_id,scheduled_at,subscription_id)
);
alter table public.notification_deliveries enable row level security;
create policy notification_deliveries_read on public.notification_deliveries for select to authenticated using(auth.uid()=owner_id);
grant select on public.notification_deliveries to authenticated;

create or replace function public.register_push_subscription(p_endpoint text,p_p256dh text,p_auth text,p_label text default 'Este dispositivo')
returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_id uuid;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 -- Restrict destinations so a compromised account cannot use the push sender as a generic HTTP proxy.
 if p_endpoint is null or length(p_endpoint)>2048 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)(/|$)' or
    p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{87}$' or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{22}$' or
    p_label is null or length(btrim(p_label)) not between 1 and 100 then raise exception 'Inscrição inválida'; end if;
 insert into public.push_subscriptions(owner_id,endpoint,p256dh,auth_key,device_label)
 values(v_owner,p_endpoint,p_p256dh,p_auth,btrim(p_label))
 on conflict(endpoint) do update set p256dh=excluded.p256dh,auth_key=excluded.auth_key,device_label=excluded.device_label,enabled=true,last_seen=now()
 where push_subscriptions.owner_id=v_owner returning id into v_id;
 if v_id is null then raise exception 'Inscrição indisponível'; end if;
 return v_id;
end $$;
revoke all on function public.register_push_subscription(text,text,text,text) from public,anon;
grant execute on function public.register_push_subscription(text,text,text,text) to authenticated;

-- Scheduler may call repeatedly or concurrently. A unique key and row locks prevent two active claims.
create or replace function public.claim_due_push(p_limit integer default 100)
returns table(delivery_id uuid,owner_id uuid,routine_id uuid,scheduled_at timestamptz,subscription_id uuid,endpoint text,p256dh text,auth_key text,attempts integer)
language plpgsql security definer set search_path='' as $$
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Serviço autorizado obrigatório'; end if;
 update public.notification_deliveries nd set status='expired' where nd.status in ('pending','attempting') and nd.scheduled_at<now()-interval '5 minutes';
 insert into public.notification_deliveries(owner_id,routine_id,subscription_id,scheduled_at)
 select r.owner_id,r.id,s.id,((d.local_date::text||' '||t.time)::timestamp at time zone 'America/Fortaleza')
 from public.medication_routines r
 cross join lateral (select (now() at time zone 'America/Fortaleza')::date as local_date union all select (now() at time zone 'America/Fortaleza')::date-1) d
 cross join lateral unnest(r.times) as t(time)
 join public.push_subscriptions s on s.owner_id=r.owner_id and s.enabled
 where r.active and d.local_date>=r.start_date and (r.end_date is null or d.local_date<=r.end_date)
   and extract(dow from d.local_date)::integer=any(r.days)
   and ((d.local_date::text||' '||t.time)::timestamp at time zone 'America/Fortaleza') between now()-interval '5 minutes' and now()
   and not exists(select 1 from public.medication_doses md where md.owner_id=r.owner_id and md.routine_id=r.id and md.scheduled_at=((d.local_date::text||' '||t.time)::timestamp at time zone 'America/Fortaleza'))
 on conflict on constraint notification_delivery_occurrence_unique do nothing;
 return query
 with picked as (
   select nd.id from public.notification_deliveries nd
   where nd.scheduled_at>=now()-interval '5 minutes' and nd.attempts<3 and nd.next_attempt_at<=now()
     and (nd.status='pending' or (nd.status='attempting' and nd.attempted_at<now()-interval '2 minutes'))
   order by nd.scheduled_at,nd.id for update skip locked limit greatest(1,least(coalesce(p_limit,100),100))
 ), claimed as (
   update public.notification_deliveries nd set status='attempting',attempts=nd.attempts+1,attempted_at=now()
   from picked where nd.id=picked.id returning nd.*
 )
 select c.id,c.owner_id,c.routine_id,c.scheduled_at,c.subscription_id,s.endpoint,s.p256dh,s.auth_key,c.attempts
 from claimed c join public.push_subscriptions s on s.id=c.subscription_id and s.owner_id=c.owner_id;
end $$;
revoke all on function public.claim_due_push(integer) from public,anon,authenticated;
grant execute on function public.claim_due_push(integer) to service_role;

create or replace function public.push_delivery_is_eligible(p_delivery uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.role()='service_role' and exists(
  select 1 from public.notification_deliveries n join public.medication_routines r on r.id=n.routine_id and r.owner_id=n.owner_id
  join public.push_subscriptions s on s.id=n.subscription_id and s.owner_id=n.owner_id
  where n.id=p_delivery and n.status='attempting' and n.scheduled_at between now()-interval '5 minutes' and now()
    and s.enabled and r.active and (n.scheduled_at at time zone 'America/Fortaleza')::date>=r.start_date
    and (r.end_date is null or (n.scheduled_at at time zone 'America/Fortaleza')::date<=r.end_date)
    and extract(dow from n.scheduled_at at time zone 'America/Fortaleza')::integer=any(r.days)
    and to_char(n.scheduled_at at time zone 'America/Fortaleza','HH24:MI')=any(r.times)
    and not exists(select 1 from public.medication_doses md where md.owner_id=n.owner_id and md.routine_id=n.routine_id and md.scheduled_at=n.scheduled_at)
 )
$$;
revoke all on function public.push_delivery_is_eligible(uuid) from public,anon,authenticated;
grant execute on function public.push_delivery_is_eligible(uuid) to service_role;

create table public.push_test_limits(owner_id uuid primary key references auth.users(id) on delete cascade,last_attempt timestamptz not null);
alter table public.push_test_limits enable row level security;
create or replace function public.claim_push_test() returns boolean language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_owner_updated uuid;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 insert into public.push_test_limits(owner_id,last_attempt) values(v_owner,now())
 on conflict(owner_id) do update set last_attempt=excluded.last_attempt where push_test_limits.last_attempt < now()-interval '1 minute'
 returning owner_id into v_owner_updated;
 return v_owner_updated is not null;
end $$;
revoke all on function public.claim_push_test() from public,anon;
grant execute on function public.claim_push_test() to authenticated;
