\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
('a1400000-0000-4000-8000-000000000001','{"handle":"g01host"}'),
('a1400000-0000-4000-8000-000000000002','{"handle":"g01member"}'),
('a1400000-0000-4000-8000-000000000003','{"handle":"g01saved"}'),
('a1400000-0000-4000-8000-000000000004','{"handle":"g01admin"}');
insert into public.profiles(id,handle,display_name,account_type) select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle',case when id::text like '%0001' then 'pro' else 'vibe' end from auth.users where id::text like 'a1400000-%' on conflict(id) do update set account_type=excluded.account_type;
insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id::text like 'a1400000-%' on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason) values('a1400000-0000-4000-8000-000000000004','usr_a1400000-0000-4000-8000-000000000004','platform_admin','isolated G01 fixture');
insert into public.places(id,name,lat,lng) values('a1400000-0000-4000-8000-000000000010','G01 actual venue',34.74,10.76);
set local role authenticated;
set local request.jwt.claim.sub='a1400000-0000-4000-8000-000000000001';
do $$ declare p jsonb:=jsonb_build_object('place_id','a1400000-0000-4000-8000-000000000010','title','Group walk','description','Coordination','activity_category','PHOTOGRAPHY','starts_at',now(),'expires_at',now()+interval '2 hours','max_capacity',5); e jsonb; a uuid:=auth.uid(); aid uuid:='a1400000-0000-4000-8000-000000000011';eid uuid:='a1400000-0000-4000-8000-000000000012'; mid uuid:='a1400000-0000-4000-8000-000000000021';r jsonb;begin
 perform public.a01_publish_activity(a,aid,p);
 perform public.a01_publish_activity(a,'a1400000-0000-4000-8000-000000000013',p||'{"title":"Saved only"}');
 e:=jsonb_build_object('place_id','a1400000-0000-4000-8000-000000000010','title','Official concert','category','MUSIC','starts_at',now(),'ends_at',now()+interval '2 hours','max_capacity',5,'admission_kind','free');
 perform public.e01_publish_event(a,eid,e);
 assert (public.d14_read_gathering(a,'activity',aid)->>'can_post')::boolean;
 r:=public.d14_send_gathering(a,'activity',aid,mid,'Meet by the entrance');
 assert r=public.d14_send_gathering(a,'activity',aid,mid,'  Meet by the entrance  ');
 assert jsonb_array_length(public.d14_read_gathering(a,'activity',aid)->'messages')=1;
 begin perform public.d14_send_gathering(a,'activity',aid,mid,'changed');raise exception 'changed message replay accepted';exception when insufficient_privilege then null;end;
 r:=public.d14_send_gathering(a,'event',eid,'a1400000-0000-4000-8000-000000000022','Doors open at 8');
 assert r->>'sender_profile_id' is null and r->>'sender_label'='g01host';
 assert (public.d14_read_gathering(a,'event',eid)->>'can_post')::boolean;
end $$;
set local request.jwt.claim.sub='a1400000-0000-4000-8000-000000000002';
do $$ declare a uuid:=auth.uid();aid uuid:='a1400000-0000-4000-8000-000000000011';eid uuid:='a1400000-0000-4000-8000-000000000012';sid uuid:='a1400000-0000-4000-8000-000000000013';r jsonb;rev bigint;begin
 perform public.a01_set_activity_saved(a,sid,true);
 perform public.e01_set_event_saved(a,eid,true);
 begin perform public.d14_read_gathering(a,'activity',sid);raise exception 'Saved-only participant read';exception when insufficient_privilege then null;end;
 begin perform public.d14_read_gathering(a,'event',eid);raise exception 'Saved-only event read';exception when insufficient_privilege then null;end;
 assert (public.rpc_set_meetup_rsvp(aid,a,true)->>'success')::boolean;
 r:=public.d14_read_gathering(a,'activity',aid);assert (r->>'can_post')::boolean and r->'messages'->0->>'content'='Meet by the entrance';
 assert (select count(*) from public.d14_gathering_signals)=1;
 perform public.d14_send_gathering(a,'activity',aid,'a1400000-0000-4000-8000-000000000023','I am on my way');
 assert (public.e01_set_event_rsvp(a,eid,true)->>'success')::boolean;
 r:=public.d14_read_gathering(a,'event',eid);assert not (r->>'can_post')::boolean and r->'messages'->0->>'content'='Doors open at 8';
 begin perform public.d14_send_gathering(a,'event',eid,gen_random_uuid(),'Attendee cannot announce');raise exception 'Unauthorized announcement';exception when insufficient_privilege then null;end;
 begin perform public.d14_read_gathering('a1400000-0000-4000-8000-000000000001','activity',aid);raise exception 'Actor mismatch permitted';exception when insufficient_privilege then null;end;
 select revision into rev from public.d14_gathering_signals where actor=a;
 assert (public.rpc_set_meetup_rsvp(aid,a,false)->>'success')::boolean;
 assert (select revision from public.d14_gathering_signals where actor=a)>rev;
 begin perform public.d14_read_gathering(a,'activity',aid);raise exception 'Departed member read';exception when insufficient_privilege then null;end;
 begin perform public.d14_send_gathering(a,'activity',aid,gen_random_uuid(),'Departed send');raise exception 'Departed member sent';exception when insufficient_privilege then null;end;
 assert (public.e01_set_event_rsvp(a,eid,false)->>'success')::boolean;
 begin perform public.d14_read_gathering(a,'event',eid);raise exception 'Former attendee read';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='a1400000-0000-4000-8000-000000000003';
