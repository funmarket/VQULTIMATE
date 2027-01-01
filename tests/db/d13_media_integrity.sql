\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
('d1300000-0000-4000-8000-000000000001','{"handle":"d13owner"}'),
('d1300000-0000-4000-8000-000000000002','{"handle":"d13stranger"}');
insert into public.profiles(id,handle,display_name)
 select 'usr_'||id,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle' from auth.users where id::text like 'd1300000-%';
insert into public.account_safety(auth_user_id,adult_confirmed_at)
 select id,now() from auth.users where id::text like 'd1300000-%';
insert into public.places(id,name,lat,lng) values('d1300000-0000-4000-8000-000000000010','D13 venue',34.74,10.76);
set local role authenticated;
set local request.jwt.claim.sub='d1300000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"iss":"https://example.test/auth/v1"}';
do $$ declare p jsonb; a uuid:=auth.uid(); i jsonb; item uuid;
begin
 p:=jsonb_build_object('place_id','d1300000-0000-4000-8000-000000000010','place_title','D13 venue','host_name','d13owner','title','D13 actual bytes','description','','starts_at',now(),'expires_at',now()+interval '2 hours','max_capacity',4,'lat',34.74,'lng',10.76);
 foreach item in array array['d1300000-0000-4000-8000-000000000011'::uuid,'d1300000-0000-4000-8000-000000000012'::uuid,'d1300000-0000-4000-8000-000000000013'::uuid] loop
  i:=public.r10_begin_media(a,item,'meetup',p,'image/jpeg',12,repeat('a',64));
  insert into storage.objects(bucket_id,name,owner_id,metadata) values(i->>'bucket',i->>'path',a::text,'{"mimetype":"image/jpeg","size":12}');
 end loop;
 -- The metadata and browser-supplied digest alone must not authorize publication.
 begin
  perform public.r10_finalize_media(a,'d1300000-0000-4000-8000-000000000011','https://example.test/storage/v1/object/public/vibe-media/meetups/r10/'||a||'/d1300000-0000-4000-8000-000000000011.jpg');
  raise exception 'Unattested upload finalized';
 exception when invalid_parameter_value then null;end;
 assert not exists(select 1 from public.place_meetups where id='d1300000-0000-4000-8000-000000000011');
 begin perform public.d13_attest_media(a,'d1300000-0000-4000-8000-000000000011',gen_random_uuid(),repeat('a',64));raise exception 'User forged attestation';exception when insufficient_privilege then null;end;
 begin perform public.d13_claim_cleanup_batch();raise exception 'User invoked service cleanup';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local request.jwt.claim.sub='';
do $$ declare a uuid:='d1300000-0000-4000-8000-000000000001'; item uuid:='d1300000-0000-4000-8000-000000000011'; obj uuid; c jsonb;
begin
 c:=public.d13_verification_candidate(a,item);
 obj:=(c->>'object_id')::uuid;
 assert c->>'status'='staged' and obj is not null;
 assert public.d13_verification_candidate('d1300000-0000-4000-8000-000000000002',item) is null;
 assert not public.d13_attest_media(a,item,obj,repeat('b',64));
 assert not public.d13_attest_media(a,item,gen_random_uuid(),repeat('a',64));
 assert public.d13_attest_media(a,item,obj,repeat('a',64));
end $$;
-- An alternative URL field/query suffix cannot share an unfinished managed object.
do $$ declare c jsonb;begin
 c:=public.d13_verification_candidate('d1300000-0000-4000-8000-000000000001','d1300000-0000-4000-8000-000000000013');
 begin
  insert into public.vibe_posts(id,user_id,username,caption,selfie_url)
  values('d13-staged-ref','usr_d1300000-0000-4000-8000-000000000001','d13owner','Staged reference',
   'https://example.test/storage/v1/object/public/vibe-media/'||(c->>'path')||'?download=1');
  raise exception 'Unattached managed object reused';
 exception when invalid_parameter_value then null;end;
end $$;
-- A legitimate attestation still cannot authorize a different Storage object.
do $$ declare item uuid:='d1300000-0000-4000-8000-000000000012'; a uuid:='d1300000-0000-4000-8000-000000000001'; c jsonb;begin
 c:=public.d13_verification_candidate(a,item);
 assert public.d13_attest_media(a,item,(c->>'object_id')::uuid,repeat('a',64));
 -- Privileged simulation of replacement identity, not a supported user write.
 update storage.objects set id=gen_random_uuid() where name=c->>'path' and bucket_id=c->>'bucket';
end $$;
set local role authenticated;
set local request.jwt.claim.sub='d1300000-0000-4000-8000-000000000001';
do $$ declare a uuid:=auth.uid(); id uuid:='d1300000-0000-4000-8000-000000000011'; item uuid:='d1300000-0000-4000-8000-000000000012'; r jsonb;
begin
 r:=public.r10_finalize_media(a,id,'https://example.test/storage/v1/object/public/vibe-media/meetups/r10/'||a||'/'||id||'.jpg');
 assert r->>'id'=id::text;
 assert public.r10_finalize_media(a,id,'https://example.test/storage/v1/object/public/vibe-media/meetups/r10/'||a||'/'||id||'.jpg')=r;
 begin perform public.r10_finalize_media(a,item,'https://example.test/storage/v1/object/public/vibe-media/meetups/r10/'||a||'/'||item||'.jpg');raise exception 'Replacement object finalized';exception when invalid_parameter_value then null;end;
end $$;
reset role;
set local request.jwt.claim.sub='';
-- Existing attached object is legitimately reusable.
insert into public.vibe_posts(id,user_id,username,caption,selfie_url)
 values('d13-attached-ref','usr_d1300000-0000-4000-8000-000000000001','d13owner','Attached reference',
 'https://example.test/storage/v1/object/public/vibe-media/meetups/r10/d1300000-0000-4000-8000-000000000001/d1300000-0000-4000-8000-000000000011.jpg?download=1');
do $$ begin
 assert private.r10_referenced('vibe-media','meetups/r10/d1300000-0000-4000-8000-000000000001/d1300000-0000-4000-8000-000000000011.jpg');
end $$;
update private.r10_media_intents set created_at=clock_timestamp()-interval '25 hours' where id::text like 'd1300000-%';
do $$ declare c record;
begin
 assert not has_function_privilege('authenticated','public.d13_verification_candidate(uuid,uuid)','EXECUTE');
 assert not has_function_privilege('anon','public.d13_attest_media(uuid,uuid,uuid,text)','EXECUTE');
 assert not has_function_privilege('authenticated','public.d13_finish_cleanup(uuid)','EXECUTE');
 assert has_function_privilege('service_role','public.d13_claim_cleanup_batch()','EXECUTE');
 assert exists(select 1 from public.d13_claim_cleanup_batch() where intent_id='d1300000-0000-4000-8000-000000000013');
 assert (select state from private.r10_media_intents where id='d1300000-0000-4000-8000-000000000011')='attached';
 assert not exists(select 1 from public.d13_claim_cleanup_batch() where intent_id::text like 'd1300000-%'),'Cleanup backoff failed to fence immediate retries';
 assert not public.d13_finish_cleanup('d1300000-0000-4000-8000-000000000013'),'Still-present Storage object marked cleaned';
end $$;
-- This DELETE models successful Storage API deletion in SQL-only fixtures, not production behavior.
delete from storage.objects where name like '%/d1300000-0000-4000-8000-000000000013.jpg';
do $$ begin
 assert public.d13_finish_cleanup('d1300000-0000-4000-8000-000000000013');
 assert not public.d13_finish_cleanup('d1300000-0000-4000-8000-000000000011');
end $$;
rollback;
