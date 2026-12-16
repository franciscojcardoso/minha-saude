-- Synthetic data, disposable database only; assumes database-smoke.sql users exist.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
insert into public.medication_routines(id,title,times,days,start_date) values
 ('10000000-0000-4000-8000-000000000002','Teste fictício',array[to_char(now() at time zone 'America/Fortaleza','HH24:MI')],array[0,1,2,3,4,5,6],(now() at time zone 'America/Fortaleza')::date);
do $$ begin
 perform public.register_push_subscription('https://fcm.googleapis.com/fcm/send/test',repeat('A',87),repeat('B',22),'Dispositivo fictício');
 begin
  perform public.register_push_subscription('https://example.com/internal',repeat('A',87),repeat('B',22),'Inválido');
  raise exception 'Endpoint deveria ter sido rejeitado';
 exception when raise_exception then if sqlerrm='Endpoint deveria ter sido rejeitado' then raise; end if; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 begin
  perform public.register_push_subscription('https://fcm.googleapis.com/fcm/send/test',repeat('A',87),repeat('B',22),'Outro');
  raise exception 'Outro usuário não pode reutilizar endpoint';
 exception when raise_exception then if sqlerrm='Outro usuário não pode reutilizar endpoint' then raise; end if; end;
end $$;
reset role;
set role service_role;
select set_config('request.jwt.claim.role','service_role',false);
do $$ declare n int; claimed uuid; begin
 select count(*),min(delivery_id::text)::uuid into n,claimed from public.claim_due_push(100);
 if n<>1 then raise exception 'Esperava uma tentativa, obtive %',n; end if;
 if not public.push_delivery_is_eligible(claimed) then raise exception 'Ocorrência deveria estar elegível'; end if;
 select count(*) into n from public.claim_due_push(100);
 if n<>0 then raise exception 'Tentativa reivindicada duas vezes'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
select public.confirm_medication_dose('10000000-0000-4000-8000-000000000002',date_trunc('minute',now()),false);
reset role;
set role service_role;
select set_config('request.jwt.claim.role','service_role',false);
do $$ declare d uuid; begin
 select id into d from public.notification_deliveries where routine_id='10000000-0000-4000-8000-000000000002';
 if public.push_delivery_is_eligible(d) then raise exception 'Tomada confirmada não deve gerar push'; end if;
end $$;
reset role;
-- A paused routine must not enqueue reminders for another slot.
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
insert into public.medication_routines(id,title,times,days,start_date,active) values
 ('10000000-0000-4000-8000-000000000003','Pausado fictício',array[to_char(now() at time zone 'America/Fortaleza','HH24:MI')],array[0,1,2,3,4,5,6],(now() at time zone 'America/Fortaleza')::date,false);
reset role;
set role service_role;
select set_config('request.jwt.claim.role','service_role',false);
do $$ declare n int; begin
 select count(*) into n from public.claim_due_push(100);
 if n<>0 then raise exception 'Rotina pausada não deve gerar lembrete'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
do $$ begin
 if not public.claim_push_test() then raise exception 'Primeiro teste deveria ser aceito'; end if;
 if public.claim_push_test() then raise exception 'Limite de teste não foi aplicado'; end if;
end $$;
reset role;
