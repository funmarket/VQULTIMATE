\set ON_ERROR_STOP on
-- Fixed-size, disposable database fixture. Never run against a hosted project.
begin;
insert into auth.users(id,raw_user_meta_data)
select ('a5800000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,
       jsonb_build_object('handle','scale'||i)
from generate_series(1,502) i;
insert into public.profiles(id,handle,display_name,account_type)
select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle',
       case when raw_user_meta_data->>'handle'='scale1' then 'pro' else 'vibe' end
from auth.users where id::text like 'a5800000-%'
on conflict(id) do update set account_type=excluded.account_type;
insert into public.account_safety(auth_user_id,adult_confirmed_at)
select id,now() from auth.users where id::text like 'a5800000-%'
on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.places(id,name,lat,lng)
values('a5800000-0000-4000-8001-000000000001','Isolated scale venue',34.74,10.76);
set local role authenticated;
set local request.jwt.claim.sub='a5800000-0000-4000-8000-000000000001';
do $$
declare
  event_id uuid:='a5800000-0000-4000-8001-000000000002';
  host_id uuid:=auth.uid();
  member_id uuid;
  message_id uuid:='a5800000-0000-4000-8001-000000000003';
  started timestamptz;
  r jsonb;
begin
  perform public.e01_publish_event(host_id,event_id,jsonb_build_object('place_id','a5800000-0000-4000-8001-000000000001',
    'title','Isolated 500-attendee event','category','MUSIC','starts_at',clock_timestamp(),'ends_at',clock_timestamp()+interval '3 hours',
    'max_capacity',500,'admission_kind','free'));
  started:=clock_timestamp();
  for i in 2..501 loop
    member_id:=('a5800000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
    perform set_config('request.jwt.claim.sub',member_id::text,true);
    r:=public.e01_set_event_rsvp(member_id,event_id,true);
    assert (r->>'success')::boolean and (r->>'attendee_count')::integer=i-1,'Canonical attendance count';
    r:=public.d14_read_gathering(member_id,'event',event_id);
    assert not (r->>'can_post')::boolean,'Only the organizer posts';
  end loop;
  raise notice 'VQ SCALE: 500 canonical RSVPs + authorized discussion reads elapsed % ms',
    round(extract(epoch from (clock_timestamp()-started))*1000);
  member_id:='a5800000-0000-4000-8000-000000000502';
  perform set_config('request.jwt.claim.sub',member_id::text,true);
  r:=public.e01_set_event_rsvp(member_id,event_id,true);
  assert not (r->>'success')::boolean,'Capacity must still refuse the next attendee';
  begin
    perform public.d14_read_gathering(member_id,'event',event_id);
    raise exception 'Nonattendee accessed announcements';
  exception when insufficient_privilege then null;end;
  perform set_config('request.jwt.claim.sub',host_id::text,true);
  started:=clock_timestamp();
  r:=public.d14_send_gathering(host_id,'event',event_id,message_id,'Isolated announcement at capacity');
  raise notice 'VQ SCALE: announcement persisted and invalidated 500 active attendees in % ms',
    round(extract(epoch from (clock_timestamp()-started))*1000);
  assert r=public.d14_send_gathering(host_id,'event',event_id,message_id,'Isolated announcement at capacity'),'Idempotent retry';
  for i in 2..501 loop
    member_id:=('a5800000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid;
    perform set_config('request.jwt.claim.sub',member_id::text,true);
    assert (select revision from public.d14_gathering_signals where actor=member_id)=2,'Exactly one invalidation for each opened context';
    r:=public.d14_read_gathering(member_id,'event',event_id);
    assert jsonb_array_length(r->'messages')=1 and r->'messages'->0->>'id'=message_id::text,'One real announcement available to each attendee';
  end loop;
  member_id:='a5800000-0000-4000-8000-000000000002';
  perform set_config('request.jwt.claim.sub',member_id::text,true);
  r:=public.e01_set_event_rsvp(member_id,event_id,false);
  assert (r->>'success')::boolean and (r->>'attendee_count')::integer=499;
  begin
    perform public.d14_read_gathering(member_id,'event',event_id);
    raise exception 'Departed attendee retained access';
  exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select 'VQ ISOLATED 500-ATTENDEE EVENT AND ANNOUNCEMENT SCALE PASSED';
