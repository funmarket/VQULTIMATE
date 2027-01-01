\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
('a2300000-0000-4000-8000-000000000001','{"handle":"g02host"}'),
('a2300000-0000-4000-8000-000000000002','{"handle":"g02member"}'),
('a2300000-0000-4000-8000-000000000003','{"handle":"g02saved"}');
insert into public.profiles(id,handle,display_name,account_type)
select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle',case when id::text like '%0001' then 'pro' else 'vibe' end from auth.users where id::text like 'a2300000-%' on conflict(id) do update set account_type=excluded.account_type;
insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id::text like 'a2300000-%' on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.places(id,name,lat,lng) values('a2300000-0000-4000-8000-000000000010','G02 fixture venue',34.74,10.76);
set local role authenticated;
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000001';
do $$ declare a uuid:=auth.uid();p jsonb;begin
 p:=jsonb_build_object('place_id','a2300000-0000-4000-8000-000000000010','title','G02 walk','description','Walk','activity_category','PHOTOGRAPHY','starts_at',clock_timestamp()+interval '2 hours','expires_at',clock_timestamp()+interval '4 hours','max_capacity',5);
 perform public.a01_publish_activity(a,'a2300000-0000-4000-8000-000000000011',p);
 p:=jsonb_build_object('place_id','a2300000-0000-4000-8000-000000000010','title','G02 concert','category','MUSIC','starts_at',clock_timestamp()+interval '2 hours','ends_at',clock_timestamp()+interval '3 hours','max_capacity',5,'admission_kind','free');
 perform public.e01_publish_event(a,'a2300000-0000-4000-8000-000000000012',p);
 -- Organizer authority alone is not event attendance.
 begin perform public.g02_set_reminder(a,'event','a2300000-0000-4000-8000-000000000012',true);raise exception 'Organizer without RSVP opted in';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000002';
do $$ declare a uuid:=auth.uid(); aid uuid:='a2300000-0000-4000-8000-000000000011';eid uuid:='a2300000-0000-4000-8000-000000000012';begin
 perform public.a01_set_activity_saved(a,aid,true);perform public.e01_set_event_saved(a,eid,true);
 assert public.g02_get_reminder(a,'activity',aid)='{"enabled":false,"eligible":false}'::jsonb;
 assert public.g02_get_reminder(a,'event',eid)='{"enabled":false,"eligible":false}'::jsonb;
 begin perform public.g02_set_reminder(a,'activity',aid,true);raise exception 'Saved-only Activity opted in';exception when insufficient_privilege then null;end;
 begin perform public.g02_set_reminder(a,'event',eid,true);raise exception 'Saved-only Event opted in';exception when insufficient_privilege then null;end;
 assert (public.rpc_set_meetup_rsvp(aid,a,true)->>'success')::boolean;
 assert (public.e01_set_event_rsvp(a,eid,true)->>'success')::boolean;
 assert public.g02_get_reminder(a,'activity',aid)='{"enabled":false,"eligible":true}'::jsonb;
 assert public.g02_get_reminder(a,'event',eid)='{"enabled":false,"eligible":true}'::jsonb;
 assert public.g02_set_reminder(a,'activity',aid,true)='{"enabled":true,"eligible":true}'::jsonb;
 assert public.g02_set_reminder(a,'activity',aid,true)='{"enabled":true,"eligible":true}'::jsonb;
 assert public.g02_set_reminder(a,'event',eid,true)='{"enabled":true,"eligible":true}'::jsonb;
 begin perform public.g02_get_reminder(gen_random_uuid(),'event',eid);raise exception 'Cross-actor read';exception when insufficient_privilege then null;end;
 begin perform private.g02_deliver_reminders();raise exception 'Client could deliver reminders';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000003';
