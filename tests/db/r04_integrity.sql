\set ON_ERROR_STOP on
begin;
create function pg_temp.u(n text) returns text language sql as $$ select 'aaaa0410-0000-4000-8000-'||repeat(n,12) $$;
insert into auth.users(id,raw_user_meta_data) select pg_temp.u(n)::uuid,jsonb_build_object('handle','r04fixture'||n) from unnest(array['a','b','c']) n;
insert into public.account_safety(auth_user_id,adult_confirmed_at) select pg_temp.u(n)::uuid,now() from unnest(array['a','b','c']) n on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.places(id,name,lat,lng) values(pg_temp.u('d')::uuid,'R04 visible',36.8,10.1),(pg_temp.u('e')::uuid,'R04 hidden',36.8,10.1),(pg_temp.u('f')::uuid,'R04 clamp',36.8,10.1);
insert into public.place_validations(place_id,user_id,verdict,confidence_delta,resulting_confidence,distance_meters,created_at)
 values(pg_temp.u('f'),pg_temp.u('c')::uuid,'yes',15,95,0,now()-interval '1 day');
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.u('a'),true);
do $$ begin
 assert (public.rpc_fund_place_promotion(pg_temp.u('e'),100,10)->>'success')::boolean,'fund fixture';
end $$;
reset role;
update public.places set hidden_at=now() where id=pg_temp.u('e')::uuid;
set local role anon;
do $$ begin
 assert (select count(*)=1 from public.vq_place_stats(array[pg_temp.u('d'),pg_temp.u('e'),'unknown'])),'hidden or missing stats leaked';
 assert (select confirmations=0 and checkins=0 and confidence is null from public.vq_place_stats(array[pg_temp.u('d')])),'visible true zero';
 assert not exists(select 1 from public.place_promotions where place_id=pg_temp.u('e')),'hidden promotion leaked';
 assert public.rpc_get_venue_mayor_and_badges(pg_temp.u('e'),null) is null,'hidden mayor leaked';
end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub',pg_temp.u('b'),true);
do $$ declare r jsonb;begin
 assert not exists(select 1 from public.vq_place_stats(array[pg_temp.u('e')])), 'auth hidden stats leaked';
 assert not exists(select 1 from public.place_promotions where place_id=pg_temp.u('e')),'auth hidden promotion leaked';
 assert not (public.rpc_submit_checkin_and_validation(pg_temp.u('e'),36.8,10.1,'yes')->>'success')::boolean,'hidden validation succeeded';
 assert not (public.rpc_fund_place_promotion(pg_temp.u('e'),100,10)->>'success')::boolean,'hidden funded';
 r:=public.rpc_submit_checkin_and_validation(pg_temp.u('b')::uuid,pg_temp.u('f'),36.8,10.1,'yes');
 assert r->>'new_confidence'='100' and r->>'applied_confidence_delta'='5','clamp not actual delta';
 assert not (public.rpc_submit_checkin_and_validation(pg_temp.u('f'),36.8,10.1,'yes')->>'success')::boolean,'cooldown bypassed';
 begin perform public.rpc_submit_checkin_and_validation(pg_temp.u('a')::uuid,pg_temp.u('d'),36.8,10.1,'yes');
 raise exception 'wrong actor accepted';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub',pg_temp.u('a'),true);
do $$ declare r jsonb;begin
 r:=public.rpc_submit_checkin_and_validation(pg_temp.u('f'),36.8,10.1,'no');
 assert r->>'new_confidence'='75' and r->>'applied_confidence_delta'='-25','mixed verdict';
end $$;
reset role;
do $$ begin
 assert (select count(*)=2 from public.place_checkins where place_id=pg_temp.u('f')),'checkin duplicate';
 assert (select count(*)=3 from public.place_validations where place_id=pg_temp.u('f')),'observation history changed';
 assert (select count(*)=0 from public.place_checkins where place_id=pg_temp.u('e')),'hidden checkin wrote';
 assert (select remaining_vq_pool=100 from public.place_promotions where place_id=pg_temp.u('e')),'hidden promotion lost funds';
 assert (select count(*)=0 from public.place_validations where place_id=pg_temp.u('e')),'hidden verdict wrote';
 assert (select count(*)=1 from public.place_validations where place_id=pg_temp.u('f') and validation_order is null and resulting_confidence=95),'historical validation changed';
end $$;
rollback;
select 'R04 VISIBILITY, CLAMP AND AUTHORITY PASSED';
