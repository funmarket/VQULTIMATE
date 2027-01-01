\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
('e0100000-0000-4000-8000-000000000001','{"handle":"e01pro"}'),
('e0100000-0000-4000-8000-000000000002','{"handle":"e01member"}'),
('e0100000-0000-4000-8000-000000000003','{"handle":"e01operator"}'),
('e0100000-0000-4000-8000-000000000004','{"handle":"e01admin"}');
insert into public.profiles(id,handle,display_name,account_type)
select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle',case when id::text='e0100000-0000-4000-8000-000000000001' then 'pro' else 'vibe' end from auth.users where id::text like 'e0100000-%' on conflict(id) do update set account_type=excluded.account_type;
insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id::text like 'e0100000-%' on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason) values('e0100000-0000-4000-8000-000000000004','usr_e0100000-0000-4000-8000-000000000004','platform_admin','isolated E01 fixture');
insert into public.places(id,name,lat,lng) values('e0100000-0000-4000-8000-000000000010','E01 real concert venue',34.74,10.76),('e0100000-0000-4000-8000-000000000011','E01 different venue',35,11);
-- Existing legacy row kept separate.
insert into public.flash_events(id,title,kind,starts_at,ends_at,max_capacity,created_by) values('e0100000-0000-4000-8000-000000000019','Legacy limited promotion','limited_promo',now(),now()+interval '1 hour',5,'e0100000-0000-4000-8000-000000000001');
set local role authenticated;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000002';
do $$ declare p jsonb:=jsonb_build_object('place_id','e0100000-0000-4000-8000-000000000010','title','Not eligible','category','MUSIC','starts_at',now(),'ends_at',now()+interval '1 hour','max_capacity',1,'admission_kind','free');begin
 assert not (public.d09_event_authority()->>'pro')::boolean;
 begin perform public.e01_publish_event(auth.uid(),gen_random_uuid(),p);raise exception 'Ordinary member published';exception when insufficient_privilege then null;end;
 begin perform public.d09_admin_register_business(gen_random_uuid(),'Fake Business','business',null,'e01member');raise exception 'Self-approved organization';exception when insufficient_privilege then null;end;
 begin perform public.r10_begin_media(auth.uid(),gen_random_uuid(),'event',p,'image/jpeg',12,repeat('a',64));raise exception 'Unauthorized event media';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000004';
do $$ begin
 assert public.d09_admin_register_business('e0100000-0000-4000-8000-000000000020','Verified venue','venue','e0100000-0000-4000-8000-000000000010','e01operator')='e0100000-0000-4000-8000-000000000020'::uuid;
 assert jsonb_array_length(public.d09_admin_list_businesses())>=1;
end $$;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000001';
do $$ declare p jsonb; r jsonb; v_id uuid:='e0100000-0000-4000-8000-000000000021';begin
 assert (public.d09_event_authority()->>'pro')::boolean;
 p:=jsonb_build_object('place_id','e0100000-0000-4000-8000-000000000010','title','Official Pro event','description','Real program','category','MUSIC','starts_at',now(),'ends_at',now()+interval '3 hours','max_capacity',1,'admission_kind','free','featured_alert',true);
 r:=public.e01_publish_event(auth.uid(),v_id,p);
 assert r->>'organizer_name'='e01pro' and r->>'venue_name'='E01 real concert venue' and r->>'lat'='34.74' and r->>'admission_kind'='free' and r->>'attendee_count'='0';
 assert public.e01_publish_event(auth.uid(),v_id,p)=r;
 begin perform public.e01_publish_event(auth.uid(),v_id,p||'{"title":"Changed"}');raise exception 'Changed retry accepted';exception when insufficient_privilege then null;end;
 begin perform public.e01_publish_event(auth.uid(),gen_random_uuid(),p||'{"admission_kind":"paid","admission_amount":20}');raise exception 'Misleading paid admission accepted';exception when check_violation then null;end;
end $$;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000002';
do $$ declare v_id uuid:='e0100000-0000-4000-8000-000000000021';r jsonb;begin
 r:=public.e01_set_event_rsvp(auth.uid(),v_id,true);assert r->>'attendee_count'='1' and r->>'is_attending'='true';
 assert public.e01_set_event_rsvp(auth.uid(),v_id,true)->>'attendee_count'='1';
 assert not (public.rsvp_flash_event(v_id)->>'success')::boolean;
 assert public.e01_set_event_saved(auth.uid(),v_id,true);
 assert public.e01_set_event_saved(auth.uid(),v_id,true);
 assert (public.e01_list_events(null,v_id)->0->>'is_saved')::boolean;
 begin perform public.e01_manage_event(auth.uid(),v_id,true,null);raise exception 'Nonowner cancelled';exception when insufficient_privilege then null;end;
 assert public.join_flash_event('e0100000-0000-4000-8000-000000000019')->>'status'='joined';
 assert public.cancel_flash_event_rsvp('e0100000-0000-4000-8000-000000000019')->>'status'='cancelled';
