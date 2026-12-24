\set ON_ERROR_STOP on
-- What a stranger without an account can and cannot read.
create function pg_temp.sees(q text) returns bigint language plpgsql as $$ declare n bigint; begin
  execute 'select count(*) from ('||q||') s' into n; return n; end $$;
create function pg_temp.refused(q text) returns boolean language plpgsql as $$ begin
  execute q; return false; exception when insufficient_privilege then return true; end $$;
insert into auth.users(id, raw_user_meta_data) values ('dddddddd-0000-4000-8000-000000000001','{"handle":"stroller","display_name":"Stroller"}');
update public.profiles set latitude = 36.8, longitude = 10.1 where handle = 'stroller';
insert into public.place_checkins(place_id,user_id,distance_meters) values ('visit-1','dddddddd-0000-4000-8000-000000000001',5);
insert into public.place_validations(place_id,user_id,verdict,confidence_delta,resulting_confidence,distance_meters) values ('visit-1','dddddddd-0000-4000-8000-000000000001','yes',5,85,5);
insert into public.place_meetups(place_id,place_title,host_user_id,host_name,title,description,starts_at,expires_at,attendee_ids)
  values ('visit-1','Cafe','dddddddd-0000-4000-8000-000000000001','stroller','Visit test','',now(),now()+interval '1 hour',array['dddddddd-0000-4000-8000-000000000001']::uuid[]);

set role anon; select set_config('request.jwt.claim.sub','',false);
do $$ declare n int; begin
  -- Still open to everyone
  assert pg_temp.sees('select id, handle, display_name, photo_url, bio, city from public.profiles where handle = ''stroller''') = 1, 'public profile hidden';
  assert (select attendee_count from public.place_meetups where title = 'Visit test') = 1, 'number going hidden';
  assert (select checkins from public.vq_place_stats(array['visit-1'])) = 1, 'place totals hidden';
  assert pg_temp.sees('select * from public.vibe_posts') >= 0 and pg_temp.sees('select * from public.vibe_trails') >= 0
     and pg_temp.sees('select * from public.guardian_profiles') >= 0 and pg_temp.sees('select * from public.places') >= 0;
  -- Not for strangers
  assert pg_temp.refused('select latitude from public.profiles'), 'position readable';
  assert pg_temp.refused('select last_active from public.profiles'), 'last activity readable';
  assert pg_temp.refused('select * from public.place_checkins'), 'check-ins readable';
  assert pg_temp.refused('select * from public.place_validations'), 'confirmations readable';
  assert pg_temp.refused('select attendee_ids from public.place_meetups'), 'attendees readable';
  assert pg_temp.refused('select going_ids from public.vibe_flash_events'), 'Flash guests readable';
end $$;

-- A signed-in person sees their own check-ins only, and nobody's position
reset role; set role authenticated; select set_config('request.jwt.claim.sub','dddddddd-0000-4000-8000-000000000001',false);
do $$ begin
  assert pg_temp.sees('select * from public.place_checkins') = 1, 'own check-in hidden';
  assert pg_temp.refused('select longitude from public.profiles'), 'position readable when signed in';
  assert pg_temp.sees('select attendee_ids from public.place_meetups where title = ''Visit test''') = 1;
end $$;
select set_config('request.jwt.claim.sub','dddddddd-0000-4000-8000-000000000002',false);
do $$ begin assert pg_temp.sees('select * from public.place_checkins') = 0, 'someone else''s check-in readable'; end $$;
reset role;
select 'VISITORS PASSED';
