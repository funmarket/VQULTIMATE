\set ON_ERROR_STOP on
begin;
insert into public.places(id,name,lat,lng) values('a0606000-0000-4000-8000-000000000010','R06 Sfax venue',34.74,10.76);
insert into auth.users(id,raw_user_meta_data) values
('a0606000-0000-4000-8000-000000000001','{"handle":"r06host"}'),
('a0606000-0000-4000-8000-000000000002','{"handle":"r06guest"}');
insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id::text like 'a0606000-%' on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.place_meetups(id,place_id,place_title,host_user_id,host_name,title,description,starts_at,expires_at,max_capacity,attendee_ids)
values('a0606000-0000-4000-8000-000000000011','a0606000-0000-4000-8000-000000000010','R06 Sfax venue','a0606000-0000-4000-8000-000000000001','r06host','Expired meetup','',now()-interval '2 hours',now()-interval '1 minute',2,array['a0606000-0000-4000-8000-000000000001'::uuid]);
set local role authenticated;
set local request.jwt.claim.sub='a0606000-0000-4000-8000-000000000002';
do $$ begin
 assert not (public.rpc_toggle_meetup_rsvp('a0606000-0000-4000-8000-000000000011')->>'success')::boolean,'R06 BUG: expired Meetup accepted new attendance';
end $$;
rollback;