end $$;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000003';
set local request.jwt.claims='{"iss":"https://example.test/auth/v1"}';
do $$ declare p jsonb; gallery uuid[]:=array['e0100000-0000-4000-8000-000000000022'::uuid,'e0100000-0000-4000-8000-000000000023'::uuid]; i jsonb; item uuid;r jsonb;begin
 assert jsonb_array_length(public.d09_event_authority()->'businesses')=1;
 assert not (public.e01_set_event_rsvp(auth.uid(),'e0100000-0000-4000-8000-000000000021',true)->>'success')::boolean;
 p:=jsonb_build_object('place_id','e0100000-0000-4000-8000-000000000010','business_id','e0100000-0000-4000-8000-000000000020','title','Venue event with flyer','description','Real venue event','category','FESTIVAL','starts_at',now(),'ends_at',now()+interval '2 hours','max_capacity',25,'admission_kind','paid','admission_amount',20,'admission_currency','TND','gallery_ids',gallery);
 begin perform public.e01_publish_event(auth.uid(),gen_random_uuid(),(p-'gallery_ids')||'{"place_id":"e0100000-0000-4000-8000-000000000011"}');raise exception 'Venue authority used at unrelated venue';exception when insufficient_privilege then null;end;
 foreach item in array gallery loop
  i:=public.r10_begin_media(auth.uid(),item,'event',p,'image/jpeg',12,repeat('a',64));
  if item=gallery[1] then insert into storage.objects(bucket_id,name,owner_id,metadata) values(i->>'bucket',i->>'path',auth.uid()::text,'{"mimetype":"image/jpeg","size":12}');perform public.test_d13_fixture_attest(item);end if;
 end loop;
 begin perform public.e01_finalize_event_gallery(auth.uid(),gallery);raise exception 'Missing gallery image published';exception when invalid_parameter_value then null;end;
 i:=public.r10_media_status(auth.uid(),gallery[2]);
 insert into storage.objects(bucket_id,name,owner_id,metadata) values(i->>'bucket',i->>'path',auth.uid()::text,'{"mimetype":"image/jpeg","size":12}');
 perform public.test_d13_fixture_attest(gallery[2]);
 r:=public.e01_finalize_event_gallery(auth.uid(),gallery);
 assert r->>'organizer_name'='Verified venue' and r->>'organizer_profile_id' is null and jsonb_array_length(r->'gallery_urls')=2 and r->>'admission_currency'='TND';
 assert r=public.e01_finalize_event_gallery(auth.uid(),gallery);
 assert public.r10_claim_media_cleanup(auth.uid(),gallery[2])->>'state'='attached';
end $$;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000001';
do $$ declare r jsonb;v_id uuid:='e0100000-0000-4000-8000-000000000021';begin
 r:=public.e01_manage_event(auth.uid(),v_id,false,jsonb_build_object('title','Edited official event','description','Updated','category','MUSIC','starts_at',now(),'ends_at',now()+interval '3 hours','max_capacity',2,'admission_kind','free'));assert r->>'title'='Edited official event';
 r:=public.e01_manage_event(auth.uid(),v_id,true,null);assert r->>'cancelled_at' is not null;assert r=public.e01_manage_event(auth.uid(),v_id,true,null);
end $$;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000003';
do $$ begin assert not (public.e01_set_event_rsvp(auth.uid(),'e0100000-0000-4000-8000-000000000021',true)->>'success')::boolean;end $$;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000002';
do $$ begin
 assert (public.e01_set_event_rsvp(auth.uid(),'e0100000-0000-4000-8000-000000000021',false)->>'success')::boolean;
 perform public.rpc_report('event','e0100000-0000-4000-8000-000000000022','spam','isolated moderation fixture');
end $$;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000004';
do $$ begin
 assert not public.d09_admin_set_operator('e0100000-0000-4000-8000-000000000020','e01operator',false);
 perform public.rpc_moderate('event','e0100000-0000-4000-8000-000000000022',true,null,'isolated hide');
end $$;
set local request.jwt.claim.sub='e0100000-0000-4000-8000-000000000003';
do $$ begin
 assert jsonb_array_length(public.d09_event_authority()->'businesses')=0;
 assert jsonb_array_length(public.e01_list_events(null,'e0100000-0000-4000-8000-000000000022'))=0;
end $$;
reset role;
set local request.jwt.claim.sub='';
do $$ begin
 assert (select count(*) from public.flash_events where id='e0100000-0000-4000-8000-000000000022' and hidden_at is not null)=1;
 assert (select count(*) from public.flash_events where kind='official' and created_by::text like 'e0100000-%')=2;
 assert not has_table_privilege('authenticated','private.d09_business_operators','select');
 assert not has_function_privilege('anon','public.e01_publish_event(uuid,uuid,jsonb)','execute');
end $$;
set local role anon;
do $$ begin
 assert jsonb_array_length(public.e01_list_events())=0;
 assert (select count(*) from public.flash_events where id='e0100000-0000-4000-8000-000000000019')=1;
 assert (select count(*) from public.flash_events where kind='official')=0;
end $$;
reset role;
rollback;
