-- Freshness and "this is wrong". Throwaway database only.
\set QUIET on
\set ON_ERROR_STOP on
begin;
create function pg_temp.u(n text) returns text language sql as $$ select repeat(n,8)||'-'||repeat(n,4)||'-'||repeat(n,4)||'-'||repeat(n,4)||'-'||repeat(n,12) $$;
create function pg_temp.login(n text) returns void language sql as $$ select set_config('request.jwt.claim.sub', pg_temp.u(n), true) $$;
insert into auth.users(id, raw_user_meta_data) select pg_temp.u(n)::uuid, jsonb_build_object('handle','fresh'||n,'display_name','Person '||n) from unnest(array['e','f']) n;
insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason) values (pg_temp.u('f')::uuid,'usr_'||pg_temp.u('f'),'platform_admin','test');
insert into public.places(id,name,lat,lng) values (pg_temp.u('a')::uuid,'Old Cafe',36.8,10.1);
insert into public.place_checkins(place_id,user_id,distance_meters,created_at) values (pg_temp.u('a'),pg_temp.u('e')::uuid,5,now()-interval '3 days');

set local role anon;
do $$ begin
  assert (select confirmed_at < now()-interval '2 days' from public.vq_place_freshness(array[pg_temp.u('a')])), 'last visit date';
  assert (select confirmed_at from public.vq_place_freshness(array['nobody-came'])) is null, 'unconfirmed';
  begin perform public.rpc_report('place', pg_temp.u('a'), 'closed'); raise exception 'guest report accepted';
  exception when insufficient_privilege then null; end;
end $$;
set local role authenticated;
select pg_temp.login('e');
select public.rpc_report('place', pg_temp.u('a'), 'closed');
select public.rpc_report('place', pg_temp.u('a'), 'closed');
select pg_temp.login('f');
do $$ begin
  assert (select report_count = 1 and author_handle is null and not author_can_be_suspended
          from public.rpc_moderation_queue() where subject_type = 'place'), 'one report, nobody to suspend';
end $$;
select public.rpc_moderate('place', pg_temp.u('a'), true);
do $$ begin assert not exists(select 1 from public.places where name = 'Old Cafe'), 'hidden place still shown';
  assert not exists(select 1 from public.vq_places_page(36.8,10.1) p where p->>'name' = 'Old Cafe'), 'hidden place still listed';
end $$;
reset role;
do $$ begin assert (select hidden_at is not null from public.places where name = 'Old Cafe'), 'record deleted'; end $$;
rollback;
select 'PLACE FRESHNESS PASSED';
