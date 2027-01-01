\set ON_ERROR_STOP on
begin;
insert into public.places(id,name,lat,lng) values('a0606000-0000-4000-8000-000000000010','R06 Sfax venue',34.74,10.76);
insert into auth.users(id,raw_user_meta_data) values
('a0606000-0000-4000-8000-000000000001','{"handle":"r06host"}'),
('a0606000-0000-4000-8000-000000000002','{"handle":"r06guest"}');
insert into public.profiles(id,handle,display_name) select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle' from auth.users where id::text like 'a0606000-%' on conflict(id) do nothing;
insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id::text like 'a0606000-%' on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.place_meetups(id,place_id,place_title,host_user_id,host_name,title,description,starts_at,expires_at,max_capacity,attendee_ids)
values('a0606000-0000-4000-8000-000000000011','a0606000-0000-4000-8000-000000000010','R06 Sfax venue','a0606000-0000-4000-8000-000000000001','r06host','Expired meetup','',now()-interval '2 hours',now()-interval '1 minute',2,array['a0606000-0000-4000-8000-000000000001'::uuid]);
set local role authenticated;
set local request.jwt.claim.sub='a0606000-0000-4000-8000-000000000002';
do $$ begin
 assert not (public.rpc_set_meetup_rsvp('a0606000-0000-4000-8000-000000000011',auth.uid(),true)->>'success')::boolean,'R06 BUG: expired Meetup accepted new attendance';
end $$;
reset role;
set local request.jwt.claim.sub='';
insert into auth.users(id,raw_user_meta_data) values('a0606000-0000-4000-8000-000000000003','{"handle":"r06other"}');
insert into public.account_safety(auth_user_id,adult_confirmed_at) values('a0606000-0000-4000-8000-000000000003',now()) on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.places(id,name,lat,lng,hidden_at) values('a0606000-0000-4000-8000-000000000020','Hidden test venue',1,2,now());
set local role authenticated;
set local request.jwt.claim.sub='a0606000-0000-4000-8000-000000000001';
insert into public.place_meetups(id,place_id,place_title,host_user_id,host_name,title,description,starts_at,expires_at,max_capacity,attendee_ids,lat,lng)
values('a0606000-0000-4000-8000-000000000012','a0606000-0000-4000-8000-000000000010','Wrong','a0606000-0000-4000-8000-000000000001','r06host','Active Meetup','',now(),now()+interval '1 hour',2,array['a0606000-0000-4000-8000-000000000001'::uuid],36.8065,10.1815);
insert into public.vibe_flash_events(id,title,description,vibe_type,place_id,venue_name,lat,lng,creator_id,creator_name,starts_at,expires_at,max_capacity,going_ids)
values('a0606000-0000-4000-8000-000000000013','Active Flash','','Flash Meetup','a0606000-0000-4000-8000-000000000010','Wrong',36.8065,10.1815,'a0606000-0000-4000-8000-000000000001','r06host',now(),now()+interval '1 hour',2,array['a0606000-0000-4000-8000-000000000001'::uuid]);
do $$ begin
 assert (select lat=34.74 and lng=10.76 and place_title='R06 Sfax venue' from public.place_meetups where id='a0606000-0000-4000-8000-000000000012');
 assert (select lat=34.74 and lng=10.76 and venue_name='R06 Sfax venue' from public.vibe_flash_events where id='a0606000-0000-4000-8000-000000000013');
 begin
  insert into public.place_meetups(place_id,place_title,host_user_id,host_name,title,description,starts_at,expires_at,max_capacity,attendee_ids)
  values('a0606000-0000-4000-8000-000000000010','Wrong',auth.uid(),'host','duplicate seat','',now(),now()+interval '1 hour',5,array[auth.uid(),auth.uid()]);
  raise exception 'duplicate initial attendance';exception when invalid_parameter_value then null;end;
 begin
  insert into public.vibe_flash_events(title,description,vibe_type,place_id,venue_name,lat,lng,creator_id,creator_name,starts_at,expires_at,max_capacity,going_ids,interested_ids)
  values('duplicate RSVP','','Flash Meetup','a0606000-0000-4000-8000-000000000010','Wrong',36.8,10.1,auth.uid(),'host',now(),now()+interval '1 hour',5,array[auth.uid()],array[auth.uid()]);
  raise exception 'duplicate initial Flash RSVP';exception when invalid_parameter_value then null;end;
