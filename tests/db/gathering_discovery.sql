\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
 ('c0de0000-0000-4000-8000-000000000001','{"handle":"discoveryhost"}'),
 ('c0de0000-0000-4000-8000-000000000002','{"handle":"discoverymember"}');
insert into public.profiles(id,handle,display_name,account_type)
select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle',case when id::text='c0de0000-0000-4000-8000-000000000001' then 'pro' else 'vibe' end from auth.users where id::text like 'c0de0000-%' on conflict(id) do update set account_type=excluded.account_type;
insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id::text like 'c0de0000-%' on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.places(id,name,lat,lng) values('c0de0000-0000-4000-8000-000000000010','Pagination venue',34.74,10.76);
set local role authenticated;
set local request.jwt.claim.sub='c0de0000-0000-4000-8000-000000000001';
do $$ declare i int; p jsonb; v_id uuid; begin
 -- Same start timestamp proves stable ID tie-breaking rather than timestamp-only pagination.
 for i in 1..205 loop
  v_id:=('c0de0000-0000-4000-8001-'||lpad(i::text,12,'0'))::uuid;
  p:=jsonb_build_object('place_id','c0de0000-0000-4000-8000-000000000010','title','Discovery fixture '||i,'category','MUSIC','starts_at',now()+interval '2 hours','ends_at',now()+interval '3 hours','max_capacity',5,'admission_kind','free','featured_alert',i=205);
  perform public.e01_publish_event(auth.uid(),v_id,p);
 end loop;
end $$;
set local request.jwt.claim.sub='c0de0000-0000-4000-8000-000000000002';
do $$ declare venue text:='c0de0000-0000-4000-8000-000000000010'; ids uuid[]:='{}'; page jsonb; item jsonb; t timestamptz; id uuid; last_id uuid:='c0de0000-0000-4000-8001-000000000205'; begin
 assert jsonb_array_length(public.e01_list_events_page(venue,'live'))=0;
 assert public.e01_list_events_page(venue,'featured')->0->>'id'=last_id::text;
 loop
  page:=public.e01_list_events_page(venue,'upcoming',t,id);
  assert jsonb_array_length(page)<=31;
  for item in select value from jsonb_array_elements(page) limit 30 loop
   t:=(item->>'starts_at')::timestamptz;id:=(item->>'id')::uuid;
   assert not id=any(ids);
   ids:=array_append(ids,id);
  end loop;
  exit when jsonb_array_length(page)<=30;
 end loop;
 assert cardinality(ids)=205 and ids[205]=last_id;
 assert public.e01_list_events(null,last_id)->0->>'id'=last_id::text;
 assert public.e01_set_event_rsvp(auth.uid(),last_id,true)->>'success'='true';
 assert public.e01_set_event_saved(auth.uid(),last_id,true);
 item:=public.e01_list_events(null,last_id)->0;
 assert (item->>'is_saved')::boolean and (item->>'is_attending')::boolean;
 begin perform public.e01_list_events_page(venue,'upcoming',now(),null);raise exception 'Partial cursor accepted';exception when invalid_parameter_value then null;end;
end $$;
set local request.jwt.claim.sub='c0de0000-0000-4000-8000-000000000001';
select public.e01_manage_event(auth.uid(),'c0de0000-0000-4000-8001-000000000205',true,null);
set local request.jwt.claim.sub='c0de0000-0000-4000-8000-000000000002';
do $$ begin
 assert (public.e01_list_events(null,'c0de0000-0000-4000-8001-000000000205')->0->>'cancelled_at') is not null;
 assert jsonb_array_length(public.e01_list_events_page('c0de0000-0000-4000-8000-000000000010','featured'))=0;
 perform public.rpc_set_block('c0de0000-0000-4000-8000-000000000001','block','fixture');
 assert jsonb_array_length(public.e01_list_events_page('c0de0000-0000-4000-8000-000000000010','upcoming'))=0;
 assert jsonb_array_length(public.e01_list_events(null,'c0de0000-0000-4000-8001-000000000205'))=0;
end $$;
reset role;
set local request.jwt.claim.sub='';
set local role anon;
do $$ begin
 assert jsonb_array_length(public.e01_list_events_page('c0de0000-0000-4000-8000-000000000010','upcoming'))=31;
 assert jsonb_array_length(public.e01_list_events(null,'c0de0000-0000-4000-8001-000000000205'))=0;
end $$;
reset role;rollback;
\echo GATHERING DISCOVERY KEYSET AND EXACT-ID AUTHORIZATION PASSED
