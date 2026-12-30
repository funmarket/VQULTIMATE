begin;
do $$ begin
 assert not (select public from storage.buckets where id='drift_media');
 assert (select count(*) from storage.objects where bucket_id='drift_media' and name like 'drift_uploads/photo_123_%')=2;
 assert (select count(*) from information_schema.columns where table_schema='public' and table_name='drift_read_signals')=2;
 assert exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='drift_read_signals');
end $$;
select set_config('request.jwt.claim.sub','',true);
set local role anon;
do $$ begin
 assert public.rpc_share_legacy_media_paths(array['drift_uploads/photo_123_share.jpg','drift_uploads/photo_123_drift.jpg'])=array['drift_uploads/photo_123_share.jpg'];
 begin perform public.rpc_drift_legacy_media_paths(array['drift_uploads/photo_123_drift.jpg']); raise exception 'anon Drift signer allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0500000-0000-4000-8000-000000000002',true);
select public.rpc_confirm_adult('1990-01-01');
do $$ declare a jsonb; b jsonb; reply jsonb; ref text; thread uuid; bottle uuid; begin
 a:=public.rpc_drift_read('messages','r01-legacy-a')->0;
 b:=public.rpc_drift_read('messages','r01-legacy-b')->0;
 assert a->>'media_url'='drift-legacy:drift_uploads/photo_123_drift.jpg';
 assert a->>'sender_user_id'<>b->>'sender_user_id';
 assert cardinality(public.rpc_drift_legacy_media_paths(array['drift_uploads/photo_123_drift.jpg']))=1;
 assert cardinality(public.rpc_share_legacy_media_paths(array['drift_uploads/photo_123_drift.jpg']))=0;
 ref:=a->>'sender_user_id';
 begin perform public.rpc_open_drift_thread('r01-legacy-b',ref,'@pickerb','@legb'); raise exception 'cross-room reference accepted'; exception when insufficient_privilege then null; end;
 thread:=(public.rpc_open_drift_thread('r01-legacy-a',ref,'@picker','@lega')->>'id')::uuid;
 assert exists(select 1 from public.drift_read_signals where scope='thread:'||thread);
 perform set_config('r01.hardening.thread',thread::text,true);
 assert (public.rpc_drift_read('threads',null,thread)->0->>'user_1_id')='self';
 perform public.rpc_drift_write('reaction',jsonb_build_object('message_id',a->>'id','emoji','👍','alias_handle','@spoofed'));
 perform public.rpc_report('drift_message',a->>'id','spam','test');
 reply:=public.rpc_drift_write('message',jsonb_build_object('room_id','r01-legacy-a','content','reply','reply_to_id',a->>'id'));
 assert reply->>'sender_user_id'='self';
 perform set_config('request.jwt.claim.sub','a0500000-0000-4000-8000-000000000001',true);
 perform public.rpc_confirm_adult('1990-01-01');
 perform public.rpc_drift_write('reaction',jsonb_build_object('message_id',reply->>'id','emoji','👍','alias_handle','@spoofed'));
 perform set_config('request.jwt.claim.sub','a0500000-0000-4000-8000-000000000002',true);
 assert (select item->'reactions'->>'👍' from jsonb_array_elements(public.rpc_drift_read('messages','r01-legacy-a')) item where item->>'id'=reply->>'id')='1';


 begin perform public.rpc_drift_write('presence','{"room_id":"r01-legacy-a","expected_actor":"usr_a0500000-0000-4000-8000-000000000001"}'); raise exception 'stale account mutation allowed'; exception when insufficient_privilege then null; end;
 bottle:=(public.rpc_drift_read('bottles')->0->>'id')::uuid;
 assert not (public.rpc_pickup_drift_bottle(bottle,'@spoofed')->>'success')::boolean;
 perform public.rpc_set_block(ref,'mute','@lega');
 assert (select blocked_key from public.rpc_hidden_people())<>ref;
 assert cardinality(public.rpc_drift_legacy_media_paths(array['drift_uploads/photo_123_drift.jpg']))=0;
 assert (select item->>'reply_to_handle' from jsonb_array_elements(public.rpc_drift_read('messages','r01-legacy-a')) item where item->>'id'=reply->>'id') is null;
 assert (select item->'reactions' from jsonb_array_elements(public.rpc_drift_read('messages','r01-legacy-a')) item where item->>'id'=reply->>'id')='{}'::jsonb;
 assert cardinality(public.rpc_share_legacy_media_paths(array['drift_uploads/photo_123_share.jpg']))=0;
 assert not (public.rpc_pickup_drift_bottle(bottle,'@picker')->>'success')::boolean;
 perform public.rpc_set_block((select blocked_key from public.rpc_hidden_people()),null,'');
 assert cardinality(public.rpc_drift_legacy_media_paths(array['drift_uploads/photo_123_drift.jpg']))=1;
 assert (public.rpc_pickup_drift_bottle(bottle,'@picker')->>'thread_id')::uuid=thread;
end $$;
select set_config('request.jwt.claim.sub','a0500000-0000-4000-8000-000000000003',true);
do $$ begin
 assert not exists(select 1 from public.drift_read_signals where scope='thread:'||current_setting('r01.hardening.thread'));
end $$;
reset role;
select set_config('request.jwt.claim.sub','',true);
-- Mixed historical participant ids still produce the canonical D17 match exactly once.
insert into public.drift_private_threads(room_id,user_1_id,alias_1_handle,user_2_id,alias_2_handle,pair_low,pair_high)
values('r01-legacy-a','a0500000-0000-4000-8000-000000000001','@mixeda','usr_a0500000-0000-4000-8000-000000000003','@mixedc',
'a0500000-0000-4000-8000-000000000001','a0500000-0000-4000-8000-000000000003');
select set_config('r01.mixed',(select id::text from public.drift_private_threads where pair_high='a0500000-0000-4000-8000-000000000003'),true);
set local role authenticated;
select set_config('request.jwt.claim.sub','a0500000-0000-4000-8000-000000000001',true);
do $$ begin assert not (public.rpc_request_drift_reveal(current_setting('r01.mixed')::uuid)->>'mutual')::boolean; end $$;
select set_config('request.jwt.claim.sub','a0500000-0000-4000-8000-000000000003',true);
select public.rpc_confirm_adult('1990-01-01');
do $$ begin
 assert (public.rpc_request_drift_reveal(current_setting('r01.mixed')::uuid)->>'mutual')::boolean;
 assert (public.rpc_request_drift_reveal(current_setting('r01.mixed')::uuid)->>'mutual')::boolean;
end $$;
reset role;
do $$ begin
 assert (select count(*) from public.confirmed_vibes where least(user_1_id,user_2_id)='usr_a0500000-0000-4000-8000-000000000001' and greatest(user_1_id,user_2_id)='usr_a0500000-0000-4000-8000-000000000003')=1;
end $$;
rollback;
