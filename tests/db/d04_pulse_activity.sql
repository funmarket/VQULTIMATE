\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data)
select ('a0400000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,jsonb_build_object('handle','pulsefixture'||i)
from generate_series(1,7)i;
insert into public.profiles(id,handle,display_name)
select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle'
from auth.users where id::text like 'a0400000-%' on conflict(id) do nothing;
insert into public.account_safety(auth_user_id,adult_confirmed_at)
select id,now() from auth.users where id::text like 'a0400000-%' on conflict(auth_user_id) do nothing;
insert into public.city_pulses(id,city,region,country,image_url,latitude,longitude,active_pulses)
values('pulse-a','Pulse A','Fixture Region','Pulse Country','',34.74,10.76,474),
('pulse-b','Pulse B','Fixture Region','Pulse Country','',36.80,10.18,99),
('pulse-empty','Pulse Empty','Fixture Region','Pulse Country','',35,10,888);

do $$begin
 assert not has_function_privilege('anon','public.d04_pulse_set_city(uuid,text)','execute');
 assert not has_function_privilege('anon','public.d04_pulse_interact(uuid)','execute');
 assert not has_table_privilege('authenticated','private.d04_pulse_participation','select');
 assert not has_table_privilege('authenticated','private.d04_pulse_participation','insert');
 assert not has_table_privilege('anon','private.d04_pulse_participation','select');
 assert not has_table_privilege('authenticated','public.city_pulses','update');
end $$;
set local role anon;
do $$ declare s jsonb:=public.d04_pulse_summary();begin
 assert (select c->>'active_members' from jsonb_array_elements(s->'cities') c where c->>'id'='pulse-a')='0';
 assert s->>'total_count'='0';
 assert s->>'window_minutes'='30';
end $$;
reset role;
set local role authenticated;
set local request.jwt.claim.sub='a0400000-0000-4000-8000-000000000001';
do $$ declare a uuid:=auth.uid();s jsonb;begin
 assert public.d04_pulse_interact(a) is null; -- no implicit consent
 assert public.d04_pulse_my_city(a) is null;
 begin perform public.d04_pulse_set_city('a0400000-0000-4000-8000-000000000002','pulse-a');
 raise exception 'Different actor accepted';exception when insufficient_privilege then null;end;
 begin perform public.d04_pulse_set_city(a,'not-catalog-city');
 raise exception 'Invalid city accepted';exception when invalid_parameter_value then null;end;
 begin perform 1 from private.d04_pulse_participation;
 raise exception 'Raw presence exposed';exception when insufficient_privilege then null;end;
 assert public.d04_pulse_set_city(a,'pulse-a')='pulse-a';
 s:=public.d04_pulse_summary();
 assert (select c->>'active_members' from jsonb_array_elements(s->'cities') c where c->>'id'='pulse-a') is null;
 assert s->>'total_count' is null;
 assert public.d04_pulse_my_city(a)='pulse-a';
end $$;
do $$ declare a uuid;begin
 for a in select ('a0400000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid from generate_series(2,5)i loop
   perform set_config('request.jwt.claim.sub',a::text,true);
   assert public.d04_pulse_set_city(a,'pulse-a')='pulse-a';
 end loop;
 perform set_config('request.jwt.claim.sub','a0400000-0000-4000-8000-000000000006',true);
 assert public.d04_pulse_set_city(auth.uid(),'pulse-b')='pulse-b';
end $$;
do $$ declare s jsonb:=public.d04_pulse_summary();begin
 assert (select c->>'active_members' from jsonb_array_elements(s->'cities') c where c->>'id'='pulse-a')='5';
 assert (select c->>'active_members' from jsonb_array_elements(s->'cities') c where c->>'id'='pulse-b') is null;
 assert (select c->>'active_members' from jsonb_array_elements(s->'cities') c where c->>'id'='pulse-empty')='0';
 assert (select c->>'active_members' from jsonb_array_elements(s->'countries') c where c->>'country'='Pulse Country')='5';
 assert s->>'total_count'='5';
 assert s::text not like '%a0400000-%';
end $$;
reset role;
update private.d04_pulse_participation set last_interaction_at=clock_timestamp()-interval '31 minutes'
where actor='a0400000-0000-4000-8000-000000000001';
do $$ declare s jsonb:=public.d04_pulse_summary();begin
 assert (select c->>'active_members' from jsonb_array_elements(s->'cities') c where c->>'id'='pulse-a') is null;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='a0400000-0000-4000-8000-000000000001';
do $$ declare a uuid:=auth.uid();s jsonb;begin
 assert public.d04_pulse_interact(a)='pulse-a';
 s:=public.d04_pulse_summary();
 assert (select c->>'active_members' from jsonb_array_elements(s->'cities') c where c->>'id'='pulse-a')='5';
 assert public.d04_pulse_set_city(a,'pulse-b')='pulse-b';
end $$;
reset role;
do $$begin
 assert (select count(*) from private.d04_pulse_participation where actor='a0400000-0000-4000-8000-000000000001')=1;
end $$;
update public.account_safety set suspended_until=clock_timestamp()+interval '1 day' where auth_user_id='a0400000-0000-4000-8000-000000000006';
set local role authenticated;
set local request.jwt.claim.sub='a0400000-0000-4000-8000-000000000006';
do $$begin
 assert public.d04_pulse_set_city(auth.uid(),null) is null;
end $$;
reset role;
do $$begin
 assert not exists(select 1 from private.d04_pulse_participation where actor='a0400000-0000-4000-8000-000000000006');
end $$;
rollback;
\echo D04 PULSE AUTHORIZATION, CONSENT, AGGREGATION, EXPIRY AND REVOCATION PASSED
