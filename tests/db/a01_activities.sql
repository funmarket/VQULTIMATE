\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
('a0100000-0000-4000-8000-000000000001','{"handle":"a01owner"}'),
('a0100000-0000-4000-8000-000000000002','{"handle":"a01member"}'),
('a0100000-0000-4000-8000-000000000003','{"handle":"a01third"}');
insert into public.profiles(id,handle,display_name) select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle' from auth.users where id::text like 'a0100000-%' on conflict(id) do nothing;
insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id::text like 'a0100000-%' on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.places(id,name,lat,lng) values('a0100000-0000-4000-8000-000000000010','A01 real venue',34.74,10.76);
insert into public.places(id,name,lat,lng,hidden_at) values('a0100000-0000-4000-8000-000000000019','A01 hidden venue',1,2,now());
set local role authenticated;
set local request.jwt.claim.sub='a0100000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"iss":"https://example.test/auth/v1"}';
do $$ declare p jsonb; a uuid:=auth.uid(); id uuid:='a0100000-0000-4000-8000-000000000011'; r jsonb; ids uuid[]:=array['a0100000-0000-4000-8000-000000000012'::uuid,'a0100000-0000-4000-8000-000000000013'::uuid]; i jsonb; item uuid;
begin
 assert (select count(*) from public.vq_search_gathering_venues('A01'))=1;
 p:=jsonb_build_object('place_id','a0100000-0000-4000-8000-000000000010','title','Real member meetup','description','Photo walk','activity_category','PHOTOGRAPHY','starts_at',now(),'expires_at',now()+interval '2 hours','max_capacity',2);
 r:=public.a01_publish_activity(a,id,p);
 assert r->>'id'=id::text and r->>'lat'='34.74' and r->>'activity_category'='PHOTOGRAPHY';
 assert r=public.a01_publish_activity(a,id,p);
 begin perform public.a01_publish_activity(a,id,p||'{"title":"Changed"}');raise exception 'Changed replay accepted';exception when insufficient_privilege then null;end;
 begin perform public.a01_publish_activity(a,gen_random_uuid(),p||'{"place_id":"a0100000-0000-4000-8000-000000000019"}');raise exception 'Hidden venue accepted';exception when invalid_parameter_value then null;end;
 p:=p||jsonb_build_object('gallery_ids',ids,'title','Two real photos');
 foreach item in array ids loop
  i:=public.r10_begin_media(a,item,'meetup',p,'image/jpeg',12,repeat('a',64));
  if item=ids[1] then insert into storage.objects(bucket_id,name,owner_id,metadata) values(i->>'bucket',i->>'path',a::text,'{"mimetype":"image/jpeg","size":12}');perform public.test_d13_fixture_attest(item);end if;
 end loop;
 begin perform public.a01_finalize_activity_gallery(a,ids);raise exception 'Missing second upload was silently published';exception when invalid_parameter_value then null;end;
 assert not exists(select 1 from public.place_meetups m where m.id=any(ids));
 i:=public.r10_media_status(a,ids[2]);
 insert into storage.objects(bucket_id,name,owner_id,metadata) values(i->>'bucket',i->>'path',a::text,'{"mimetype":"image/jpeg","size":12}');
 perform public.test_d13_fixture_attest(ids[2]);
 begin perform public.r10_finalize_media(a,ids[1],null);raise exception 'Single finalize bypass';exception when invalid_parameter_value then null;end;
 r:=public.a01_finalize_activity_gallery(a,ids);
 assert jsonb_array_length(r->'gallery_urls')=2 and r->>'id'=ids[1]::text;
 assert public.a01_finalize_activity_gallery(a,ids)=r;
 assert public.r10_claim_media_cleanup(a,ids[2])->>'state'='attached';
 assert (select count(*) from public.place_meetups m where m.id=any(ids))=1;
 begin update public.place_meetups m set cancelled_at=now() where m.id=ids[1];raise exception 'Direct cancellation permitted';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='a0100000-0000-4000-8000-000000000002';
do $$ declare a uuid:=auth.uid(); id uuid:='a0100000-0000-4000-8000-000000000011'; r jsonb;begin
 r:=public.rpc_set_meetup_rsvp(id,a,true);assert r->>'attendee_count'='2';
 assert public.a01_set_activity_saved(a,id,true);
 assert public.a01_set_activity_saved(a,id,true);
 assert (select count(*) from public.activity_saves)=1;
 begin perform public.a01_manage_activity(a,id,true);raise exception 'Nonhost cancelled';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='a0100000-0000-4000-8000-000000000003';
do $$ begin
 assert not (public.rpc_set_meetup_rsvp('a0100000-0000-4000-8000-000000000011',auth.uid(),true)->>'success')::boolean;
 assert (select count(*) from public.activity_saves)=0;
end $$;
set local request.jwt.claim.sub='a0100000-0000-4000-8000-000000000001';
do $$ declare id uuid:='a0100000-0000-4000-8000-000000000011'; r jsonb;begin
 r:=public.a01_manage_activity(auth.uid(),id,false,'Updated walk','Real description','OUTDOORS',now(),now()+interval '3 hours',3);
 assert r->>'title'='Updated walk' and r->>'max_capacity'='3';
 r:=public.a01_manage_activity(auth.uid(),id,true);assert r->>'cancelled_at' is not null;
 assert r=public.a01_manage_activity(auth.uid(),id,true);
end $$;
set local request.jwt.claim.sub='a0100000-0000-4000-8000-000000000003';
do $$ begin assert not (public.rpc_set_meetup_rsvp('a0100000-0000-4000-8000-000000000011',auth.uid(),true)->>'success')::boolean;end $$;
set local request.jwt.claim.sub='a0100000-0000-4000-8000-000000000002';
do $$ begin assert (public.rpc_set_meetup_rsvp('a0100000-0000-4000-8000-000000000011',auth.uid(),false)->>'success')::boolean;
 assert not public.a01_set_activity_saved(auth.uid(),'a0100000-0000-4000-8000-000000000011',false);end $$;
reset role;
set local request.jwt.claim.sub='';
set local role anon;
do $$ begin assert (select activity_category from public.place_meetups where id='a0100000-0000-4000-8000-000000000011')='OUTDOORS';
 assert not has_column_privilege('anon','public.place_meetups','attendee_ids','SELECT');end $$;
reset role;
rollback;
