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

-- History from access_rules stays readable. Anna and Bob already wrote, so that pair is open.
select pg_temp.login('1');
select pg_temp.allowed($$select * from public.direct_messages where id='dm1'$$);
select pg_temp.login('2');
select pg_temp.allowed($$select * from public.direct_messages where id='dm1'$$);

-- Stranger first DM creates a pending request. A second message is refused.
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-req','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','hello carl')$$);
do $$ begin
  assert (select status from public.dm_requests where requester_id like 'usr_1111%' and recipient_id like 'usr_3333%') = 'pending', 'no pending request';
  assert public.rpc_dm_pair_state('usr_33333333-3333-3333-3333-333333333333') = 'request_sent', 'sender state';
end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-req-2','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','again')$$);
select pg_temp.login('3');
do $$ begin assert public.rpc_dm_pair_state('usr_11111111-1111-1111-1111-111111111111') = 'request_received', 'recipient state'; end $$;
select pg_temp.allowed($$select * from public.direct_messages where id='dm-req'$$);
select pg_temp.login('2');
select pg_temp.denied($$select * from public.dm_requests$$);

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
  assert public.rpc_dm_pair_state('usr_11111111-1111-1111-1111-111111111111') = 'declined_received', 'recipient decline state';
end $$;
select pg_temp.login('1');
do $$ begin assert public.rpc_dm_pair_state('usr_33333333-3333-3333-3333-333333333333') = 'declined_sent', 'sender decline state'; end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-declined','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','please')$$);
select pg_temp.allowed($$select * from public.direct_messages where id='dm-req'$$);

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
  assert public.rpc_dm_pair_state('usr_44444444-4444-4444-4444-444444444444') = 'open', 'not open after reply';
end $$;
select pg_temp.login('4');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-dana-2','usr_44444444-4444-4444-4444-444444444444','usr_55555555-5555-5555-5555-555555555555','free')$$);

-- Accept RPC opens the pair. Use a new stranger pair via Carl requesting Bob? Bob already has history with Anna.
-- Carl requests... Carl was declined by? Use Dana accepting is done. Create request from Erin is accepted.
-- Mutual ECHO skips the request.
select pg_temp.login('2');
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333')$$);
select pg_temp.login('3');
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222')$$);
select pg_temp.login('2');
do $$ begin assert public.rpc_dm_pair_state('usr_33333333-3333-3333-3333-333333333333') = 'open', 'mutual echo not open'; end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-echo-1','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','echo')$$);
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-echo-2','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','echo again')$$);
do $$ begin assert not exists(select 1 from public.dm_requests where requester_id like 'usr_2222%' and recipient_id like 'usr_3333%'), 'mutual echo created a request'; end $$;

-- Accepted PULL / confirmed Vibe skips.
select pg_temp.login('4');
select pg_temp.allowed($$insert into public.connection_pulls(id,sender_id,recipient_id) values ('dm-pull','usr_44444444-4444-4444-4444-444444444444','usr_33333333-3333-3333-3333-333333333333')$$);
select pg_temp.login('3');
select public.rpc_respond_connection_pull('dm-pull', true);
do $$ begin
  assert exists(select 1 from public.confirmed_vibes where origin_pull_id='dm-pull'), 'pull vibe missing';
  assert public.rpc_dm_pair_state('usr_44444444-4444-4444-4444-444444444444') = 'open', 'confirmed vibe not open';
end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-vibe-1','usr_33333333-3333-3333-3333-333333333333','usr_44444444-4444-4444-4444-444444444444','vibe')$$);
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-vibe-2','usr_33333333-3333-3333-3333-333333333333','usr_44444444-4444-4444-4444-444444444444','vibe again')$$);

-- Blocked pair refused.
reset role;
insert into public.user_blocks(blocker_id,blocked_key,kind,label)
  values ('44444444-4444-4444-4444-444444444444','55555555-5555-5555-5555-555555555555','block','@erin');
set role authenticated;
select pg_temp.login('4');
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-block','usr_44444444-4444-4444-4444-444444444444','usr_55555555-5555-5555-5555-555555555555','no')$$);
reset role;
delete from public.user_blocks where blocker_id='44444444-4444-4444-4444-444444444444';

-- Linked legacy ids share the same request.
set role authenticated;
select pg_temp.login('5');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-legacy','usr_55555555-5555-5555-5555-555555555555','old_carl','legacy hi')$$);
do $$ begin assert public.rpc_dm_pair_state('old_carl') = 'request_sent', 'legacy recipient not pending'; end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-legacy-2','usr_55555555-5555-5555-5555-555555555555','usr_33333333-3333-3333-3333-333333333333','legacy again')$$);
select pg_temp.login('3');
select pg_temp.allowed($$select * from public.direct_messages where id='dm-legacy'$$);
do $$ declare rid text; begin
  select id into rid from public.dm_requests where requester_id like 'usr_5555%';
  perform public.rpc_respond_dm_request(rid, true);
end $$;
select pg_temp.login('5');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-legacy-3','usr_55555555-5555-5555-5555-555555555555','old_carl','accepted')$$);

reset role;
select 'DM REQUESTS PASSED';
