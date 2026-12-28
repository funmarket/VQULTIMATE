-- Who sees whose check-ins. Throwaway database only.
\set QUIET on
\set ON_ERROR_STOP on
begin;
create function pg_temp.u(n text) returns text language sql as $$ select repeat(n,8)||'-'||repeat(n,4)||'-4'||repeat(n,3)||'-8'||repeat(n,3)||'-'||repeat(n,12) $$;
create function pg_temp.login(n text) returns void language sql as $$ select set_config('request.jwt.claim.sub', pg_temp.u(n), true) $$;
create function pg_temp.seen() returns bigint language sql as $$ select count(*) from public.vq_recent_checkins() where place_name = 'Seen Cafe' $$;
create function pg_temp.mayor(n text) returns jsonb language sql as $$ select public.rpc_get_venue_mayor_and_badges(pg_temp.u('a'), pg_temp.u(n)::uuid) $$;
grant execute on all functions in schema pg_temp to anon, authenticated;
insert into auth.users(id, raw_user_meta_data) select pg_temp.u(n)::uuid, jsonb_build_object('handle','seen'||n,'display_name','Person '||n) from unnest(array['b','c']) n;
insert into public.places(id,name,lat,lng) values (pg_temp.u('a')::uuid,'Seen Cafe',36.8,10.1);
insert into public.place_checkins(place_id,user_id,user_name,place_category,distance_meters) values (pg_temp.u('a'),pg_temp.u('b')::uuid,'Person b','Food',5);

set local role authenticated;
select pg_temp.login('c');
do $$ begin
  assert pg_temp.seen() = 1, 'another person''s check-in is not shown';
  assert (select user_name = 'Person b' and not mine from public.vq_recent_checkins() where place_name = 'Seen Cafe'), 'wrong name';
  assert pg_temp.mayor('b')->'mayor'->>'name' = 'Person b', 'mayor';
  assert (pg_temp.mayor('b')->>'user_checkins_count')::int = 0, 'read another person''s counts';
end $$;
select pg_temp.login('b');
select public.rpc_set_checkins_hidden(true);
do $$ begin
  assert public.rpc_my_checkins_hidden(), 'not saved';
  assert pg_temp.seen() = 1, 'own check-in disappeared';
  assert (pg_temp.mayor('c')->>'user_checkins_count')::int = 1, 'own counts';
end $$;
select pg_temp.login('c');
do $$ begin
  assert pg_temp.seen() = 0, 'hidden check-in shown';
  assert pg_temp.mayor('c')->'mayor'->>'name' = '', 'hidden mayor named';
end $$;
select pg_temp.login('b');
select public.rpc_set_checkins_hidden(false);
reset role;
insert into public.user_blocks(blocker_id, blocked_key, kind) values (pg_temp.u('b')::uuid, pg_temp.u('c'), 'block');
set local role authenticated;
select pg_temp.login('c');
do $$ begin assert pg_temp.seen() = 0, 'shown to a blocked person'; end $$;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  begin perform * from public.vq_recent_checkins(); raise exception 'visitor read check-ins';
  exception when insufficient_privilege then null; end;
  assert (pg_temp.mayor('b')->>'user_checkins_count')::int = 0, 'visitor read counts';
end $$;
reset role;
rollback;
\echo recent_checkins: ok
