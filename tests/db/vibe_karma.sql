-- Vibe Karma. Throwaway database only. a = sender, b = shared the place, c and d = visitors.
\set QUIET on
\set ON_ERROR_STOP on
begin;
create function pg_temp.u(n text) returns uuid language sql as $$ select (repeat(n,8)||'-'||repeat(n,4)||'-4'||repeat(n,3)||'-8'||repeat(n,3)||'-'||repeat(n,12))::uuid $$;
create function pg_temp.login(n text) returns void language sql as $$ select set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
create function pg_temp.vq(n text) returns int language sql security definer as $$ select available_balance::int from public.vq_accounts where user_id = pg_temp.u(n) $$;
create function pg_temp.total() returns numeric language sql security definer as $$
  select (select coalesce(sum(available_balance),0) from public.vq_accounts) + (select coalesce(sum(remaining_vq_pool),0) from public.place_promotions) $$;
insert into auth.users(id, raw_user_meta_data) select pg_temp.u(n), jsonb_build_object('handle','karma'||n,'display_name','Karma '||n) from unnest(array['a','b','c','d']) n;
insert into public.places(id,name,lat,lng,created_by) values (pg_temp.u('1'),'Shared Cafe',36.8,10.1,'usr_'||pg_temp.u('b')),
  (pg_temp.u('2'),'My Own Spot',36.8,10.1,'usr_'||pg_temp.u('a'));
set local role authenticated;
select pg_temp.login(n), public.rpc_confirm_adult('1990-01-01') from unnest(array['a','b','c','d']) n;

select pg_temp.login('a');
create temp table before on commit drop as select pg_temp.vq('a') a, pg_temp.vq('b') b, pg_temp.total() t;
do $$ declare r jsonb; begin
  assert (public.rpc_my_karma()->>'score')::int = 0, 'welcome VQ counted';
  assert public.rpc_send_karma(pg_temp.u('1')::text, 105, 'k0')->>'error' = 'amount', 'not a multiple of 10';
  assert public.rpc_send_karma(pg_temp.u('1')::text, 100000, 'k0')->>'error' = 'balance', 'overspent';
  r := public.rpc_send_karma(pg_temp.u('1')::text, 100, 'k1');
  assert r->>'to_visitors' = '70' and r->>'to_sharer' = '20' and r->>'fee' = '10', 'split '||r::text;
  assert public.rpc_send_karma(pg_temp.u('1')::text, 100, 'k1')->>'repeated' = 'true';
  assert pg_temp.vq('a') = (select a - 100 from before), 'charged twice';
  assert pg_temp.vq('b') = (select b + 20 from before), 'sharer';
  assert pg_temp.total() = (select t - 10 from before), 'only the fee may leave';
  assert (public.rpc_my_karma()->>'score')::int = 20, 'score';
  assert not exists(select 1 from public.place_promotions where place_id = pg_temp.u('1')::text), 'gift readable';
  assert (select waiting from public.vq_place_karma(array[pg_temp.u('1')::text])) = 70;
  assert (select pool is null from public.vq_place_stats(array[pg_temp.u('1')::text])), 'shown as a promotion';
  -- Own gift cannot be claimed.
  r := public.rpc_submit_checkin_and_validation(pg_temp.u('1')::text, 36.8, 10.1, 'yes');
  assert r->>'karma_earned' = '0', 'claimed own gift';
end $$;

select pg_temp.login('c');
do $$ declare r jsonb; t numeric := pg_temp.total(); begin
  r := public.rpc_submit_checkin_and_validation(pg_temp.u('1')::text, 36.8, 10.1, 'yes');
  assert r->>'karma_earned' = '10' and r->>'vq_earned' = '10', r::text;
  assert pg_temp.total() = t, 'an arrival changed the total';
end $$;
reset role;
delete from public.place_checkins where user_id = pg_temp.u('c');
set local role authenticated;
select pg_temp.login('c');
do $$ begin assert public.rpc_submit_checkin_and_validation(pg_temp.u('1')::text, 36.8, 10.1, 'yes')->>'karma_earned' = '0', 'same gift twice'; end $$;

select pg_temp.login('a');
do $$ begin
  assert (public.rpc_my_karma()->>'score')::int = 30, 'arrival not scored';
  assert public.rpc_send_karma(pg_temp.u('2')::text, 100, 'k2')->>'to_visitors' = '90', 'own place';
end $$;
reset role;
update public.place_promotions set expires_at = now() - interval '1 minute' where kind = 'karma';
set local role authenticated;
select pg_temp.login('a');
do $$ declare had int := pg_temp.vq('a'); t numeric := pg_temp.total(); r jsonb; begin
  r := public.rpc_my_karma();
  assert pg_temp.vq('a') = had + 150 and pg_temp.total() = t, 'return';
  assert (r->>'score')::int = 30 and (r->>'waiting')::int = 0, r::text;
  perform public.rpc_my_karma();
  assert pg_temp.vq('a') = had + 150, 'returned twice';
end $$;

-- Someone with no Karma can do everything else.
select pg_temp.login('d');
insert into public.vibe_posts(id,user_id,username,caption) values ('karma-d','usr_'||pg_temp.u('d'),'x','no karma needed');
do $$ begin assert public.rpc_submit_checkin_and_validation(pg_temp.u('1')::text, 36.8, 10.1, 'yes')->>'success' = 'true'; end $$;
set local role anon;
do $$ begin
  begin perform public.rpc_send_karma(pg_temp.u('1')::text, 10, 'guest'); raise exception 'guest sent';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
select 'VIBE KARMA PASSED';
