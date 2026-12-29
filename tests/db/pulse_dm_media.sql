-- Real PostgreSQL RLS/trigger tests using the disposable storage metadata stub.
\set ON_ERROR_STOP on
begin;
create function pg_temp.dm_login(u text) returns void language sql as
  $$ select set_config('request.jwt.claim.sub',repeat(u,8)||'-'||repeat(u,4)||'-'||repeat(u,4)||'-'||repeat(u,4)||'-'||repeat(u,12),false) $$;
create function pg_temp.refused(q text) returns void language plpgsql as $$
declare n bigint;
begin
  begin execute q; get diagnostics n = row_count;
  exception when insufficient_privilege or invalid_parameter_value or unique_violation then return; end;
  if n<>0 then raise exception 'Unexpectedly allowed: %',q; end if;
end $$;
-- Use new accounts, to isolate existing DM requests and block tests.
insert into auth.users(id,raw_user_meta_data) values
 ('77777777-7777-7777-7777-777777777777','{"handle":"dmmedia7","display_name":"Media Seven"}'),
 ('88888888-8888-8888-8888-888888888888','{"handle":"dmmedia8","display_name":"Media Eight"}'),
 ('99999999-9999-9999-9999-999999999999','{"handle":"dmmedia9","display_name":"Media Nine"}'),
 ('66666666-6666-6666-6666-666666666666','{"handle":"dmmedia6","display_name":"Media Moderator"}')
on conflict do nothing;
insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason)
 values ('66666666-6666-6666-6666-666666666666','usr_66666666-6666-6666-6666-666666666666','platform_admin','isolated DM media test');