end $$;
set local request.jwt.claim.sub='a0606000-0000-4000-8000-000000000002';
do $$ declare res jsonb;begin
 -- The old D18 Interested and Going clicks have identical UUID-only wire payloads.
 res:=public.rpc_toggle_meetup_rsvp('a0606000-0000-4000-8000-000000000012');
 assert res->>'success'='false' and res->>'error' like 'Please refresh%','legacy RSVP must request refresh';
 assert (select cardinality(attendee_ids)=1 and not(auth.uid()=any(attendee_ids)) from public.place_meetups where id='a0606000-0000-4000-8000-000000000012'),'legacy toggle joined';
 res:=public.rpc_set_meetup_rsvp('a0606000-0000-4000-8000-000000000012',auth.uid(),true);
 assert res->>'is_attending'='true' and res->>'attendee_count'='2';
 assert public.rpc_set_meetup_rsvp('a0606000-0000-4000-8000-000000000012',auth.uid(),true)=res,'join replay';
 res:=public.rpc_toggle_meetup_rsvp('a0606000-0000-4000-8000-000000000012');
 assert res->>'success'='false' and res->>'error' like 'Please refresh%','legacy RSVP must request refresh even for attendees';
 assert (select cardinality(attendee_ids)=2 and auth.uid()=any(attendee_ids) from public.place_meetups where id='a0606000-0000-4000-8000-000000000012'),'legacy toggle left';
 res:=public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'interested');
 assert res->>'status'='interested' and res->>'going_count'='1' and res->>'interested_count'='1';
 assert public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'interested')=res;
 res:=public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'going');
 assert res->>'status'='going' and res->>'going_count'='2' and res->>'interested_count'='0';
 assert public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'going')=res;
 begin perform public.rpc_set_meetup_rsvp('a0606000-0000-4000-8000-000000000012','a0606000-0000-4000-8000-000000000003',false);
 raise exception 'mismatched actor';exception when insufficient_privilege then null;end;
 begin update public.place_meetups set attendee_ids='{}' where id='a0606000-0000-4000-8000-000000000012';
 raise exception 'direct write permitted';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='a0606000-0000-4000-8000-000000000003';
do $$ begin
 assert not (public.rpc_set_meetup_rsvp('a0606000-0000-4000-8000-000000000012',auth.uid(),true)->>'success')::boolean,'capacity';
 assert not (public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'going')->>'success')::boolean,'capacity';
 assert not (public.rpc_set_meetup_rsvp('a0606000-0000-4000-8000-000000000099',auth.uid(),true)->>'success')::boolean,'unknown row';
end $$;
-- D21 safety remains authoritative, including the legacy toggle path.
select public.rpc_set_block('usr_a0606000-0000-4000-8000-000000000001','block','R06 blocked fixture');
do $$ begin
 assert not (public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'interested')->>'success')::boolean;
 assert not (public.rpc_toggle_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013','interested')->>'success')::boolean;
end $$;
select public.rpc_set_block('usr_a0606000-0000-4000-8000-000000000001',null,'');
reset role;
set local request.jwt.claim.sub='';
update public.account_safety set suspended_until=now()+interval '1 hour' where auth_user_id='a0606000-0000-4000-8000-000000000003';
set local role authenticated;
set local request.jwt.claim.sub='a0606000-0000-4000-8000-000000000003';
do $$ begin
 assert not (public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'interested')->>'success')::boolean;
end $$;
reset role;
set local request.jwt.claim.sub='';
update public.vibe_flash_events set starts_at=now()-interval '2 hours',expires_at=now()-interval '1 second' where id='a0606000-0000-4000-8000-000000000013';
update public.place_meetups set starts_at=now()-interval '2 hours',expires_at=now()-interval '1 second' where id='a0606000-0000-4000-8000-000000000012';
set local role authenticated;
set local request.jwt.claim.sub='a0606000-0000-4000-8000-000000000002';
do $$ declare res jsonb;begin
 res:=public.rpc_set_meetup_rsvp('a0606000-0000-4000-8000-000000000012',auth.uid(),false);
 assert res->>'is_attending'='false' and res->>'attendee_count'='1';
 assert public.rpc_set_meetup_rsvp('a0606000-0000-4000-8000-000000000012',auth.uid(),false)=res;
 assert not (public.rpc_set_meetup_rsvp('a0606000-0000-4000-8000-000000000012',auth.uid(),true)->>'success')::boolean;
 assert not (public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'interested')->>'success')::boolean;
 res:=public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'none');
 assert res->>'status'='none' and res->>'going_count'='1';
 assert public.rpc_set_vibe_flash_rsvp('a0606000-0000-4000-8000-000000000013',auth.uid(),'none')=res;
end $$;
reset role;
set local request.jwt.claim.sub='';
update public.places set hidden_at=now() where id='a0606000-0000-4000-8000-000000000010';
set local role anon;
do $$ begin
 assert not exists(select 1 from public.vq_gathering_venues(array['a0606000-0000-4000-8000-000000000010','a0606000-0000-4000-8000-000000000020','unknown']));
 assert not exists(select 1 from public.place_meetups where id='a0606000-0000-4000-8000-000000000012');
 assert not has_function_privilege('anon','public.rpc_set_meetup_rsvp(uuid,uuid,boolean)','execute');
end $$;
rollback;
