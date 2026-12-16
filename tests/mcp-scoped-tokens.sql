begin;
insert into auth.users(id) values('00000000-0000-4000-8000-000000000003'),('00000000-0000-4000-8000-000000000004') on conflict do nothing;
create temporary table tokens_test(read_id uuid,write_id uuid); grant all on tokens_test to authenticated,service_role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
insert into tokens_test values(public.issue_mcp_token(repeat('a',64),'Leitura',false),public.issue_mcp_token(repeat('b',64),'Propostas',true));
do $$ begin
 begin perform token_hash from public.mcp_access_tokens; raise exception 'Digest legível'; exception when insufficient_privilege then null; end;
 begin perform public.resolve_mcp_token(repeat('a',64)); raise exception 'Cliente autenticou digest diretamente'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
 if exists(select id from public.mcp_access_tokens) or public.revoke_mcp_token((select write_id from tokens_test)) then raise exception 'Outra conta acessou credencial'; end if;
end $$;
reset role;
set local role service_role;
select set_config('request.jwt.claim.role','service_role',true);
do $$ declare obj jsonb; begin
 obj:=public.resolve_mcp_token(repeat('a',64));
 if obj->>'owner_id'<>'00000000-0000-4000-8000-000000000003' or (obj->>'can_propose')::boolean then raise exception 'Credencial de leitura inválida'; end if;
 begin perform public.propose_mcp_records_scoped(repeat('a',64),'70000000-0000-4000-8000-000000000001','[{"kind":"meal","at":"2026-01-01T12:00:00Z","data":{"description":"Fictício"}}]'); raise exception 'Leitura propôs escrita'; exception when raise_exception then if sqlerrm='Leitura propôs escrita' then raise; end if; end;
 perform public.propose_mcp_records_scoped(repeat('b',64),'70000000-0000-4000-8000-000000000001','[{"kind":"meal","at":"2026-01-01T12:00:00Z","data":{"description":"Fictício"}}]');
 if exists(select 1 from public.health_records where owner_id='00000000-0000-4000-8000-000000000003') then raise exception 'Proposta gravou registros'; end if;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $$ begin if not exists(select 1 from public.mcp_record_proposals where id='70000000-0000-4000-8000-000000000001') then raise exception 'Proposta em conta errada'; end if; if not public.revoke_mcp_token((select write_id from tokens_test)) then raise exception 'Revogação falhou'; end if; end $$;
reset role;
set local role service_role;
do $$ begin
 if public.resolve_mcp_token(repeat('b',64)) is not null then raise exception 'Credencial revogada aceita'; end if;
 begin perform public.propose_mcp_records_scoped(repeat('b',64),'70000000-0000-4000-8000-000000000002','[]'); raise exception 'Proposta após revogação'; exception when raise_exception then if sqlerrm='Proposta após revogação' then raise; end if; end;
end $$;
rollback;
