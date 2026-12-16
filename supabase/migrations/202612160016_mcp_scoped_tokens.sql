-- Dedicated high-entropy integration credentials; only SHA-256 digests are stored.
create table public.mcp_access_tokens (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 token_hash text not null unique check(token_hash ~ '^[0-9a-f]{64}$'),
 label text not null check(length(btrim(label)) between 1 and 80), can_propose boolean not null default false,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '30 days', revoked_at timestamptz
);
alter table public.mcp_access_tokens enable row level security;
create policy mcp_tokens_owner on public.mcp_access_tokens for select to authenticated using(owner_id=auth.uid());
revoke all on public.mcp_access_tokens from public,anon,authenticated;
grant select(id,label,can_propose,created_at,expires_at,revoked_at) on public.mcp_access_tokens to authenticated;

create function public.issue_mcp_token(p_hash text,p_label text,p_can_propose boolean default false) returns uuid language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid(); v_id uuid;
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_label is null or length(btrim(p_label)) not between 1 and 80 or p_can_propose is null then raise exception 'Dados inválidos'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mcp-tokens:'||v_owner::text,0));
 if (select count(*) from public.mcp_access_tokens where owner_id=v_owner and revoked_at is null and expires_at>now())>=5 then raise exception 'Limite de credenciais ativas'; end if;
 insert into public.mcp_access_tokens(owner_id,token_hash,label,can_propose) values(v_owner,p_hash,btrim(p_label),p_can_propose) returning id into v_id;
 return v_id;
end $$;
create function public.revoke_mcp_token(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare v_owner uuid:=auth.uid();
begin
 if v_owner is null then raise exception 'Autenticação obrigatória'; end if;
 update public.mcp_access_tokens set revoked_at=now() where owner_id=v_owner and id=p_id and revoked_at is null;
 return found;
end $$;
create function public.resolve_mcp_token(p_hash text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_token public.mcp_access_tokens%rowtype;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Serviço obrigatório'; end if;
 select * into v_token from public.mcp_access_tokens where token_hash=p_hash and revoked_at is null and expires_at>now();
 if not found then return null; end if;
 return pg_catalog.jsonb_build_object('owner_id',v_token.owner_id,'can_propose',v_token.can_propose);
end $$;
revoke all on function public.issue_mcp_token(text,text,boolean),public.revoke_mcp_token(uuid) from public,anon;
grant execute on function public.issue_mcp_token(text,text,boolean),public.revoke_mcp_token(uuid) to authenticated;
revoke all on function public.resolve_mcp_token(text) from public,anon,authenticated;
grant execute on function public.resolve_mcp_token(text) to service_role;

create function public.propose_mcp_records_scoped(p_hash text,p_id uuid,p_records jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_owner uuid; v_old public.mcp_record_proposals%rowtype; v_item jsonb;
begin
 if auth.role() is distinct from 'service_role' then raise exception 'Serviço obrigatório'; end if;
 select owner_id into v_owner from public.mcp_access_tokens where token_hash=p_hash and can_propose and revoked_at is null and expires_at>now() for share;
 if v_owner is null then raise exception 'Credencial inválida ou sem permissão'; end if;
 if p_id is null or pg_catalog.jsonb_typeof(p_records) is distinct from 'array' or pg_catalog.jsonb_array_length(p_records) not between 1 and 50 or pg_catalog.octet_length(p_records::text)>65536 then raise exception 'Proposta inválida'; end if;
 for v_item in select value from pg_catalog.jsonb_array_elements(p_records) loop
  if pg_catalog.jsonb_typeof(v_item) is distinct from 'object' or (v_item - array['kind','at','data']) <> '{}'::jsonb or v_item->>'kind' not in ('glucose','pressure','appointment','exam','exercise','medication','wellbeing','meal') or v_item->>'kind' is null or pg_catalog.jsonb_typeof(v_item->'data') is distinct from 'object' or coalesce(v_item->>'at','') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$' then raise exception 'Registro inválido'; end if;
  perform (v_item->>'at')::timestamptz;
  if exists(select 1 from pg_catalog.jsonb_each(v_item->'data') f where pg_catalog.jsonb_typeof(f.value)<>'string' or length(f.value #>> '{}')>4000) then raise exception 'Campo inválido'; end if;
 end loop;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('mcp-proposal:'||v_owner::text,0));
 select * into v_old from public.mcp_record_proposals where owner_id=v_owner and id=p_id;
 if found then
  if v_old.records is distinct from p_records then raise exception 'Identificador já usado para outra proposta'; end if;
  return pg_catalog.jsonb_build_object('id',v_old.id,'status',v_old.status,'expires_at',v_old.expires_at);
 end if;
 if (select count(*) from public.mcp_record_proposals where owner_id=v_owner and status='pending' and expires_at>now())>=20 then raise exception 'Limite de propostas pendentes'; end if;
 insert into public.mcp_record_proposals(owner_id,id,records) values(v_owner,p_id,p_records) returning * into v_old;
 return pg_catalog.jsonb_build_object('id',v_old.id,'status',v_old.status,'expires_at',v_old.expires_at);
end $$;

revoke all on function public.propose_mcp_records_scoped(text,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.propose_mcp_records_scoped(text,uuid,jsonb) to service_role;
