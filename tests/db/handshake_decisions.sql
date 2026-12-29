-- H3: preserve the existing request, review, and history contracts.
\set ON_ERROR_STOP on
begin;

-- Use independent accounts instead of altering existing review fixtures.
insert into auth.users(id, raw_user_meta_data) values
 ('aaaaaaaa-0000-4000-8000-000000000031', '{"handle":"h3a","display_name":"H3 A"}'),
 ('aaaaaaaa-0000-4000-8000-000000000032', '{"handle":"h3b","display_name":"H3 B"}'),
 ('aaaaaaaa-0000-4000-8000-000000000033', '{"handle":"h3c","display_name":"H3 C"}');
insert into public.account_safety(auth_user_id, adult_confirmed_at)
select id, now() from auth.users where id::text like 'aaaaaaaa-0000-4000-8000-00000000003%'
on conflict (auth_user_id) do update set adult_confirmed_at = excluded.adult_confirmed_at;

-- Existing linked profile ids and auth ids belong to the same person.
insert into public.profiles(id, handle, display_name) values ('h3_old_b','h3oldb','H3 B');
insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs)
values ('aaaaaaaa-0000-4000-8000-000000000032','h3_old_b','h3oldb','test','[]');

create function pg_temp.login_h3(p_id text) returns void language sql as
$$ select set_config('request.jwt.claim.sub',p_id,true) $$;
create function pg_temp.expect_rows(q text, expected bigint) returns void language plpgsql as $$
declare n bigint;
begin
  execute q;
  get diagnostics n = row_count;
  if n <> expected then raise exception 'Expected % affected rows, got %: %', expected,n,q; end if;
end $$;
create function pg_temp.expect_duplicate(q text) returns void language plpgsql as $$
begin
  begin
    execute q;
  exception when unique_violation then return;
  end;
  raise exception 'Duplicate pending Handshake was accepted: %', q;
end $$;

set local role authenticated;
select pg_temp.login_h3('aaaaaaaa-0000-4000-8000-000000000031');
select pg_temp.expect_rows($$insert into public.handshakes(id,user_id,guardian_id,action_type,status,expires_at)
 values ('h3_accept','usr_aaaaaaaa-0000-4000-8000-000000000031','usr_aaaaaaaa-0000-4000-8000-000000000032','handshake','pending',now() - interval '1 day')$$,1);
select pg_temp.expect_rows($$update public.handshakes set status='active' where id='h3_accept'$$,0);

select pg_temp.login_h3('aaaaaaaa-0000-4000-8000-000000000032');
select pg_temp.expect_rows($$update public.handshakes set status='active' where id='h3_accept'$$,1);
-- An accepted Handshake is final, even for the recipient. The existing stored
-- deadline is not a new acceptance/review gate.
select pg_temp.expect_rows($$update public.handshakes set status='declined' where id='h3_accept'$$,0);

select pg_temp.login_h3('aaaaaaaa-0000-4000-8000-000000000031');
select pg_temp.expect_rows($$insert into public.handshakes(id,user_id,guardian_id,action_type,status)
 values ('h3_decline','usr_aaaaaaaa-0000-4000-8000-000000000031','usr_aaaaaaaa-0000-4000-8000-000000000033','handshake','pending')$$,1);
select pg_temp.login_h3('aaaaaaaa-0000-4000-8000-000000000033');
select pg_temp.expect_rows($$update public.handshakes set status='declined' where id='h3_decline'$$,1);
select pg_temp.expect_rows($$update public.handshakes set status='active' where id='h3_decline'$$,0);

-- A new request after a terminal decision remains possible at the database level.
select pg_temp.login_h3('aaaaaaaa-0000-4000-8000-000000000031');
select pg_temp.expect_rows($$insert into public.handshakes(id,user_id,guardian_id,action_type,status)
 values ('h3_pending','usr_aaaaaaaa-0000-4000-8000-000000000031','usr_aaaaaaaa-0000-4000-8000-000000000033','handshake','pending')$$,1);
select pg_temp.expect_duplicate($$insert into public.handshakes(id,user_id,guardian_id,action_type,status)
 values ('h3_same','usr_aaaaaaaa-0000-4000-8000-000000000031','usr_aaaaaaaa-0000-4000-8000-000000000033','handshake','pending')$$);
select pg_temp.login_h3('aaaaaaaa-0000-4000-8000-000000000033');
select pg_temp.expect_duplicate($$insert into public.handshakes(id,user_id,guardian_id,action_type,status)
 values ('h3_reverse','usr_aaaaaaaa-0000-4000-8000-000000000033','usr_aaaaaaaa-0000-4000-8000-000000000031','handshake','pending')$$);
-- An unrelated account cannot decide or read the request.
select pg_temp.login_h3('aaaaaaaa-0000-4000-8000-000000000032');
select pg_temp.expect_rows($$update public.handshakes set status='active' where id='h3_pending'$$,0);
do $$ begin assert not exists(select 1 from public.handshakes where id='h3_pending'), 'unrelated read'; end $$;

-- Alternative id forms still represent the same pair.
select pg_temp.login_h3('aaaaaaaa-0000-4000-8000-000000000031');
select pg_temp.expect_rows($$insert into public.handshakes(id,user_id,guardian_id,action_type,status)
 values ('h3_alias','usr_aaaaaaaa-0000-4000-8000-000000000031','h3_old_b','handshake','pending')$$,1);
select pg_temp.expect_duplicate($$insert into public.handshakes(id,user_id,guardian_id,action_type,status)
 values ('h3_alias_dup','aaaaaaaa-0000-4000-8000-000000000031','usr_aaaaaaaa-0000-4000-8000-000000000032','handshake','pending')$$);
-- The stored key must be server-derived; a direct client cannot choose a different key.
select pg_temp.expect_duplicate($$insert into public.handshakes(id,user_id,guardian_id,action_type,status,pending_pair_key)
 values ('h3_alias_forged','usr_aaaaaaaa-0000-4000-8000-000000000031','AAAAAAAA-0000-4000-8000-000000000032','handshake','pending','forged')$$);
select pg_temp.login_h3('aaaaaaaa-0000-4000-8000-000000000032');
select pg_temp.expect_duplicate($$insert into public.handshakes(id,user_id,guardian_id,action_type,status)
 values ('h3_alias_reverse','usr_aaaaaaaa-0000-4000-8000-000000000032','aaaaaaaa-0000-4000-8000-000000000031','handshake','pending')$$);

reset role;
do $$ begin
 assert (select status from public.handshakes where id='h3_accept')='active', 'accepted record changed';
 assert (select expires_at from public.handshakes where id='h3_accept') < now(), 'existing deadline changed';
 assert (select status from public.handshakes where id='h3_decline')='declined', 'declined record changed';
 assert (select count(*) from public.handshakes where id in ('h3_pending','h3_same','h3_reverse'))=1, 'pending pair duplicated';
end $$;

rollback;
select 'HANDSHAKE DECISIONS PASSED';
