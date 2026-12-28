-- Ratings come from people only. Throwaway database only.
\set QUIET on
\set ON_ERROR_STOP on
begin;
create function pg_temp.u(n text) returns text language sql as $$ select repeat(n,8)||'-'||repeat(n,4)||'-4'||repeat(n,3)||'-8'||repeat(n,3)||'-'||repeat(n,12) $$;
create function pg_temp.login(n text) returns void language sql as $$ select set_config('request.jwt.claim.sub', pg_temp.u(n), true) $$;
create function pg_temp.shown() returns text language sql as $$ select coalesce(rating::text,'none')||'/'||reviews_count from public.places where id = pg_temp.u('a')::uuid $$;
insert into auth.users(id, raw_user_meta_data) select pg_temp.u(n)::uuid, jsonb_build_object('handle','rate'||n,'display_name','Person '||n) from unnest(array['b','c']) n;
insert into public.account_safety(auth_user_id, adult_confirmed_at) select pg_temp.u(n)::uuid, now() from unnest(array['b','c']) n
  on conflict (auth_user_id) do update set adult_confirmed_at = now();

set local role authenticated;
select pg_temp.login('b');
insert into public.places(id,name,lat,lng,rating,reviews_count) values (pg_temp.u('a')::uuid,'Rated Cafe',36.8,10.1,5,999);
do $$ begin
  assert pg_temp.shown() = 'none/0', 'publisher set a rating: '||pg_temp.shown();
  assert public.vq_my_place_rating(pg_temp.u('a')::uuid) is null, 'rated before rating';
  perform public.vq_rate_place(pg_temp.u('a')::uuid, 5);
  assert pg_temp.shown() = '5.0/1', 'first rating: '||pg_temp.shown();
  assert public.vq_rate_place(pg_temp.u('a')::uuid, 4) = '{"rating":4.0,"reviews_count":1}', 'changing a rating counts once';
  begin perform public.vq_rate_place(pg_temp.u('a')::uuid, 6); raise exception 'six stars accepted';
  exception when invalid_parameter_value then null; end;
  begin perform public.vq_rate_place(gen_random_uuid(), 5); raise exception 'unknown place accepted';
  exception when invalid_parameter_value then null; end;
  begin insert into public.place_reviews(id,place_id,rating,comment,author_id) values ('x',pg_temp.u('a'),5,'',pg_temp.u('b')); raise exception 'second rating under another id accepted';
  exception when insufficient_privilege then null; end;
  begin update public.place_reviews set rating = 5; raise exception 'direct change accepted';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.login('c');
do $$ begin
  perform public.vq_rate_place(pg_temp.u('a')::uuid, 1);
  assert pg_temp.shown() = '2.5/2', 'average of two: '||pg_temp.shown();
  assert public.vq_my_place_rating(pg_temp.u('a')::uuid) = 1, 'my rating';
  assert (select (p->>'rating')::numeric = 2.5 from public.vq_places_page(36.8,10.1) p where p->>'name' = 'Rated Cafe'), 'list shows another number';
  delete from public.place_reviews where place_id = pg_temp.u('a');
  assert pg_temp.shown() = '4.0/1', 'removed only my own: '||pg_temp.shown();
end $$;
set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  begin perform public.vq_rate_place(pg_temp.u('a')::uuid, 5); raise exception 'guest rating accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
\echo real_place_ratings: ok