do $$ declare a uuid:=auth.uid();begin
 assert public.g02_get_reminder(a,'activity','a2300000-0000-4000-8000-000000000011')='{"enabled":false,"eligible":false}'::jsonb;
 begin perform public.g02_set_reminder(a,'event','a2300000-0000-4000-8000-000000000012',true);raise exception 'Unrelated person opted in';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local request.jwt.claim.sub='';
do $$ begin
 assert auth.uid() is null;
 assert not has_function_privilege('anon','public.g02_get_reminder(uuid,text,uuid)','EXECUTE');
 assert not has_function_privilege('anon','public.g02_set_reminder(uuid,text,uuid,boolean)','EXECUTE');
 assert not has_function_privilege('authenticated','private.g02_deliver_reminders()','EXECUTE');
 assert not has_function_privilege('service_role','private.g02_deliver_reminders()','EXECUTE');
 assert not has_table_privilege('authenticated','private.g02_reminders','SELECT');
 perform private.g02_deliver_reminders();
 assert not exists(select 1 from public.notifications where id like 'g02:a2300000-%');
end $$;
-- Reschedule both into the reminder window via their actual owning commands.
set local role authenticated;
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000001';
select public.a01_manage_activity(auth.uid(),'a2300000-0000-4000-8000-000000000011',false,'G02 walk','Walk','PHOTOGRAPHY',clock_timestamp()+interval '40 minutes',clock_timestamp()+interval '3 hours',5);
select public.e01_manage_event(auth.uid(),'a2300000-0000-4000-8000-000000000012',false,jsonb_build_object('title','G02 concert','description','','category','MUSIC','starts_at',clock_timestamp()+interval '45 minutes','ends_at',clock_timestamp()+interval '3 hours','max_capacity',5,'admission_kind','free'));
reset role;
set local request.jwt.claim.sub='';
do $$ declare a uuid:='a2300000-0000-4000-8000-000000000002';aid uuid:='a2300000-0000-4000-8000-000000000011';eid uuid:='a2300000-0000-4000-8000-000000000012';begin
 assert auth.uid() is null;
 perform private.g02_deliver_reminders();
 assert (select count(*) from public.notifications where user_id=a::text and id like 'g02:%')=2;
 assert exists(select 1 from public.notifications where id=private.g02_notification_id(a,'activity',aid,(select starts_at from public.place_meetups where id=aid)) and action_url='activity:'||aid and type='system' and not read);
 assert exists(select 1 from public.notifications where id=private.g02_notification_id(a,'event',eid,(select starts_at from public.flash_events where id=eid)) and action_url='event:'||eid and type='system' and not read);
 perform private.g02_deliver_reminders();
 assert (select count(*) from public.notifications where user_id=a::text and id like 'g02:%')=2;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000002';
do $$ declare a uuid:=auth.uid();aid uuid:='a2300000-0000-4000-8000-000000000011';eid uuid:='a2300000-0000-4000-8000-000000000012';begin
 assert (public.rpc_notification_inbox(a)->>'unread_count')::integer=2;
 assert not (public.g02_set_reminder(a,'event',eid,false)->>'enabled')::boolean;
 assert (public.g02_set_reminder(a,'event',eid,true)->>'enabled')::boolean;
 assert (public.rpc_set_meetup_rsvp(aid,a,false)->>'success')::boolean;
 assert (public.rpc_set_meetup_rsvp(aid,a,true)->>'success')::boolean;
 assert not (public.g02_get_reminder(a,'activity',aid)->>'enabled')::boolean;
 assert (public.e01_set_event_rsvp(a,eid,false)->>'success')::boolean;
 assert (public.e01_set_event_rsvp(a,eid,true)->>'success')::boolean;
 assert not (public.g02_get_reminder(a,'event',eid)->>'enabled')::boolean;
 assert (public.g02_set_reminder(a,'activity',aid,true)->>'enabled')::boolean;
 assert (public.g02_set_reminder(a,'event',eid,true)->>'enabled')::boolean;