set role authenticated;
select pg_temp.dm_login('7'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.dm_login('8'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.dm_login('9'); select public.rpc_confirm_adult('1990-01-01');
select pg_temp.dm_login('7');
do $$ declare p text; begin
  p := public.rpc_dm_attachment_path('usr_88888888-8888-8888-8888-888888888888','dm_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','image/png');
  assert p='77777777-7777-7777-7777-777777777777/88888888-8888-8888-8888-888888888888/dm_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png';
  insert into storage.objects(bucket_id,name,owner_id,metadata) values ('pulse-dm-media',p,auth.uid()::text,'{"mimetype":"image/png","size":12345}');
end $$;
select pg_temp.dm_login('8');
do $$ begin assert not exists(select 1 from storage.objects where bucket_id='pulse-dm-media'), 'recipient read before message exists'; end $$;
select pg_temp.dm_login('7');
-- Forged message id/path and non-existing storage cannot produce a stored attachment.
select pg_temp.refused($$insert into public.direct_messages(id,sender_id,recipient_id,content,attachment)
  values ('dm_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','usr_77777777-7777-7777-7777-777777777777','usr_88888888-8888-8888-8888-888888888888','Photo',
  '{"path":"77777777-7777-7777-7777-777777777777/88888888-8888-8888-8888-888888888888/dm_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png","mime":"image/png","name":"photo.png"}')$$);
insert into public.direct_messages(id,sender_id,recipient_id,content,attachment)
values ('dm_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','usr_77777777-7777-7777-7777-777777777777','usr_88888888-8888-8888-8888-888888888888','Photo',
 '{"path":"77777777-7777-7777-7777-777777777777/88888888-8888-8888-8888-888888888888/dm_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png","mime":"image/png","name":"photo.png","size":1}');
do $$ begin
  assert (select attachment->>'size' from public.direct_messages where id='dm_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')='12345', 'spoofed size';
  assert (public.rpc_dm_pair_state('usr_88888888-8888-8888-8888-888888888888')->>'state')='request_sent','media bypassed request';
end $$;
select pg_temp.refused($$delete from storage.objects where bucket_id='pulse-dm-media'$$);
select pg_temp.refused($$insert into public.direct_messages(id,sender_id,recipient_id,content) values ('dm-media-second','usr_77777777-7777-7777-7777-777777777777','usr_88888888-8888-8888-8888-888888888888','second')$$);
select pg_temp.dm_login('9');
do $$ begin assert not exists(select 1 from storage.objects where bucket_id='pulse-dm-media'),'unrelated user read private media'; end $$;
select pg_temp.dm_login('8');
do $$ begin assert (select count(*) from storage.objects where bucket_id='pulse-dm-media')=1,'recipient missing saved media'; end $$;
-- Voice reply accepts the original request rather than opening a second conversation.
do $$ declare p text; begin
  p := public.rpc_dm_attachment_path('usr_77777777-7777-7777-7777-777777777777','dm_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','audio/webm');
  insert into storage.objects(bucket_id,name,owner_id,metadata) values ('pulse-dm-media',p,auth.uid()::text,'{"mimetype":"audio/webm","size":5000}');
  insert into public.direct_messages(id,sender_id,recipient_id,content,attachment)
  values ('dm_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','usr_88888888-8888-8888-8888-888888888888','usr_77777777-7777-7777-7777-777777777777','Voice message',
    jsonb_build_object('path',p,'mime','audio/webm','name','voice.webm'));
  assert (public.rpc_dm_pair_state('usr_77777777-7777-7777-7777-777777777777')->>'state')='open','media reply did not accept';
end $$;
-- The inbox is per conversation, and the thread cursor never exposes another pair.
select pg_temp.dm_login('7');
insert into public.direct_messages(id,sender_id,recipient_id,content,created_at)
 values ('dm-media-third','usr_77777777-7777-7777-7777-777777777777','usr_99999999-9999-9999-9999-999999999999','hello','1900-01-01');
do $$ declare newest jsonb; older jsonb; begin
  assert (select count(*) from public.rpc_dm_inbox())=2,'one row per conversation';
  select value into newest from public.rpc_dm_inbox() as t(value) limit 1;
  assert newest->>'partner_id'='usr_99999999-9999-9999-9999-999999999999', 'newest conversation not first';
  assert (newest->>'created_at')::timestamptz > '2020-01-01'::timestamptz,'client timestamp was trusted';
  select value into newest from public.rpc_dm_thread_page('usr_88888888-8888-8888-8888-888888888888',null,null,1) as t(value);
  assert newest->>'id'='dm_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','thread ordering wrong';
  select value into older from public.rpc_dm_thread_page('usr_88888888-8888-8888-8888-888888888888',(newest->>'created_at')::timestamptz,newest->>'id',1) as t(value);
  assert older->>'id'='dm_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','thread cursor lost history';
end $$;
select pg_temp.dm_login('9');
do $$ begin assert (select count(*) from public.rpc_dm_thread_page('usr_88888888-8888-8888-8888-888888888888'))=0,'unrelated pair history exposed'; end $$;
select pg_temp.dm_login('7');
select public.rpc_report('direct_message','dm_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','spam','test attachment');
reset role;
do $$ begin assert exists(select 1 from public.reports where subject_id='dm_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' and evidence->'attachment'->>'mime'='audio/webm'),'reported media evidence missing'; end $$;
select pg_temp.dm_login('6');
set role authenticated;
do $$ begin
  assert exists(select 1 from storage.objects where bucket_id='pulse-dm-media' and name like '%dm_bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.webm'), 'reported attachment hidden from moderator';
  assert not exists(select 1 from storage.objects where bucket_id='pulse-dm-media' and name like '%dm_aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png'), 'unreported attachment visible to moderator';
end $$;
reset role;
set role anon;
select set_config('request.jwt.claim.sub','',false);
do $$ begin assert not exists(select 1 from storage.objects where bucket_id='pulse-dm-media'),'anon read private media'; end $$;
reset role;
do $$ begin
  assert (select count(*) from public.vq_account_files('77777777-7777-7777-7777-777777777777') where bucket_id='pulse-dm-media')=2,'account erasure missing received attachment';
  assert (select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename in ('direct_messages','dm_requests'))=2,'DM publication missing';
end $$;
rollback;
select 'PULSE DM MEDIA PASSED';
