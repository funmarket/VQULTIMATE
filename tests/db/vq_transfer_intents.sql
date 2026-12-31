-- R02: a lost acknowledgement must never become a second debit.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
 ('b0200000-0000-4000-8000-000000000001','{"handle":"r02sender","display_name":"R02 sender"}'),
 ('b0200000-0000-4000-8000-000000000002','{"handle":"r02recipient","display_name":"R02 recipient"}'),
 ('b0200000-0000-4000-8000-000000000003','{"handle":"r02other","display_name":"R02 other"}');
update public.vq_accounts set available_balance=case when user_id='b0200000-0000-4000-8000-000000000001' then 50 else 0 end
 where user_id::text like 'b020%';
set role authenticated;
set request.jwt.claim.sub='b0200000-0000-4000-8000-000000000001';
select public.rpc_confirm_adult('1990-01-01');
do $$
declare first_receipt jsonb; replay jsonb; refused jsonb;
begin
 first_receipt:=public.rpc_send_vq('r02recipient',50,'transfer','R02 note','r02-intent');
 assert (first_receipt->>'success')::bool and first_receipt->'receipt'->>'id' is not null, 'missing authoritative receipt';
 replay:=public.rpc_send_vq('r02recipient',50,'transfer','R02 note','r02-intent');
 assert replay=first_receipt,'lost acknowledgement did not return original receipt';
 refused:=public.rpc_send_vq('r02recipient',49,'transfer','R02 note','r02-intent');
 assert not (refused->>'success')::bool and refused->>'code'='intent_conflict','changed amount accepted';
 refused:=public.rpc_send_vq('r02other',50,'transfer','R02 note','r02-intent');
 assert not (refused->>'success')::bool and refused->>'code'='intent_conflict','changed recipient accepted';
 refused:=public.rpc_send_vq('r02recipient',50,'tip','R02 note','r02-intent');
 assert not (refused->>'success')::bool and refused->>'code'='intent_conflict','changed type accepted';
 refused:=public.rpc_send_vq('r02recipient',50,'transfer','changed','r02-intent');
 assert not (refused->>'success')::bool and refused->>'code'='intent_conflict','changed note accepted';
 refused:=public.rpc_send_vq('r02recipient',50,'transfer','R02 note','r02-new');
 assert not (refused->>'success')::bool and refused->>'code'='insufficient_balance','new intent overspent';
end $$;
-- Canonical endpoint: expected actor and canonical profile resolution.
do $$
begin
 assert public.rpc_vq_recipient('b0200000-0000-4000-8000-000000000001','usr_b0200000-0000-4000-8000-000000000002')='b0200000-0000-4000-8000-000000000002';
 begin
   perform public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000003','b0200000-0000-4000-8000-000000000002',1,'tip','forged','b0200000-0000-4000-8000-000000000099');
   raise exception 'spoofed actor accepted';
 exception when insufficient_privilege then null;
 end;
 assert not (public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','b0200000-0000-4000-8000-000000000002',1,'tip','new','b0200000-0000-4000-8000-000000000099')->>'success')::bool;
end $$;
reset role;
do $$ begin
 assert (select available_balance from public.vq_accounts where user_id='b0200000-0000-4000-8000-000000000001')=0;
 assert (select available_balance from public.vq_accounts where user_id='b0200000-0000-4000-8000-000000000002')=50;
 assert (select count(*) from public.vq_transactions where from_user_id='b0200000-0000-4000-8000-000000000001')=1;
end $$;
-- A definitive refusal must remain terminal if a delayed retry arrives after funding.
update public.vq_accounts set available_balance=50 where user_id='b0200000-0000-4000-8000-000000000001';
set role authenticated;
set request.jwt.claim.sub='b0200000-0000-4000-8000-000000000001';
do $$ declare result jsonb;
begin
 result:=public.rpc_send_vq('r02recipient',50,'transfer','R02 note','r02-new');
 assert not (result->>'success')::bool and result->>'code'='insufficient_balance','a previously refused key debited after replenishment';
end $$;
reset role;
do $$ begin
 assert (select available_balance from public.vq_accounts where user_id='b0200000-0000-4000-8000-000000000001')=50;
 assert (select count(*) from public.vq_transactions where from_user_id='b0200000-0000-4000-8000-000000000001')=1;
end $$;
-- Erasure preserves anonymization and must not re-enable an already spent key.
set request.jwt.claim.sub='';
select public.vq_erase_account('b0200000-0000-4000-8000-000000000002');
update public.vq_accounts set available_balance=50 where user_id='b0200000-0000-4000-8000-000000000001';
set role authenticated;
set request.jwt.claim.sub='b0200000-0000-4000-8000-000000000001';
do $$
declare result jsonb;
begin
 result:=public.rpc_send_vq('r02other',50,'transfer','R02 note','r02-intent');
 assert result->>'code'='intent_conflict','erasure enabled reuse of an already spent intent';
 result:=public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','b0200000-0000-4000-8000-000000000002',50,'tip','erased','b0200000-0000-4000-8000-000000000099');
 assert not (result->>'success')::bool,'erased recipient received a new transfer';
end $$;
reset role;
do $$ begin
 assert (select available_balance from public.vq_accounts where user_id='b0200000-0000-4000-8000-000000000001')=50;
 assert (select count(*) from public.vq_transactions where from_user_id='b0200000-0000-4000-8000-000000000001')=1;
 assert exists(select 1 from public.vq_transactions where from_user_id='b0200000-0000-4000-8000-000000000001' and to_user_id is null and description is null and idempotency_key like 'erased-intent:%');
end $$;
rollback;
select 'R02 replay receipt assertions passed';
