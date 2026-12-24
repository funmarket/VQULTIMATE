-- Pulls, place stats and room counts. Throwaway database only; uses people from access_rules.sql.
\set QUIET on
begin;
insert into public.connection_pulls(id,sender_id,recipient_id) values
  ('t5a','usr_33333333-3333-3333-3333-333333333333','usr_22222222-2222-2222-2222-222222222222'),
  ('t5b','usr_11111111-1111-1111-1111-111111111111','usr_22222222-2222-2222-2222-222222222222');
insert into public.place_checkins(place_id,user_id,distance_meters) select 't5','11111111-1111-1111-1111-111111111111',1 from generate_series(1,3);
insert into public.drift_room_presence(room_id,user_id,alias_handle) values ('chill','t5','x');
create function pg_temp.login(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub', repeat(u,8)||'-'||repeat(u,4)||'-'||repeat(u,4)||'-'||repeat(u,4)||'-'||repeat(u,12), true) $$;
set local role authenticated;
select pg_temp.login('3');
do $$ begin perform public.rpc_respond_connection_pull('t5a', true); raise exception 'sender accepted their own pull';
exception when no_data_found then null; end $$;
select pg_temp.login('2');
select public.rpc_respond_connection_pull('t5a', true), public.rpc_respond_connection_pull('t5a', true), public.rpc_respond_connection_pull('t5b', false);
do $$ begin
  assert (select status from public.connection_pulls where id='t5a') = 'accepted', 'accept not saved';
  assert (select status from public.connection_pulls where id='t5b') = 'passed', 'pass not saved';
  assert exists(select 1 from public.confirmed_vibes where origin_pull_id='t5a'), 'no confirmed vibe';
  assert not exists(select 1 from public.confirmed_vibes where origin_pull_id='t5b'), 'pass made a vibe';
end $$;
set local role anon;
do $$ begin
  assert (select checkins from public.vq_place_stats(array['t5'])) = 3, 'check-ins';
  assert (select souls from public.vq_drift_room_counts() where room_id='chill') >= 1, 'souls';
end $$;
do $$ begin perform public.rpc_respond_connection_pull('t5a', true); raise exception 'anon could answer';
exception when insufficient_privilege then null; end $$;
rollback;
\echo LOAD AND PULLS PASSED
