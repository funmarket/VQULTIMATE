-- H1: ordinary DMs require mutual ECHO. Throwaway database only.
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

-- Safety rules now require an 18+ confirmation before follows or DMs.
set role authenticated;
select pg_temp.login('1'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('2'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.login('3'); select public.rpc_confirm_adult('1990-01-01');

-- Existing mutual pair from access_rules can still write, and both can still read.
select pg_temp.login('1');
do $$ begin assert public.vq_is_mutual_echo('usr_22222222-2222-2222-2222-222222222222'), 'anna/bob should be mutual'; end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-mutual','usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222','still mutual')$$);
select pg_temp.login('2');
select pg_temp.allowed($$select * from public.direct_messages where id='dm1'$$);
select pg_temp.allowed($$select * from public.direct_messages where id='dm-mutual'$$);

-- Unfollow locks sending; history stays readable; nothing is deleted.
select pg_temp.login('1');
select pg_temp.allowed($$delete from public.follows where follower_id='usr_11111111-1111-1111-1111-111111111111' and following_id='usr_22222222-2222-2222-2222-222222222222'$$);
do $$ begin assert not public.vq_is_mutual_echo('usr_22222222-2222-2222-2222-222222222222'), 'unfollow stayed mutual'; end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-unlocked','usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222','nope')$$);
select pg_temp.allowed($$select * from public.direct_messages where id='dm1'$$);
select pg_temp.login('2');
select pg_temp.allowed($$select * from public.direct_messages where id='dm1'$$);
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-unlocked-b','usr_22222222-2222-2222-2222-222222222222','usr_11111111-1111-1111-1111-111111111111','nope')$$);
do $$ begin assert (select count(*) from public.direct_messages where id in ('dm1','dm-mutual')) = 2, 'unfollow deleted messages'; end $$;

-- Re-follow restores sending.
select pg_temp.login('1');
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222')$$);
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-relock','usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222','back')$$);

-- No follows, then one-way each direction, then mutual without a confirmed Vibe.
select pg_temp.login('1');
do $$ begin assert not public.vq_is_mutual_echo('usr_33333333-3333-3333-3333-333333333333'), 'anna/carl started mutual'; end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-none','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','no')$$);
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333')$$);
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-oneway-a','usr_11111111-1111-1111-1111-111111111111','usr_33333333-3333-3333-3333-333333333333','no')$$);
select pg_temp.login('3');
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-oneway-b','usr_33333333-3333-3333-3333-333333333333','usr_11111111-1111-1111-1111-111111111111','no')$$);
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_33333333-3333-3333-3333-333333333333','usr_11111111-1111-1111-1111-111111111111')$$);
do $$ begin
  assert public.vq_is_mutual_echo('usr_11111111-1111-1111-1111-111111111111'), 'carl/anna not mutual';
  assert not exists(select 1 from public.confirmed_vibes where
    (user_1_id='usr_11111111-1111-1111-1111-111111111111' and user_2_id='usr_33333333-3333-3333-3333-333333333333')
    or (user_1_id='usr_33333333-3333-3333-3333-333333333333' and user_2_id='usr_11111111-1111-1111-1111-111111111111')),
    'mutual ECHO test pair already had a confirmed vibe';
end $$;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-mutual-no-vibe','usr_33333333-3333-3333-3333-333333333333','usr_11111111-1111-1111-1111-111111111111','hello')$$);

-- Accepted PULL / confirmed Vibe without mutual ECHO cannot send. Accepting a PULL does not create follows.
select pg_temp.login('2');
select pg_temp.allowed($$insert into public.connection_pulls(id,sender_id,recipient_id) values ('h1-pull','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333')$$);
select pg_temp.login('3');
select public.rpc_respond_connection_pull('h1-pull', true);
do $$ begin
  assert exists(select 1 from public.confirmed_vibes where origin_pull_id='h1-pull'), 'pull did not create a vibe';
  assert not exists(select 1 from public.follows where
    (follower_id='usr_22222222-2222-2222-2222-222222222222' and following_id='usr_33333333-3333-3333-3333-333333333333')
    or (follower_id='usr_33333333-3333-3333-3333-333333333333' and following_id='usr_22222222-2222-2222-2222-222222222222')),
    'accepting a pull created follows';
  assert not public.vq_is_mutual_echo('usr_22222222-2222-2222-2222-222222222222'), 'pull pair became mutual echo';
end $$;
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-pull','usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222','vibe only')$$);
select pg_temp.login('2');
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-pull-b','usr_22222222-2222-2222-2222-222222222222','usr_33333333-3333-3333-3333-333333333333','vibe only')$$);

-- Linked legacy profile ids count as the same person for mutual ECHO.
-- Drop the usr_ form follows between Anna and Carl, then follow using Carl's linked legacy id.
select pg_temp.login('1');
select pg_temp.allowed($$delete from public.follows where follower_id='usr_11111111-1111-1111-1111-111111111111' and following_id='usr_33333333-3333-3333-3333-333333333333'$$);
select pg_temp.login('3');
select pg_temp.allowed($$delete from public.follows where follower_id='usr_33333333-3333-3333-3333-333333333333' and following_id='usr_11111111-1111-1111-1111-111111111111'$$);
select pg_temp.login('1');
select pg_temp.denied($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-legacy-none','usr_11111111-1111-1111-1111-111111111111','old_carl','no')$$);
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('usr_11111111-1111-1111-1111-111111111111','old_carl')$$);
select pg_temp.login('3');
select pg_temp.allowed($$insert into public.follows(follower_id,following_id) values ('old_carl','usr_11111111-1111-1111-1111-111111111111')$$);
select pg_temp.login('1');
do $$ begin
  assert public.vq_is_mutual_echo('old_carl'), 'legacy id not treated as Carl';
  assert public.vq_is_mutual_echo('usr_33333333-3333-3333-3333-333333333333'), 'usr form of linked Carl missed';
end $$;
reset role;
do $$ begin
  assert 'old_carl' = any(public.vq_ids_of('usr_33333333-3333-3333-3333-333333333333')), 'vq_ids_of missed legacy id';
  assert 'usr_33333333-3333-3333-3333-333333333333' = any(public.vq_ids_of('old_carl')), 'vq_ids_of missed usr form';
end $$;
set role authenticated;
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-legacy','usr_11111111-1111-1111-1111-111111111111','old_carl','legacy ok')$$);
select pg_temp.login('3');
select pg_temp.allowed($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-legacy-back','old_carl','usr_11111111-1111-1111-1111-111111111111','legacy back')$$);
select pg_temp.allowed($$select * from public.direct_messages where id='dm-legacy'$$);

-- Confirmed Vibe from the earlier Drift reveal still does not replace mutual ECHO.
select pg_temp.login('1');
do $$ begin
  assert exists(select 1 from public.confirmed_vibes where
    (user_1_id like '%1111%' and user_2_id like '%2222%')
    or (user_1_id like '%2222%' and user_2_id like '%1111%')), 'drift reveal vibe missing';
end $$;

reset role;
select 'MUTUAL ECHO DMS PASSED';
