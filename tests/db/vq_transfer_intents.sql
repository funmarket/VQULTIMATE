-- R02: a lost acknowledgement must never become a second debit.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
 ('b0200000-0000-4000-8000-000000000001','{"handle":"r02sender","display_name":"R02 sender"}'),
 ('b0200000-0000-4000-8000-000000000002','{"handle":"r02recipient","display_name":"R02 recipient"}'),
 ('b0200000-0000-4000-8000-000000000003','{"handle":"r02other","display_name":"R02 other"}');
insert into public.profiles(id,handle,display_name) values('r02_legacy','r02legacy','Legacy explorer');
insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs)
 values('b0200000-0000-4000-8000-000000000003','r02_legacy','r02legacy','test','[]');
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
-- Opaque endpoint: legacy links are self-only; only a scoped reference may leave the server.
do $$
declare ref text; legacy_ref text; result jsonb;
begin
 ref:=public.rpc_vq_recipient('b0200000-0000-4000-8000-000000000001','usr_b0200000-0000-4000-8000-000000000002');
 legacy_ref:=public.rpc_vq_recipient('b0200000-0000-4000-8000-000000000001','r02_legacy');
 assert ref ~ '^[0-9a-f]{64}$' and legacy_ref ~ '^[0-9a-f]{64}$' and ref<>legacy_ref,'recipient reference not opaque';
 assert not exists(select 1 from public.s00_test_identity_links where legacy_profile_id='r02_legacy'),'legacy link exposed';
 assert public.rpc_vq_recipient('b0200000-0000-4000-8000-000000000001','usr_b0200000-0000-4000-8000-000000000001') is null;
 assert public.rpc_vq_recipient('b0200000-0000-4000-8000-000000000001','missing') is null;
 perform set_config('r02.ref',ref,false);
 perform set_config('r02.legacy_ref',legacy_ref,false);
 begin
   perform public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000003','usr_b0200000-0000-4000-8000-000000000002',ref,1,'tip','forged','b0200000-0000-4000-8000-000000000099');
   raise exception 'spoofed actor accepted';
 exception when insufficient_privilege then null;
 end;
 begin
   perform * from safety.vq_intent_secret;
   raise exception 'secret readable';
 exception when insufficient_privilege then null;
 end;
 begin
   perform * from safety.vq_transfer_refusals;
   raise exception 'refusals readable';
 exception when insufficient_privilege then null;
 end;
 result:=public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','usr_b0200000-0000-4000-8000-000000000002',ref,1,'tip','new','b0200000-0000-4000-8000-000000000099');
 assert result->>'code'='insufficient_balance';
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
 result:=public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','usr_b0200000-0000-4000-8000-000000000002',current_setting('r02.ref'),1,'tip','new','b0200000-0000-4000-8000-000000000099');
 assert result->>'code'='insufficient_balance','opaque refused key became payable';
 result:=public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','usr_b0200000-0000-4000-8000-000000000002',current_setting('r02.ref'),2,'tip','new','b0200000-0000-4000-8000-000000000099');
 assert result->>'code'='intent_conflict','refused immutable payload changed';
end $$;
reset role;
do $$ begin
 assert (select available_balance from public.vq_accounts where user_id='b0200000-0000-4000-8000-000000000001')=50;
 assert (select count(*) from public.vq_transactions where from_user_id='b0200000-0000-4000-8000-000000000001')=1;
end $$;
-- Stolen opaque reference cannot be used by another authenticated actor.
set role authenticated;
set request.jwt.claim.sub='b0200000-0000-4000-8000-000000000002';
do $$ declare other_ref text; result jsonb;
begin
 other_ref:=public.rpc_vq_recipient('b0200000-0000-4000-8000-000000000002','r02_legacy');
 assert other_ref ~ '^[0-9a-f]{64}$' and other_ref<>current_setting('r02.legacy_ref');
 result:=public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000002','r02_legacy',current_setting('r02.legacy_ref'),1,'tip','foreign ref','b0200000-0000-4000-8000-000000000096');
 assert result->>'code'='invalid_transfer','foreign opaque ref was accepted';
end $$;
reset role;
-- A profile link reassigned after review cannot retarget the confirmed reference.
update public.s00_test_identity_links set auth_user_id='b0200000-0000-4000-8000-000000000002' where legacy_profile_id='r02_legacy';
set role authenticated;
set request.jwt.claim.sub='b0200000-0000-4000-8000-000000000001';
do $$ begin
 assert (public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','r02_legacy',current_setting('r02.legacy_ref'),1,'tip','mapping changed','b0200000-0000-4000-8000-000000000095')->>'code')='invalid_transfer';
end $$;
reset role;
update public.s00_test_identity_links set auth_user_id='b0200000-0000-4000-8000-000000000003' where legacy_profile_id='r02_legacy';
set role authenticated;
set request.jwt.claim.sub='b0200000-0000-4000-8000-000000000001';
do $$ begin
 assert (public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','r02_legacy',current_setting('r02.legacy_ref'),1,'tip','mapping changed','b0200000-0000-4000-8000-000000000095')->>'code')='invalid_transfer','restored mapping reactivated a refused intent';
end $$;
reset role;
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
 assert result->>'code'='retired_intent','erasure did not produce a safe terminal result';
 result:=public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','usr_b0200000-0000-4000-8000-000000000002',current_setting('r02.ref'),50,'tip','erased','b0200000-0000-4000-8000-000000000098');
 assert not (result->>'success')::bool,'erased recipient received a new transfer';
end $$;
reset role;
do $$ begin
 assert (select available_balance from public.vq_accounts where user_id='b0200000-0000-4000-8000-000000000001')=50;
 assert (select count(*) from public.vq_transactions where from_user_id='b0200000-0000-4000-8000-000000000001')=1;
 assert exists(select 1 from public.vq_transactions where from_user_id='b0200000-0000-4000-8000-000000000001' and to_user_id is null and description is null and idempotency_key like 'erased-intent:%');
end $$;
-- A separate explicitly confirmed intent may succeed. No raw legacy UUID in its receipt.
set role authenticated;
set request.jwt.claim.sub='b0200000-0000-4000-8000-000000000001';
do $$ declare result jsonb; again jsonb;
begin
 result:=public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','r02_legacy',current_setting('r02.legacy_ref'),20,'tip','legacy tip','b0200000-0000-4000-8000-000000000097');
 assert (result->>'success')::bool and result->'receipt'->>'recipient_ref'=current_setting('r02.legacy_ref') and not (result->'receipt' ? 'recipient_id');
 again:=public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','r02_legacy',current_setting('r02.legacy_ref'),20,'tip','legacy tip','b0200000-0000-4000-8000-000000000097');
 assert result=again,'opaque replay receipt changed';
end $$;
reset role;
set request.jwt.claim.sub='';
select public.vq_erase_account('b0200000-0000-4000-8000-000000000003');
set role authenticated;
set request.jwt.claim.sub='b0200000-0000-4000-8000-000000000001';
do $$ begin
 assert (public.rpc_send_vq_intent('b0200000-0000-4000-8000-000000000001','r02_legacy',current_setting('r02.legacy_ref'),20,'tip','legacy tip','b0200000-0000-4000-8000-000000000097')->>'code')='retired_intent';
end $$;
reset role;
do $$ begin
 assert (select available_balance from public.vq_accounts where user_id='b0200000-0000-4000-8000-000000000001')=30;
 assert (select count(*) from public.vq_transactions where from_user_id='b0200000-0000-4000-8000-000000000001')=2;
end $$;
rollback;
select 'R02 replay receipt assertions passed';