do $$ declare aid uuid:='a1400000-0000-4000-8000-000000000011';a uuid:=auth.uid();begin
 assert (public.rpc_set_meetup_rsvp(aid,a,true)->>'success')::boolean;
 perform public.rpc_set_block('usr_a1400000-0000-4000-8000-000000000002','mute','g01member');
 assert not exists(select 1 from jsonb_array_elements(public.d14_read_gathering(a,'activity',aid)->'messages') m where m->>'content'='I am on my way');
 perform public.rpc_report('gathering_message','a1400000-0000-4000-8000-000000000021','spam','G01 report');
end $$;
set local request.jwt.claim.sub='a1400000-0000-4000-8000-000000000004';
do $$ begin perform public.rpc_moderate('gathering_message','a1400000-0000-4000-8000-000000000021',true,null,'G01 removal');end $$;
set local request.jwt.claim.sub='a1400000-0000-4000-8000-000000000001';
do $$ declare aid uuid:='a1400000-0000-4000-8000-000000000011';eid uuid:='a1400000-0000-4000-8000-000000000012';a uuid:=auth.uid();begin
 assert jsonb_array_length(public.d14_read_gathering(a,'activity',aid)->'messages')=1;
 perform public.a01_manage_activity(a,aid,true);
 assert not (public.d14_read_gathering(a,'activity',aid)->>'can_post')::boolean;
 begin perform public.d14_send_gathering(a,'activity',aid,gen_random_uuid(),'After cancellation');raise exception 'Canceled activity accepted post';exception when insufficient_privilege then null;end;
 perform public.e01_manage_event(a,eid,true,null);
 assert not (public.d14_read_gathering(a,'event',eid)->>'can_post')::boolean;
 begin perform public.d14_send_gathering(a,'event',eid,gen_random_uuid(),'After event cancellation');raise exception 'Canceled event accepted post';exception when insufficient_privilege then null;end;
 begin perform count(*) from private.d14_gathering_messages;raise exception 'Authenticated raw message read permitted';exception when insufficient_privilege then null;end;
 assert not has_function_privilege('anon','public.d14_read_gathering(uuid,text,uuid,timestamptz,uuid)','EXECUTE');
 assert not has_function_privilege('anon','public.d14_send_gathering(uuid,text,uuid,uuid,text)','EXECUTE');
end $$;
reset role;
do $$ begin
 assert not has_table_privilege('authenticated','private.d14_gathering_messages','SELECT');
 assert not has_table_privilege('authenticated','private.d14_gathering_messages','INSERT');
end $$;

-- Window query revalidates a bounded full snapshot, including previously fetched history.
insert into private.d14_gathering_messages(id,activity_id,sender,sender_label,sender_profile_id,content,created_at)
select gen_random_uuid(),'a1400000-0000-4000-8000-000000000011','a1400000-0000-4000-8000-000000000001','g01host','usr_a1400000-0000-4000-8000-000000000001','Window fixture '||i,clock_timestamp()-make_interval(mins=>220-i)
from generate_series(1,210) i;
set local role authenticated;
set local request.jwt.claim.sub='a1400000-0000-4000-8000-000000000001';
do $$ declare a uuid:=auth.uid(); aid uuid:='a1400000-0000-4000-8000-000000000011'; r jsonb; floor_time timestamptz; floor_id uuid; begin
 r:=public.d14_read_gathering_window(a,'activity',aid,null,null,null,null,false);
 assert jsonb_array_length(r->'messages')=50 and (r->>'has_more')::boolean;
 assert public.d14_read_gathering(a,'activity',aid)->'messages'=r->'messages';
 floor_time:=(r->'messages'->0->>'created_at')::timestamptz;floor_id:=(r->'messages'->0->>'id')::uuid;
 r:=public.d14_read_gathering_window(a,'activity',aid,null,null,floor_time,floor_id,true);
 assert jsonb_array_length(r->'messages')=100 and (r->>'has_more')::boolean;
 floor_time:=(r->'messages'->0->>'created_at')::timestamptz;floor_id:=(r->'messages'->0->>'id')::uuid;
 r:=public.d14_read_gathering_window(a,'activity',aid,null,null,floor_time,floor_id,false);
 assert jsonb_array_length(r->'messages')=100 and r->'messages'->0->>'id'=floor_id::text;
 r:=public.d14_read_gathering_window(a,'activity',aid,null,null,'1900-01-01'::timestamptz,'00000000-0000-0000-0000-000000000000',true);
 assert jsonb_array_length(r->'messages')=200 and (r->>'has_more')::boolean;
 assert not has_function_privilege('anon','public.d14_read_gathering_window(uuid,text,uuid,timestamptz,uuid,timestamptz,uuid,boolean)','EXECUTE');
end $$;
set local request.jwt.claim.sub='a1400000-0000-4000-8000-000000000002';
do $$ begin
 begin perform public.d14_read_gathering_window(auth.uid(),'activity','a1400000-0000-4000-8000-000000000011',null,null,null,null,true);raise exception 'Former member could expand history';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
