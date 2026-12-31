-- R05 B06: real authenticated clients against the released schema.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
 ('a0505000-0000-4000-8000-000000000001','{"handle":"r05alice","display_name":"R05 Alice"}'),
 ('a0505000-0000-4000-8000-000000000002','{"handle":"r05bob","display_name":"R05 Bob"}'),
 ('a0505000-0000-4000-8000-000000000003','{"handle":"r05carl","display_name":"R05 Carl"}');
insert into public.profiles(id,handle,display_name) values
 ('r05_legacy_b','r05legacyb','Legacy Bob'),
 ('a0505000-0000-4000-8000-000000000001','r05rawa','Raw Alice');
insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs)
 values ('a0505000-0000-4000-8000-000000000002','r05_legacy_b','r05legacyb','test','[]');
insert into public.account_safety(auth_user_id,adult_confirmed_at)
 select id,now() from auth.users where id::text like 'a0505000-%'
 on conflict (auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
set local role authenticated;
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000001';
insert into public.connection_pulls(id,sender_id,recipient_id,reason) values
 ('r05_first','usr_a0505000-0000-4000-8000-000000000001','r05_legacy_b','original reason');
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000002';
do $$ begin
 insert into public.connection_pulls(id,sender_id,recipient_id) values
 ('r05_reverse','usr_a0505000-0000-4000-8000-000000000002','a0505000-0000-4000-8000-000000000001');
 raise exception 'R05 BUG: reverse identity forms created another pending Pull';
exception when unique_violation then null;end $$;
select public.rpc_respond_connection_pull('r05_first',true);
select public.rpc_respond_connection_pull('r05_first',true);
do $$ begin
 assert (select count(*) from public.confirmed_vibes where origin_pull_id='r05_first')=1,'retry did not retain one Vibe';
 assert (select count(*) from public.confirmed_vibes where origin_pull_id='r05_first')=1,'recipient cannot read Vibe across identities';
end $$;
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000001';
do $$ begin
 assert (select count(*) from public.confirmed_vibes where origin_pull_id='r05_first')=1,'sender cannot read Vibe across identities';
 assert (select reason from public.connection_pulls where id='r05_first')='original reason','directed metadata lost';
end $$;

-- Recipient readback retains partner direction and excludes internal fingerprints.
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000002';
do $$ declare s jsonb; res jsonb; begin
 s:=public.rpc_matching_snapshot('usr_a0505000-0000-4000-8000-000000000002');
 assert jsonb_array_length(s->'vibes')=1;
 assert s->'vibes'->0->>'partner_id'='usr_a0505000-0000-4000-8000-000000000001';
 assert not ((s->'vibes'->0) ? 'pair_key');
 res:=public.rpc_respond_connection_pull('r05_first',true,'r05_legacy_b');
 assert res->>'vibeId'=s->'vibes'->0->>'id';
 begin perform public.rpc_respond_connection_pull('r05_first',false,'r05_legacy_b');
 raise exception 'stale decision changed accepted Pull';exception when raise_exception then
 if sqlerrm='stale decision changed accepted Pull' then raise;end if;end;
end $$;
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000001';
do $$ begin
 assert public.rpc_matching_pair('usr_a0505000-0000-4000-8000-000000000001','r05_legacy_b')='confirmed';
 assert (public.rpc_matching_snapshot('usr_a0505000-0000-4000-8000-000000000001')->'vibes'->0->>'partner_id')='r05_legacy_b';
 assert not (public.rpc_send_connection_pull('usr_a0505000-0000-4000-8000-000000000001','r05_legacy_b','duplicate')->>'success')::boolean;
 begin perform public.rpc_respond_connection_pull('r05_first',true,'usr_a0505000-0000-4000-8000-000000000001');raise exception 'sender decided';exception when no_data_found then null;end;
 begin perform public.rpc_send_connection_pull('usr_a0505000-0000-4000-8000-000000000001','a0505000-0000-4000-8000-000000000001','self');raise exception 'canonical self Pull';exception when insufficient_privilege then null;end;
 begin perform public.rpc_matching_snapshot('r05_legacy_b');raise exception 'another inbox readable';exception when insufficient_privilege then null;end;
end $$;
-- Confirmed Vibe uses D14 shortcut without creating a follow.
insert into public.direct_messages(id,sender_id,recipient_id,content) values
 ('r05_vibe_dm','usr_a0505000-0000-4000-8000-000000000001','r05_legacy_b','confirmed');
do $$ begin assert public.rpc_dm_pair_state('r05_legacy_b')->>'state'='open';end $$;
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000003';
do $$ declare r jsonb; rr jsonb; begin
 assert jsonb_array_length(public.rpc_matching_snapshot('usr_a0505000-0000-4000-8000-000000000003')->'vibes')=0;
 begin perform public.rpc_respond_connection_pull('r05_first',true,'usr_a0505000-0000-4000-8000-000000000003');raise exception 'outsider decided';exception when no_data_found then null;end;
 begin perform public.rpc_send_connection_pull('r05_legacy_b','usr_a0505000-0000-4000-8000-000000000001','spoof');raise exception 'forged actor';exception when insufficient_privilege then null;end;
 r:=public.rpc_send_connection_pull('usr_a0505000-0000-4000-8000-000000000003','r05_legacy_b','pass me');
 rr:=public.rpc_send_connection_pull('usr_a0505000-0000-4000-8000-000000000003','usr_a0505000-0000-4000-8000-000000000002','retry');
 assert r->'pull'->>'id'=rr->'pull'->>'id' and r->'pull'->>'reason'=rr->'pull'->>'reason';
 assert not ((r->'pull') ? 'pending_pair_key');
 perform set_config('r05.pass',r->'pull'->>'id',true);
end $$;
-- Pending Pull alone confers no DM shortcut.
insert into public.direct_messages(id,sender_id,recipient_id,content) values
 ('r05_pending_dm','usr_a0505000-0000-4000-8000-000000000003','r05_legacy_b','one message');
do $$ begin
 assert public.rpc_dm_pair_state('r05_legacy_b')->>'state'='request_sent';
 begin insert into public.direct_messages(id,sender_id,recipient_id,content) values ('r05_pending_dm2','usr_a0505000-0000-4000-8000-000000000003','r05_legacy_b','second');
 raise exception 'pending Pull skipped DM request';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000002';
do $$ declare r jsonb; begin
 assert not (public.rpc_send_connection_pull('r05_legacy_b','usr_a0505000-0000-4000-8000-000000000003','reverse')->>'success')::boolean;
 assert jsonb_array_length(public.rpc_matching_snapshot('usr_a0505000-0000-4000-8000-000000000002')->'pending')=1;
 r:=public.rpc_respond_connection_pull(current_setting('r05.pass'),false,'r05_legacy_b');
 assert r->'pull'->>'status'='passed' and r->>'vibeId' is null;
 assert (public.rpc_respond_connection_pull(current_setting('r05.pass'),false,'r05_legacy_b')->'pull'->>'status')='passed';
 assert public.rpc_matching_pair('r05_legacy_b','usr_a0505000-0000-4000-8000-000000000003')='passed';
 assert not (public.rpc_send_connection_pull('r05_legacy_b','usr_a0505000-0000-4000-8000-000000000003','after pass')->>'success')::boolean;
end $$;
-- Mutual ECHO remains distinct and can still skip the pending DM request.
insert into public.follows(follower_id,following_id) values ('r05_legacy_b','usr_a0505000-0000-4000-8000-000000000003');
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000003';
insert into public.follows(follower_id,following_id) values ('usr_a0505000-0000-4000-8000-000000000003','r05_legacy_b');
do $$ begin
 assert public.rpc_dm_pair_state('r05_legacy_b')->>'state'='open';
 assert public.rpc_matching_pair('usr_a0505000-0000-4000-8000-000000000003','r05_legacy_b')='passed';
end $$;
insert into public.direct_messages(id,sender_id,recipient_id,content) values
 ('r05_echo_dm','usr_a0505000-0000-4000-8000-000000000003','r05_legacy_b','echo shortcut');
delete from public.follows where follower_id='usr_a0505000-0000-4000-8000-000000000003' and following_id='r05_legacy_b';
do $$ begin assert public.rpc_dm_pair_state('r05_legacy_b')->>'state'='open','accepted history re-locked';end $$;
-- Suspend the actor before a fresh command, then block a real pending Pull.
reset role;
update public.account_safety set suspended_until=clock_timestamp()+interval '1 day' where auth_user_id='a0505000-0000-4000-8000-000000000003';
set local role authenticated;
do $$ begin
 begin perform public.rpc_send_connection_pull('usr_a0505000-0000-4000-8000-000000000003','usr_a0505000-0000-4000-8000-000000000001','suspended');raise exception 'suspended actor sent Pull';exception when insufficient_privilege then null;end;
end $$;
reset role;
update public.account_safety set suspended_until=null where auth_user_id='a0505000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('r05.blockpull',public.rpc_send_connection_pull('usr_a0505000-0000-4000-8000-000000000003','usr_a0505000-0000-4000-8000-000000000001','block me')->'pull'->>'id',true);
set local request.jwt.claim.sub='a0505000-0000-4000-8000-000000000001';
select public.rpc_set_block('usr_a0505000-0000-4000-8000-000000000003','block','R05');
do $$ begin
 assert (select status from public.connection_pulls where id=current_setting('r05.blockpull'))='cancelled';
 begin perform public.rpc_respond_connection_pull(current_setting('r05.blockpull'),true,'usr_a0505000-0000-4000-8000-000000000001');raise exception 'blocked accepted';exception when insufficient_privilege then null;end;
 begin perform public.rpc_send_connection_pull('usr_a0505000-0000-4000-8000-000000000001','usr_a0505000-0000-4000-8000-000000000003','blocked');raise exception 'blocked created';exception when insufficient_privilege then null;end;
end $$;
-- Existing mutual Drift reveal through a different profile ID must not create another Vibe.
reset role;
select set_config('request.jwt.claim.sub','',true);
insert into public.drift_rooms(id,name,description,color) values ('r05-local-room','R05 isolated room','Fixture only','teal');
insert into public.drift_private_threads(room_id,user_1_id,alias_1_handle,user_2_id,alias_2_handle,pair_low,pair_high)
 values('r05-local-room','a0505000-0000-4000-8000-000000000001','@r05a','usr_a0505000-0000-4000-8000-000000000002','@r05b',
 'a0505000-0000-4000-8000-000000000001','a0505000-0000-4000-8000-000000000002');
select set_config('r05.thread',(select id::text from public.drift_private_threads where pair_low='a0505000-0000-4000-8000-000000000001' and pair_high='a0505000-0000-4000-8000-000000000002'),true);
set local role authenticated;
set local request.jwt.claim.sub='a0505000-0000-4000-8000-000000000001';
do $$ begin assert not (public.rpc_request_drift_reveal(current_setting('r05.thread')::uuid)->>'mutual')::boolean;end $$;
set local request.jwt.claim.sub='a0505000-0000-4000-8000-000000000002';
do $$ begin
 assert (public.rpc_request_drift_reveal(current_setting('r05.thread')::uuid)->>'mutual')::boolean;
 assert jsonb_array_length(public.rpc_matching_snapshot('usr_a0505000-0000-4000-8000-000000000002')->'vibes')=1;
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
 assert (select count(*) from public.confirmed_vibes where pair_key=safety.d17_pair_key('r05_legacy_b','a0505000-0000-4000-8000-000000000001'))=1;
 assert (select count(*) from public.connection_pulls where id='r05_first' and status='accepted')=1;
 assert not exists(select 1 from public.follows where follower_id='usr_a0505000-0000-4000-8000-000000000001' and following_id='r05_legacy_b');
end $$;
set local role anon;
do $$ begin
 begin perform public.rpc_matching_snapshot('r05_legacy_b');raise exception 'anon snapshot';exception when insufficient_privilege then null;end;
 begin perform public.rpc_send_connection_pull('r05_legacy_b','a0505000-0000-4000-8000-000000000001','anon');raise exception 'anon send';exception when insufficient_privilege then null;end;
end $$;

rollback;
\echo R05 INTEGRITY PASSED
