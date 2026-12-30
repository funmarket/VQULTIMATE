-- Vibe Validate is the source of positive and negative freshness. Isolated DB only.
\set ON_ERROR_STOP on
begin;
create function pg_temp.u(n text) returns text language sql as $$ select '8ab0f100-1100-4000-8000-'||repeat(n,12) $$;
insert into auth.users(id, raw_user_meta_data)
select pg_temp.u(n)::uuid, jsonb_build_object('handle','freshproof'||n,'display_name','Freshness '||n) from unnest(array['a','b','c']) n;
insert into public.places(id,name,lat,lng) values
(pg_temp.u('d')::uuid,'Validated Cafe',36.8,10.1),
(pg_temp.u('e')::uuid,'Reported Cafe',36.8,10.1),
(pg_temp.u('f')::uuid,'Unvisited Cafe',36.8,10.1);
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.u('a'),true);
select public.rpc_confirm_adult('1990-01-01');
do $$ begin
  assert (public.rpc_submit_checkin_and_validation(pg_temp.u('d'),36.8,10.1,'yes')->>'success')::boolean;
  assert not (public.rpc_submit_checkin_and_validation(pg_temp.u('d'),36.8,10.1,'yes')->>'success')::boolean;
  assert not (public.rpc_submit_checkin_and_validation(pg_temp.u('f'),37.8,10.1,'yes')->>'success')::boolean;
end $$;
select set_config('request.jwt.claim.sub',pg_temp.u('b'),true);
select public.rpc_confirm_adult('1990-01-01');
do $$ begin
  assert (public.rpc_submit_checkin_and_validation(pg_temp.u('e'),36.8,10.1,'no')->>'success')::boolean;
  assert (public.rpc_submit_checkin_and_validation(pg_temp.u('d'),36.8,10.1,'no')->>'success')::boolean;
end $$;
reset role;
update public.place_validations set created_at=now()-interval '3 days' where place_id=pg_temp.u('d') and verdict='yes';
set local role anon;
do $$ begin
  assert (select confirmed_at is null from public.vq_place_freshness(array[pg_temp.u('e')])), 'No is not a positive confirmation';
  assert (select confirmed_at < now()-interval '2 days' from public.vq_place_freshness(array[pg_temp.u('d')])), 'latest No/checkin must not advance yes';
  assert (select confirmed_at is null and reported_at is null from public.vq_place_freshness(array[pg_temp.u('f')])), 'failed validation cannot advance freshness';
  assert (select reported_at is not null from public.vq_place_freshness(array[pg_temp.u('e')])), 'No must have a separate report date';
  assert not exists(select 1 from public.vq_place_freshness(array['unknown'])), 'unknown IDs do not create a public row';
end $$;
reset role;
update public.places set hidden_at=now() where id=pg_temp.u('d')::uuid;
set local role anon;
do $$ begin
  assert not exists(select 1 from public.vq_place_freshness(array[pg_temp.u('d')])), 'hidden listing freshness leaked';
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.u('c'),true);
select public.rpc_confirm_adult('1990-01-01');
do $$ begin
  assert not exists(select 1 from public.vq_recent_checkins() where place_id=pg_temp.u('d')), 'hidden listing leaked via recent check-ins';
  begin
    assert not (public.rpc_submit_checkin_and_validation(pg_temp.u('d'),36.8,10.1,'yes')->>'success')::boolean, 'hidden validation accepted';
  exception when invalid_parameter_value then null; end;
  begin
    insert into public.places(name,lat,lng,hidden_at) values ('Client hidden',36.8,10.1,now());
    raise exception 'client hidden insert accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  assert (select count(*)=2 from public.place_checkins where place_id=pg_temp.u('d')), 'hidden validation wrote a check-in';
  assert (select count(*)=2 from public.place_validations where place_id=pg_temp.u('d')), 'hidden validation wrote a verdict';
end $$;
rollback;

select 'PLACE FRESHNESS VALIDATIONS PASSED';
