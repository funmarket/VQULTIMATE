begin;
insert into auth.users(id,raw_user_meta_data) values
 ('a0300000-0000-4000-8000-000000000001','{"handle":"r01ma","display_name":"R01 A"}'),
 ('a0300000-0000-4000-8000-000000000002','{"handle":"r01mb","display_name":"R01 B"}');
insert into public.drift_rooms(id,name,description,color) values ('r01-media','Media','test','teal');
set local role authenticated;
select set_config('request.jwt.claim.sub','a0300000-0000-4000-8000-000000000001',true);
select public.rpc_confirm_adult('1990-01-01');
insert into public.drift_aliases(room_id,user_id,handle) values ('r01-media','usr_a0300000-0000-4000-8000-000000000001','@r01ma');
insert into storage.objects(bucket_id,name,owner_id,metadata) values('drift-private-media','a0300000-0000-4000-8000-0000000000aa.jpg','a0300000-0000-4000-8000-000000000001','{"mimetype":"image/jpeg","size":42}');
select public.rpc_drift_write('message','{"room_id":"r01-media","media_url":"drift-private:a0300000-0000-4000-8000-0000000000aa.jpg","media_type":"photo"}');
select set_config('request.jwt.claim.sub','a0300000-0000-4000-8000-000000000002',true);
select public.rpc_confirm_adult('1990-01-01');
insert into public.drift_aliases(room_id,user_id,handle) values ('r01-media','usr_a0300000-0000-4000-8000-000000000002','@r01mb');
do $$ begin
  assert (select count(*) from storage.objects where bucket_id='drift-private-media')=0;
  assert cardinality(public.rpc_drift_media_paths(array['a0300000-0000-4000-8000-0000000000aa.jpg']))=1;
  begin perform public.rpc_drift_write('message','{"room_id":"r01-media","media_url":"drift-private:a0300000-0000-4000-8000-0000000000aa.jpg","media_type":"photo"}'); raise exception 'foreign attachment allowed'; exception when insufficient_privilege then null; end;
  perform public.rpc_set_block(public.rpc_drift_read('messages','r01-media')->0->>'sender_user_id','block','@r01ma');
  assert cardinality(public.rpc_drift_media_paths(array['a0300000-0000-4000-8000-0000000000aa.jpg']))=0;
end $$;
reset role;
do $$ begin assert not (select public from storage.buckets where id='drift-private-media'); end $$;
rollback;