end $$;
reset role;
set local request.jwt.claim.sub='';
do $$ begin
 perform private.g02_deliver_reminders();
 assert (select count(*) from public.notifications where user_id='a2300000-0000-4000-8000-000000000002' and id like 'g02:%')=2;
end $$;
-- A new due occurrence is refused after a host block, suspension, cancellation or place hiding.
-- Move starts with the table owner in this synthetic test to exercise the saved schedule, not a copied timer.
update public.place_meetups set starts_at=clock_timestamp()+interval '25 minutes' where id='a2300000-0000-4000-8000-000000000011';
update public.flash_events set starts_at=clock_timestamp()+interval '25 minutes' where id='a2300000-0000-4000-8000-000000000012';
set local role authenticated;
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000002';
select public.rpc_set_block('usr_a2300000-0000-4000-8000-000000000001','block','fixture host');
reset role;
set local request.jwt.claim.sub='';
do $$ begin
 perform private.g02_deliver_reminders();
 assert (select count(*) from public.notifications where user_id='a2300000-0000-4000-8000-000000000002' and id like 'g02:%')=2;
 assert not exists(select 1 from private.g02_reminders where actor='a2300000-0000-4000-8000-000000000002');
end $$;
set local role authenticated;
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000002';
select public.rpc_set_block('usr_a2300000-0000-4000-8000-000000000001',null,'');
select public.g02_set_reminder(auth.uid(),'activity','a2300000-0000-4000-8000-000000000011',true);
select public.g02_set_reminder(auth.uid(),'event','a2300000-0000-4000-8000-000000000012',true);
reset role;
set local request.jwt.claim.sub='';
update public.account_safety set suspended_until=clock_timestamp()+interval '1 hour' where auth_user_id='a2300000-0000-4000-8000-000000000002';
do $$ begin
 perform private.g02_deliver_reminders();
 assert (select count(*) from public.notifications where user_id='a2300000-0000-4000-8000-000000000002' and id like 'g02:%')=2;
 assert not exists(select 1 from private.g02_reminders where actor='a2300000-0000-4000-8000-000000000002');
end $$;
update public.account_safety set suspended_until=null where auth_user_id='a2300000-0000-4000-8000-000000000002';
set local role authenticated;
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000002';
select public.g02_set_reminder(auth.uid(),'activity','a2300000-0000-4000-8000-000000000011',true);
select public.g02_set_reminder(auth.uid(),'event','a2300000-0000-4000-8000-000000000012',true);
reset role;
set local request.jwt.claim.sub='';
update public.places set hidden_at=clock_timestamp() where id::text='a2300000-0000-4000-8000-000000000010';
do $$ begin
 perform private.g02_deliver_reminders();
 assert (select count(*) from public.notifications where user_id='a2300000-0000-4000-8000-000000000002' and id like 'g02:%')=2;
end $$;
update public.places set hidden_at=null where id::text='a2300000-0000-4000-8000-000000000010';
set local role authenticated;
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000002';
select public.g02_set_reminder(auth.uid(),'activity','a2300000-0000-4000-8000-000000000011',true);
select public.g02_set_reminder(auth.uid(),'event','a2300000-0000-4000-8000-000000000012',true);
set local request.jwt.claim.sub='a2300000-0000-4000-8000-000000000001';
select public.a01_manage_activity(auth.uid(),'a2300000-0000-4000-8000-000000000011',true);
select public.e01_manage_event(auth.uid(),'a2300000-0000-4000-8000-000000000012',true,null);
reset role;
set local request.jwt.claim.sub='';
do $$ begin
 perform private.g02_deliver_reminders();
 assert not exists(select 1 from private.g02_reminders where actor='a2300000-0000-4000-8000-000000000002');
 assert (select count(*) from public.notifications where user_id='a2300000-0000-4000-8000-000000000002' and id like 'g02:%')=2;
end $$;
rollback;
select 'G02 preferences, scheduler delivery and refusal passed';
