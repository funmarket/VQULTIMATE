-- Populated pre-R05 fixture, no runtime or production data.
insert into auth.users(id,raw_user_meta_data) values
 ('a0506000-0000-4000-8000-000000000001','{"handle":"r05old1","display_name":"R05 old 1"}'),
 ('a0506000-0000-4000-8000-000000000002','{"handle":"r05old2","display_name":"R05 old 2"}'),
 ('a0506000-0000-4000-8000-000000000003','{"handle":"r05old3","display_name":"R05 old 3"}');
insert into public.profiles(id,handle,display_name) values ('r05_old_legacy','r05oldlegacy','Old alias');
insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs)
 values ('a0506000-0000-4000-8000-000000000002','r05_old_legacy','r05oldlegacy','test','[]');
insert into public.connection_pulls(id,sender_id,recipient_id,reason,status,created_at,updated_at) values
 ('r05_old_pass1','usr_a0506000-0000-4000-8000-000000000001','r05_old_legacy','old pass','passed','2026-01-01','2026-01-02'),
 ('r05_old_pass2','usr_a0506000-0000-4000-8000-000000000002','usr_a0506000-0000-4000-8000-000000000001','older pass','passed','2026-01-03','2026-01-04'),
 ('r05_old_pending','usr_a0506000-0000-4000-8000-000000000003','r05_old_legacy','old pending','pending','2026-01-05','2026-01-05'),
 ('r05_old_accepted','usr_a0506000-0000-4000-8000-000000000003','usr_a0506000-0000-4000-8000-000000000001','old accepted','accepted','2026-01-06','2026-01-07');
insert into public.confirmed_vibes(id,user_1_id,user_2_id,origin_pull_id,unlocked_at) values
 ('r05_old_vibe','usr_a0506000-0000-4000-8000-000000000003','usr_a0506000-0000-4000-8000-000000000001','r05_old_accepted','2026-01-07');
