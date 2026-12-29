-- Message requests. Throwaway database only.
-- Reuses Anna (1), Bob (2) and Carl (3) from access_rules.sql. Carl is linked to old_carl.
\set ON_ERROR_STOP on

create or replace function pg_temp.denied(q text) returns void language plpgsql as $$
declare n bigint;
begin
  begin
    execute q; get diagnostics n = row_count;
  exception when insufficient_privilege then return;
  end;
  if n <> 0 then raise exception 'ALLOWED (% rows): %', n, q; end if;
end $$;
create or replace function pg_temp.allowed(q text) returns void language plpgsql as $$
declare n bigint;
begin
  execute q; get diagnostics n = row_count;
  if n = 0 then raise exception 'NO ROW: %', q; end if;
end $$;
create or replace function pg_temp.login(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', repeat(u,8)||'-'||repeat(u,4)||'-'||repeat(u,4)||'-'||repeat(u,4)||'-'||repeat(u,12), false) $$;

-- Clients cannot resolve linked ids.
set role authenticated;
select pg_temp.login('1');
do $$ begin
  perform public.vq_ids_of('usr_11111111-1111-1111-1111-111111111111');
  raise exception 'authenticated executed vq_ids_of';
exception when insufficient_privilege then null;
end $$;
reset role;
set role anon;
do $$ begin
  perform public.vq_ids_of('usr_11111111-1111-1111-1111-111111111111');
  raise exception 'anon executed vq_ids_of';
exception when insufficient_privilege then null;
end $$;
reset role;

set role authenticated;
select pg_temp.login('1'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('2'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('3'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('a'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('b'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('e'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('f'); select public.rpc_confirm_adult('1990-01-01');

create or replace function pg_temp.pair_state(other text) returns text language sql as
  $$ select public.rpc_dm_pair_state(other)->>'state' $$;

-- History from access_rules stays readable. Anna and Bob already have a confirmed Vibe, so that pair stays open
-- and the legacy one-way thread is recorded as accepted.
select pg_temp.login('1');
select pg_temp.allowed($$select * from public.direct_messages where id='dm1'$$);
do $$ begin
  assert (select status from public.dm_requests where requester_id like 'usr_1111%' and recipient_id like 'usr_2222%') = 'accepted', 'legacy skip thread not accepted';
  assert pg_temp.pair_state('usr_22222222-2222-2222-2222-222222222222') = 'open', 'legacy skip thread not open';
end $$;
select pg_temp.login('2');
select pg_temp.allowed($$select * from public.direct_messages where id='dm1'$$);

-- A legacy self-message does not break the backfill, and a new self-message needs no request.
select pg_temp.login('a');
select pg_temp.allowed($$select * from public.direct_messages where id='legacy-self'$$);
do $$ begin
  assert not exists(select 1 from public.dm_requests where pair_lo = pair_hi), 'self-message created a request';
  assert pg_temp.pair_state('usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa') = 'open', 'self pair not open';
end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('self-new','usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','another note')$$);
do $$ begin assert not exists(select 1 from public.dm_requests where pair_lo = pair_hi), 'new self-message created a request'; end $$;

-- A legacy one-way thread becomes the original pending request. A reply accepts and does not reverse it.
select pg_temp.login('e');
select pg_temp.allowed($$select * from public.direct_messages where id='legacy-cd-1'$$);
do $$ begin
  assert pg_temp.pair_state('usr_ffffffff-ffff-ffff-ffff-ffffffffffff') = 'request_sent', 'legacy one-way sender not pending';
  assert (select status from public.dm_requests where requester_id like 'usr_eeee%' and recipient_id like 'usr_ffff%') = 'pending', 'legacy one-way not backfilled';
end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('legacy-cd-again','usr_eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee','usr_ffffffff-ffff-ffff-ffff-ffffffffffff','again')$$);
select pg_temp.login('f');
select pg_temp.allowed($$select * from public.direct_messages where id='legacy-cd-1'$$);
do $$ begin assert pg_temp.pair_state('usr_eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee') = 'request_received', 'legacy one-way recipient not pending'; end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('legacy-cd-reply','usr_ffffffff-ffff-ffff-ffff-ffffffffffff','usr_eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee','hi back')$$);
do $$ begin
  assert (select status from public.dm_requests where requester_id like 'usr_eeee%' and recipient_id like 'usr_ffff%') = 'accepted', 'legacy reply did not accept';
  assert not exists(select 1 from public.dm_requests where requester_id like 'usr_ffff%' and recipient_id like 'usr_eeee%'), 'legacy reply reversed the request';
  assert pg_temp.pair_state('usr_eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee') = 'open', 'legacy one-way not open after reply';
end $$;

-- A legacy two-way thread stays open.
select pg_temp.login('a');
do $$ begin
  assert (select status from public.dm_requests where requester_id like 'usr_aaaa%' or recipient_id like 'usr_aaaa%') = 'accepted', 'legacy two-way not accepted';
  assert pg_temp.pair_state('usr_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') = 'open', 'legacy two-way not open';
end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('legacy-ab-3','usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','usr_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','still open')$$);
select pg_temp.login('b');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('legacy-ab-4','usr_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','usr_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','still open too')$$);

-- Stranger first DM creates a pending request. A second message is refused.
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-req','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','hello carl')$$);
do $$ begin
  assert (select status from public.dm_requests where requester_id like 'usr_1111%' and recipient_id like 'usr_3333%') = 'pending', 'no pending request';
  assert pg_temp.pair_state('usr_33333333-3333-3333-3333-333333333333') = 'request_sent', 'sender state';
  assert (public.rpc_dm_pair_state('usr_33333333-3333-3333-3333-333333333333')->>'request_id') is not null, 'sender missing request id';
end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-req-2','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','again')$$);
select pg_temp.login('3');
do $$ begin
  assert pg_temp.pair_state('usr_11111111-1111-1111-1111-111111111111') = 'request_received', 'recipient state';
  assert (public.rpc_dm_pair_state('usr_11111111-1111-1111-1111-111111111111')->>'direction') = 'incoming', 'recipient direction';
  assert exists(select 1 from public.notifications where type='dm_request' and user_id like 'usr_3333%' and title='Message request'), 'request notification missing';
end $$;
select pg_temp.allowed($$select * from public.direct_messages where id='dm-req'$$);
select pg_temp.login('2');
select pg_temp.denied($$select * from public.dm_requests where requester_id like 'usr_1111%' and recipient_id like 'usr_3333%'$$);

-- Sender and a third party cannot answer. Recipient can decline.
select pg_temp.login('1');
do $$ declare rid text; begin
  select id into rid from public.dm_requests where recipient_id like 'usr_3333%';
  begin
    perform public.rpc_respond_dm_request(rid, false);
    raise exception 'sender answered';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.login('2');
do $$ declare rid text; begin
  reset role;
  select id into rid from public.dm_requests where recipient_id like 'usr_3333%';
  set role authenticated;
  perform pg_temp.login('2');
  begin
    perform public.rpc_respond_dm_request(rid, true);
    raise exception 'third party answered';
  exception when insufficient_privilege then null;
  end;
end $$;
select pg_temp.login('3');
do $$ declare rid text; begin
  select id into rid from public.dm_requests where recipient_id like 'usr_3333%';
  perform public.rpc_respond_dm_request(rid, false);
  assert pg_temp.pair_state('usr_11111111-1111-1111-1111-111111111111') = 'declined_received', 'recipient decline state';
end $$;
select pg_temp.login('1');
do $$ begin
  assert pg_temp.pair_state('usr_33333333-3333-3333-3333-333333333333') = 'declined_sent', 'sender decline state';
  assert exists(select 1 from public.notifications where type='dm_request' and user_id like 'usr_1111%' and title='Message request declined'), 'decline notification missing';
end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-declined','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','please')$$);
select pg_temp.allowed($$select * from public.direct_messages where id='dm-req'$$);

-- A recipient reply after a decline reopens the chat.
select pg_temp.login('3');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-reopen','usr_33333333-3333-3333-3333-333333333333','usr_11111111-1111-1111-1111-111111111111','ok')$$);
do $$ begin
  assert (select status from public.dm_requests where requester_id like 'usr_1111%' and recipient_id like 'usr_3333%') = 'accepted', 'reply after decline did not reopen';
  assert pg_temp.pair_state('usr_11111111-1111-1111-1111-111111111111') = 'open', 'not open after decline reply';
end $$;
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-reopen-2','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','thanks')$$);

-- A fresh pair: recipient reply counts as accept, then both send freely.
reset role;
insert into auth.users(id) values
  ('44444444-4444-4444-4444-444444444444'),
  ('55555555-5555-5555-5555-555555555555') on conflict do nothing;
insert into public.profiles(id,handle,display_name) values
  ('usr_44444444-4444-4444-4444-444444444444','dana','Dana'),
  ('usr_55555555-5555-5555-5555-555555555555','erin','Erin') on conflict (id) do nothing;
set role authenticated;
select pg_temp.login('4'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('5'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('4');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-dana','usr_44444444-4444-4444-4444-444444444444','usr_55555555-5555-5555-5555-555555555555','hi erin')$$);
select pg_temp.login('5');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-erin','usr_55555555-5555-5555-5555-555555555555','usr_44444444-4444-4444-4444-444444444444','hi dana')$$);
do $$ begin
  assert (select status from public.dm_requests where requester_id like 'usr_4444%') = 'accepted', 'reply did not accept';
  assert pg_temp.pair_state('usr_44444444-4444-4444-4444-444444444444') = 'open', 'not open after reply';
end $$;
select pg_temp.login('4');
do $$ begin
  assert exists(select 1 from public.notifications where type='dm_request' and user_id like 'usr_4444%' and title='Message request accepted'), 'accept notification missing';
end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-dana-2','usr_44444444-4444-4444-4444-444444444444','usr_55555555-5555-5555-5555-555555555555','free')$$);

-- Accept RPC opens the pair. Use a new stranger pair via Carl requesting Bob? Bob already has history with Anna.
-- Carl requests... Carl was declined by? Use Dana accepting is done. Create request from Erin is accepted.
-- Mutual ECHO skips the request.
select pg_temp.login('2');
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333')$$);
select pg_temp.login('3');
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222')$$);
select pg_temp.login('2');
do $$ begin assert pg_temp.pair_state('usr_33333333-3333-3333-3333-333333333333') = 'open', 'mutual echo not open'; end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-echo-1','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','echo')$$);
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-echo-2','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','echo again')$$);
do $$ begin
  assert (select status from public.dm_requests where requester_id like 'usr_2222%' and recipient_id like 'usr_3333%') = 'accepted', 'mutual echo did not record an accepted conversation';
end $$;
select pg_temp.allowed($$delete from public.follows where follower_id='usr_22222222-2222-2222-2222-222222222222' and following_id='usr_33333333-3333-3333-3333-333333333333'$$);
select pg_temp.login('3');
select pg_temp.allowed($$delete from public.follows where follower_id='usr_33333333-3333-3333-3333-333333333333' and following_id='usr_22222222-2222-2222-2222-222222222222'$$);
select pg_temp.login('2');
do $$ begin assert pg_temp.pair_state('usr_33333333-3333-3333-3333-333333333333') = 'open', 'un-echo locked the sender'; end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-echo-3','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','still open')$$);
select pg_temp.login('3');
do $$ begin assert pg_temp.pair_state('usr_22222222-2222-2222-2222-222222222222') = 'open', 'un-echo locked the recipient'; end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-echo-4','usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222','still open too')$$);

-- Mutual ECHO with no messages, then un-ECHO: the next first message is a request.
reset role;
insert into auth.users(id) values
  ('abababab-abab-abab-abab-abababababab'),
  ('acacacac-acac-acac-acac-acacacacacac') on conflict do nothing;
insert into public.profiles(id,handle,display_name) values
  ('usr_abababab-abab-abab-abab-abababababab','echog','Echo G'),
  ('usr_acacacac-acac-acac-acac-acacacacacac','echoh','Echo H') on conflict (id) do nothing;
set role authenticated;
select set_config('request.jwt.claim.sub', 'abababab-abab-abab-abab-abababababab', false);
select public.rpc_confirm_adult('1990-01-01');
select set_config('request.jwt.claim.sub', 'acacacac-acac-acac-acac-acacacacacac', false);
select public.rpc_confirm_adult('1990-01-01');
select set_config('request.jwt.claim.sub', 'abababab-abab-abab-abab-abababababab', false);
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_abababab-abab-abab-abab-abababababab','usr_acacacac-acac-acac-acac-acacacacacac')$$);
select set_config('request.jwt.claim.sub', 'acacacac-acac-acac-acac-acacacacacac', false);
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_acacacac-acac-acac-acac-acacacacacac','usr_abababab-abab-abab-abab-abababababab')$$);
select set_config('request.jwt.claim.sub', 'abababab-abab-abab-abab-abababababab', false);
select pg_temp.allowed($$delete from public.follows where follower_id='usr_abababab-abab-abab-abab-abababababab' and following_id='usr_acacacac-acac-acac-acac-acacacacacac'$$);
select set_config('request.jwt.claim.sub', 'acacacac-acac-acac-acac-acacacacacac', false);
select pg_temp.allowed($$delete from public.follows where follower_id='usr_acacacac-acac-acac-acac-acacacacacac' and following_id='usr_abababab-abab-abab-abab-abababababab'$$);
select set_config('request.jwt.claim.sub', 'abababab-abab-abab-abab-abababababab', false);
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-echo-none','usr_abababab-abab-abab-abab-abababababab','usr_acacacac-acac-acac-acac-acacacacacac','first after un-echo')$$);
do $$ begin
  assert (select status from public.dm_requests where requester_id like 'usr_abab%' and recipient_id like 'usr_acac%') = 'pending', 'un-echo without messages did not create a request';
  assert public.rpc_dm_pair_state('usr_acacacac-acac-acac-acac-acacacacacac')->>'state' = 'request_sent', 'un-echo without messages not pending';
end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-echo-none-2','usr_abababab-abab-abab-abab-abababababab','usr_acacacac-acac-acac-acac-acacacacacac','second')$$);

-- Accepted PULL / confirmed Vibe skips.
select pg_temp.login('4');
select pg_temp.allowed($$insert into public.connection_pulls(id,sender_id,recipient_id) values ('dm-pull','usr_44444444-4444-4444-4444-444444444444','usr_33333333-3333-3333-3333-333333333333')$$);
select pg_temp.login('3');
select public.rpc_respond_connection_pull('dm-pull', true);
do $$ begin
  assert exists(select 1 from public.confirmed_vibes where origin_pull_id='dm-pull'), 'pull vibe missing';
  assert pg_temp.pair_state('usr_44444444-4444-4444-4444-444444444444') = 'open', 'confirmed vibe not open';
end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-vibe-1','usr_33333333-3333-3333-3333-333333333333','usr_44444444-4444-4444-4444-444444444444','vibe')$$);
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-vibe-2','usr_33333333-3333-3333-3333-333333333333','usr_44444444-4444-4444-4444-444444444444','vibe again')$$);

-- Blocked pair refused.
reset role;
insert into public.user_blocks(blocker_id,blocked_key,kind,label)
  values ('44444444-4444-4444-4444-444444444444','55555555-5555-5555-5555-555555555555','block','@erin');
set role authenticated;
select pg_temp.login('4');
do $$ begin
  begin
    insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-block','usr_44444444-4444-4444-4444-444444444444','usr_55555555-5555-5555-5555-555555555555','no');
    raise exception 'blocked pair sent a dm';
  exception when insufficient_privilege then
    if sqlerrm not like '%cannot contact%' then raise; end if;
  end;
end $$;
reset role;
delete from public.user_blocks where blocker_id='44444444-4444-4444-4444-444444444444';

-- Linked legacy ids share the same request.
set role authenticated;
select pg_temp.login('5');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-legacy','usr_55555555-5555-5555-5555-555555555555','old_carl','legacy hi')$$);
do $$ begin
  assert pg_temp.pair_state('old_carl') = 'request_sent', 'legacy recipient not pending';
  assert (public.rpc_dm_pair_state('old_carl')->>'request_id') is not null, 'legacy pair missing request id';
end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-legacy-2','usr_55555555-5555-5555-5555-555555555555','usr_33333333-3333-3333-3333-333333333333','legacy again')$$);
select pg_temp.login('3');
select pg_temp.allowed($$select * from public.direct_messages where id='dm-legacy'$$);
do $$ begin
  assert pg_temp.pair_state('usr_55555555-5555-5555-5555-555555555555') = 'request_received', 'linked recipient state';
  assert (public.rpc_dm_pair_state('usr_55555555-5555-5555-5555-555555555555')->>'request_id') is not null, 'linked recipient missing request id';
  assert exists(select 1 from public.rpc_incoming_dm_requests() where requester_id like 'usr_5555%'), 'linked incoming list missed the request';
end $$;
do $$ declare rid text; begin
  select id into rid from public.dm_requests where requester_id like 'usr_5555%';
  perform public.rpc_respond_dm_request(rid, true);
end $$;
select pg_temp.login('5');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-legacy-3','usr_55555555-5555-5555-5555-555555555555','old_carl','accepted')$$);

-- Clients cannot write dm_requests.
select pg_temp.login('1');
select pg_temp.denied($$insert into public.dm_requests(requester_id,recipient_id,pair_lo,pair_hi,status) values ('usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222','a','b','accepted')$$);
select pg_temp.denied($$update public.dm_requests set status='accepted'$$);
select pg_temp.denied($$delete from public.dm_requests$$);

-- Suspension and the 18+ gate still refuse a DM.
reset role;
insert into auth.users(id) values ('99999999-9999-9999-9999-999999999999') on conflict do nothing;
insert into public.profiles(id,handle,display_name) values ('usr_99999999-9999-9999-9999-999999999999','minor','Minor') on conflict (id) do nothing;
insert into public.account_safety(auth_user_id, suspended_until) values ('44444444-4444-4444-4444-444444444444', now() + interval '1 day')
  on conflict (auth_user_id) do update set suspended_until = excluded.suspended_until;
set role authenticated;
select pg_temp.login('9');
do $$ begin
  begin
    insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-adult','usr_99999999-9999-9999-9999-999999999999','usr_22222222-2222-2222-2222-222222222222','hi');
    raise exception 'under 18 sent a dm';
  exception when insufficient_privilege then
    if sqlerrm not like '%18%' then raise; end if;
  end;
end $$;
select pg_temp.login('4');
do $$ begin
  begin
    insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-susp','usr_44444444-4444-4444-4444-444444444444','usr_55555555-5555-5555-5555-555555555555','hi');
    raise exception 'suspended user sent a dm';
  exception when insufficient_privilege then
    if sqlerrm not like '%suspended%' then raise; end if;
  end;
end $$;
reset role;
update public.account_safety set suspended_until = null where auth_user_id = '44444444-4444-4444-4444-444444444444';

reset role;
select 'DM REQUESTS PASSED';
