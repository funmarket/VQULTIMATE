\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
('a1010000-0000-4000-8000-000000000001','{"handle":"r10owner"}'),
('a1010000-0000-4000-8000-000000000002','{"handle":"r10stranger"}');
insert into public.profiles(id,handle,display_name) select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle' from auth.users where id::text like 'a1010000-%' on conflict(id) do nothing;
insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id::text like 'a1010000-%' on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.places(id,name,lat,lng) values('a1010000-0000-4000-8000-000000000010','R10 venue',34.74,10.76);
set local role authenticated;
set local request.jwt.claim.sub='a1010000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"iss":"https://example.test/auth/v1"}';
do $$ declare p jsonb; i jsonb; a uuid:=auth.uid(); id uuid:='a1010000-0000-4000-8000-000000000011'; r jsonb; url text;
begin
 p:=jsonb_build_object('place_id','a1010000-0000-4000-8000-000000000010','place_title','R10 venue','host_name','owner','title','R10 real photo','description','','starts_at',now(),'expires_at',now()+interval '1 hour','max_capacity',4,'lat',34.74,'lng',10.76);
 i:=public.r10_begin_media(a,id,'meetup',p,'image/jpeg',12,repeat('a',64));
 assert i->>'state'='staged';
 assert public.r10_begin_media(a,id,'meetup',p,'image/jpeg',12,repeat('a',64))=i;
 begin perform public.r10_begin_media(a,id,'meetup',p||'{"title":"changed"}','image/jpeg',12,repeat('a',64));raise exception 'Changed intent allowed';exception when insufficient_privilege then null;end;
 begin perform public.r10_begin_media(a,gen_random_uuid(),'meetup',p,'text/html',12,repeat('a',64));raise exception 'Invalid MIME allowed';exception when invalid_parameter_value then null;end;
 begin perform public.r10_begin_media(a,gen_random_uuid(),'meetup',p,'image/jpeg',6000000,repeat('a',64));raise exception 'Oversize allowed';exception when invalid_parameter_value then null;end;
 insert into storage.objects(bucket_id,name,owner_id,metadata) values(i->>'bucket',i->>'path',a::text,'{"mimetype":"image/jpeg","size":12}');
 perform public.test_d13_fixture_attest(id);
 url:='https://example.test/storage/v1/object/public/vibe-media/'||(i->>'path');
 begin
  perform public.r10_finalize_media(a,id,'https://wrong.example/storage/v1/object/public/vibe-media/'||(i->>'path'));
  raise exception 'Untrusted image origin accepted';
 exception when invalid_parameter_value then null;end;
 assert public.r10_media_status(a,id)->>'state'='staged';
 r:=public.r10_finalize_media(a,id,url);assert r->>'id'=id::text;
 assert public.r10_finalize_media(a,id,url)=r;
 assert (select count(*) from public.place_meetups m where m.id=(r->>'id')::uuid)=1;
 assert public.r10_claim_media_cleanup(a,id)->>'state'='attached';
 delete from storage.objects where bucket_id=i->>'bucket' and name=i->>'path';
 assert exists(select 1 from storage.objects where bucket_id=i->>'bucket' and name=i->>'path'),'Attached image was deleted';
end $$;
do $$ declare a uuid:=auth.uid(); id uuid:='a1010000-0000-4000-8000-000000000012'; i jsonb;
begin
 i:=public.r10_begin_media(a,id,'guardian','{"profile_id":"invalid","guardian_type":"local"}','image/jpeg',12,repeat('b',64));
 insert into storage.objects(bucket_id,name,owner_id,metadata) values(i->>'bucket',i->>'path',a::text,'{"mimetype":"image/jpeg","size":12}');
 assert public.r10_claim_media_cleanup(a,id)->>'state'='cleaning';
 begin perform public.r10_finalize_media(a,id,null);raise exception 'Claimed asset attached';exception when invalid_parameter_value then null;end;
 assert not public.r10_finish_media_cleanup(a,id);
 delete from storage.objects where bucket_id=i->>'bucket' and name=i->>'path';
 assert public.r10_finish_media_cleanup(a,id);
 assert public.r10_finish_media_cleanup(a,id);
 i:=public.r10_begin_media(a,'a1010000-0000-4000-8000-000000000013','guardian','{"profile_id":"invalid"}','image/jpeg',12,repeat('b',64));
 assert public.r10_claim_media_cleanup(a,(i->>'id')::uuid)->>'state'='cleaning';
 assert public.r10_finish_media_cleanup(a,(i->>'id')::uuid);
 begin insert into storage.objects(bucket_id,name,owner_id,metadata) values(i->>'bucket',i->>'path',a::text,'{"mimetype":"image/jpeg","size":12}');raise exception 'Cleaned intent uploaded';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='a1010000-0000-4000-8000-000000000002';
do $$ begin
 assert public.r10_media_status(auth.uid(),'a1010000-0000-4000-8000-000000000011') is null;
 assert public.r10_claim_media_cleanup(auth.uid(),'a1010000-0000-4000-8000-000000000011') is null;
 begin perform public.r10_finalize_media(auth.uid(),'a1010000-0000-4000-8000-000000000011',null);raise exception 'Stranger finalized';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 assert not has_table_privilege('authenticated','private.r10_media_intents','select');
 assert not has_function_privilege('anon','public.r10_finalize_media(uuid,uuid,text)','execute');
end $$;
set local request.jwt.claim.sub='';
rollback;
