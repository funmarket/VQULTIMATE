\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
 ('aaaaaaaa-0000-4000-8000-000000000071','{"handle":"r03a","display_name":"R03 A"}'),
 ('aaaaaaaa-0000-4000-8000-000000000072','{"handle":"r03b","display_name":"R03 B"}'),
 ('aaaaaaaa-0000-4000-8000-000000000073','{"handle":"r03c","display_name":"R03 C"}');
insert into public.account_safety(auth_user_id,adult_confirmed_at)
values ('aaaaaaaa-0000-4000-8000-000000000071',now()),('aaaaaaaa-0000-4000-8000-000000000072',now()),('aaaaaaaa-0000-4000-8000-000000000073',now())
on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000071',true);
insert into public.handshakes(id,user_id,guardian_id,action_type,status,issued_at,expires_at)
values ('r03_stamp','usr_aaaaaaaa-0000-4000-8000-000000000071','usr_aaaaaaaa-0000-4000-8000-000000000072','handshake','pending','2000-01-01','2000-01-02');
do $$ begin
 assert (select issued_at > now()-interval '1 minute' and expires_at=issued_at+interval '7 days' from public.handshakes where id='r03_stamp'), 'client-controlled Handshake timestamps';
end $$;
-- Newer pending/declined data must not erase a prior accepted proof.
reset role;
select set_config('request.jwt.claim.sub','',true);
insert into public.profiles(id,handle,display_name) values ('r03legacyb','r03legacyb','R03 Legacy B');
insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs)
 values ('aaaaaaaa-0000-4000-8000-000000000072','r03legacyb','r03legacyb','test','[]');
insert into public.handshakes(id,user_id,guardian_id,action_type,status,issued_at,expires_at)
 values ('r03_old','usr_aaaaaaaa-0000-4000-8000-000000000071','r03legacyb','handshake','active','2000-01-01','2000-01-02');
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000071',true);
do $$ declare s jsonb;r jsonb;begin
 s:=public.rpc_handshake_pair(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000071','usr_aaaaaaaa-0000-4000-8000-000000000072');
 assert s->>'status'='accepted' and (s->>'eligible')::boolean and s->'pending'->>'id'='r03_stamp','prior proof masked';
 r:=public.rpc_handshake_request(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000071','r03legacyb','r03_retry');
 assert r->>'id'='r03_old','new duplicate request';
 begin
  perform public.rpc_handshake_pair('aaaaaaaa-0000-4000-8000-000000000072', 'r03legacyb','usr_aaaaaaaa-0000-4000-8000-000000000071');
  raise exception 'spoofed actor allowed';
 exception when insufficient_privilege then null;end;
 assert public.rpc_handshake_decide(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000071','r03_stamp',true) is null,'requester answered';
 r:=public.rpc_guardian_review_submit(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000071','r03legacyb','r03_review',5,'real review');
 assert r->>'handshake_id'='r03_old','historical proof not stamped';
 assert public.rpc_guardian_reviewed(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000071','usr_aaaaaaaa-0000-4000-8000-000000000072'),'legacy target duplicate not seen';
 begin
 perform public.rpc_guardian_review_submit(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000071','usr_aaaaaaaa-0000-4000-8000-000000000072','r03_duplicate',4,'repeat');
 raise exception 'duplicate allowed';
 exception when insufficient_privilege or unique_violation then null;end;
 begin
 perform public.rpc_handshake_request(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000071','missing-person','r03_fake');
 raise exception 'nonexistent recipient allowed';
 exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000072',true);
do $$ declare r jsonb;begin
 r:=public.rpc_handshake_decide(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000072','r03_stamp',true);
 assert r->>'status'='active','recipient not immediately accepted';
 assert public.rpc_handshake_decide(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000072','r03_stamp',false) is null,'final state changed';
 assert public.rpc_handshake_decide(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000072','r03_stamp',true)->>'status'='active','same decision retry not idempotent';
 r:=public.rpc_guardian_review_submit(auth.uid(),'r03legacyb','usr_aaaaaaaa-0000-4000-8000-000000000071','r03_reverse_review',4,'opposite side');
 assert r->>'user_id'='r03legacyb','linked author not stamped';
end $$;
reset role;
do $$ begin assert (select expires_at from public.handshakes where id='r03_old')='2000-01-02'::timestamptz,'historical deadline rewritten';end $$;
-- Legacy uppercase UUID spellings are still the same reviewer and subject.
select set_config('request.jwt.claim.sub','',true);
insert into public.guardian_reviews(id,user_id,guardian_id,user_name,rating,comment) values
 ('r03_legacy_review','usr_AAAAAAAA-0000-4000-8000-000000000073','usr_AAAAAAAA-0000-4000-8000-000000000072','Historical C',5,'legacy');
insert into public.handshakes(id,user_id,guardian_id,action_type,status) values
 ('r03_c_handshake','usr_aaaaaaaa-0000-4000-8000-000000000073','r03legacyb','handshake','active');
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000073',true);
do $$ begin
 assert public.rpc_guardian_reviewed(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000073','r03legacyb'),'canonical historical review not detected';
 begin perform public.rpc_guardian_review_submit(auth.uid(),'usr_aaaaaaaa-0000-4000-8000-000000000073','r03legacyb','r03_upper_duplicate',5,'duplicate');
 raise exception 'canonical duplicate allowed';
 exception when insufficient_privilege or unique_violation then null;end;
end $$;
rollback;
select 'R03 SERVER TIMESTAMPS PASSED';
