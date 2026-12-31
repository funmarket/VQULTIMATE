-- R05 B06: real authenticated clients against the released schema.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
 ('a0505000-0000-4000-8000-000000000001','{"handle":"r05alice","display_name":"R05 Alice"}'),
 ('a0505000-0000-4000-8000-000000000002','{"handle":"r05bob","display_name":"R05 Bob"}'),
 ('a0505000-0000-4000-8000-000000000003','{"handle":"r05carl","display_name":"R05 Carl"}');
insert into public.profiles(id,handle,display_name) values
 ('r05_legacy_b','r05legacyb','Legacy Bob'),
 ('a0505000-0000-4000-8000-000000000001','r05rawa','Raw Alice');
insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs)
 values ('a0505000-0000-4000-8000-000000000002','r05_legacy_b','r05legacyb','test','[]');
insert into public.account_safety(auth_user_id,adult_confirmed_at)
 select id,now() from auth.users where id::text like 'a0505000-%'
 on conflict (auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
set local role authenticated;
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000001';
insert into public.connection_pulls(id,sender_id,recipient_id,reason) values
 ('r05_first','usr_a0505000-0000-4000-8000-000000000001','r05_legacy_b','original reason');
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000002';
do $$ begin
 insert into public.connection_pulls(id,sender_id,recipient_id) values
 ('r05_reverse','usr_a0505000-0000-4000-8000-000000000002','a0505000-0000-4000-8000-000000000001');
 raise exception 'R05 BUG: reverse identity forms created another pending Pull';
exception when unique_violation then null;end $$;
select public.rpc_respond_connection_pull('r05_first',true);
select public.rpc_respond_connection_pull('r05_first',true);
do $$ begin
 assert (select count(*) from public.confirmed_vibes where origin_pull_id='r05_first')=1,'retry did not retain one Vibe';
 assert public.vq_has_confirmed_vibe('usr_a0505000-0000-4000-8000-000000000001'),'recipient cannot read Vibe across identities';
end $$;
set local request.jwt.claim.sub = 'a0505000-0000-4000-8000-000000000001';
do $$ begin
 assert public.vq_has_confirmed_vibe('usr_a0505000-0000-4000-8000-000000000002'),'sender cannot read Vibe across identities';
 assert (select reason from public.connection_pulls where id='r05_first')='original reason','directed metadata lost';
end $$;
rollback;
\echo R05 BASELINE REGRESSION PASSED
