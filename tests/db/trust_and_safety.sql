-- Age, block, mute, report, moderation, deletion. Throwaway database only.
-- 6 = person, 7 = other person, 8 = administrator, 9 = not yet confirmed.
\set QUIET on
\set ON_ERROR_STOP on
begin;
create function pg_temp.u(n text) returns text language sql as $$ select repeat(n,8)||'-'||repeat(n,4)||'-'||repeat(n,4)||'-'||repeat(n,4)||'-'||repeat(n,12) $$;
create function pg_temp.login(n text) returns void language sql as $$ select set_config('request.jwt.claim.sub', pg_temp.u(n), true) $$;
create function pg_temp.refused(q text, h text) returns void language plpgsql as $$
declare v text; begin
  begin execute q; exception when insufficient_privilege then get stacked diagnostics v = pg_exception_hint; end;
  if v is distinct from h then raise exception 'expected refusal %, got % for: %', h, v, q; end if; end $$;
insert into auth.users(id, raw_user_meta_data) select pg_temp.u(n)::uuid, jsonb_build_object('handle','safety'||n,'display_name','Person '||n) from unnest(array['6','7','8','9']) n;
insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason) values (pg_temp.u('8')::uuid,'usr_'||pg_temp.u('8'),'platform_admin','test');
set local role authenticated;

-- Age
select pg_temp.login('9');
do $$ begin assert public.rpc_my_account() = '{"adult":false,"suspended_until":null}'; end $$;
select pg_temp.refused(format('insert into public.vibe_posts(id,user_id,username,caption) values (''s0'',%L,''x'',''x'')','usr_'||pg_temp.u('9')),'adult');
do $$ begin perform public.rpc_confirm_adult((current_date - interval '18 years' + interval '1 day')::date); raise exception 'under 18 accepted';
exception when raise_exception then if sqlerrm not like '%18 or older%' then raise; end if; end $$;
select public.rpc_confirm_adult((current_date - interval '18 years')::date);
do $$ begin assert (public.rpc_my_account()->>'adult')::bool, 'exactly 18 refused'; end $$;
select pg_temp.login(n), public.rpc_confirm_adult('1990-01-01') from unnest(array['6','7','8']) n;

-- Something of 7 for 6 to see, and links between them
select pg_temp.login('7');
insert into public.vibe_posts(id,user_id,username,caption) values ('s7','usr_'||pg_temp.u('7'),'x','rude words');
insert into public.follows(follower_id,following_id) values ('usr_'||pg_temp.u('7'),'usr_'||pg_temp.u('6'));
insert into public.connection_pulls(id,sender_id,recipient_id) values ('s-pull','usr_'||pg_temp.u('7'),'usr_'||pg_temp.u('6'));
insert into public.drift_room_presence(room_id,user_id,alias_handle) values ('chill','usr_'||pg_temp.u('7'),'@seven');
insert into public.drift_messages(id,room_id,alias_handle,sender_user_id,content) values ('77777777-0000-0000-0000-000000000001','chill','@seven','usr_'||pg_temp.u('7'),'drift words');
insert into public.drift_private_threads(id,room_id,user_1_id,user_2_id,alias_1_handle,alias_2_handle) values ('77777777-0000-0000-0000-000000000002','chill','usr_'||pg_temp.u('7'),'usr_'||pg_temp.u('6'),'@seven','@six');
insert into public.place_meetups(id,place_id,place_title,host_user_id,host_name,title,description,starts_at,expires_at) values ('77777777-0000-0000-0000-000000000003','p','P',pg_temp.u('7')::uuid,'x','t','d',now(),now()+interval '1 hour');

-- Mute hides only from me; the other person can still write
select pg_temp.login('6');
select public.rpc_set_block('usr_'||pg_temp.u('7'),'mute','@safety7');
do $$ begin
  assert not exists(select 1 from public.vibe_posts where id='s7'), 'muted post shown';
  assert exists(select 1 from public.drift_room_presence where alias_handle='@seven'), 'mute hid presence';
end $$;
select public.rpc_set_block('usr_'||pg_temp.u('7'),null);
do $$ begin assert exists(select 1 from public.vibe_posts where id='s7'), 'unmute did not work'; end $$;

-- Reports: private messages only by the people in them, one open report each
select public.rpc_report('post','s7','harassment','see this'), public.rpc_report('post','s7','spam'), public.rpc_report('drift_message','77777777-0000-0000-0000-000000000001','hate');
do $$ begin perform 1 from public.reports; raise exception 'reports readable'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.rpc_moderation_queue(); raise exception 'queue open to all'; exception when insufficient_privilege then null; end $$;
do $$ begin perform public.rpc_moderate('post','s7',true); raise exception 'anyone can moderate'; exception when insufficient_privilege then null; end $$;

-- Block works both ways, whoever writes, including through server functions
select public.rpc_set_block(pg_temp.u('7'),'block','@seven');
do $$ begin
  assert not exists(select 1 from public.vibe_posts where id='s7') and not exists(select 1 from public.drift_messages where alias_handle='@seven')
    and not exists(select 1 from public.drift_room_presence where alias_handle='@seven') and not exists(select 1 from public.place_meetups where id='77777777-0000-0000-0000-000000000003'), 'blocked person still visible';
  assert (select status from public.connection_pulls where id='s-pull') = 'cancelled', 'pull still open';
  assert (select status from public.drift_private_threads where id='77777777-0000-0000-0000-000000000002') = 'blocked', 'thread still open';
  assert not exists(select 1 from public.follows where follower_id = 'usr_'||pg_temp.u('7')), 'still following';
end $$;
select pg_temp.refused($$select public.rpc_toggle_meetup_rsvp('77777777-0000-0000-0000-000000000003')$$,'blocked');
select pg_temp.login('7');
do $$ begin assert not exists(select 1 from public.user_blocks), 'the blocked person can see the block'; end $$;
select pg_temp.refused(format('insert into public.direct_messages(id,sender_id,recipient_id,content) values (''bd'',%L,%L,''x'')','usr_'||pg_temp.u('7'),'usr_'||pg_temp.u('6')),'blocked');
select pg_temp.refused(format('insert into public.connection_pulls(id,sender_id,recipient_id) values (''bp'',%L,%L)','usr_'||pg_temp.u('7'),'usr_'||pg_temp.u('6')),'blocked');
select pg_temp.refused(format('insert into public.handshakes(id,user_id,guardian_id,action_type,status) values (''bh'',%L,%L,''x'',''pending'')','usr_'||pg_temp.u('7'),'usr_'||pg_temp.u('6')),'blocked');
select pg_temp.refused(format('insert into public.follows(follower_id,following_id) values (%L,%L)','usr_'||pg_temp.u('7'),'usr_'||pg_temp.u('6')),'blocked');
select pg_temp.refused($$select public.rpc_send_vq('safety6',5,'tip','hi','k-block')$$,'blocked');

-- Moderation: remove and suspend; the suspended person cannot write
select pg_temp.login('8');
do $$ begin
  assert (select count(*) from public.rpc_moderation_queue()) = 2, 'queue size';
  assert (select evidence->>'text' from public.rpc_moderation_queue() where subject_type='post') = 'rude words', 'no evidence';
end $$;
select public.rpc_moderate('post','s7',true,7,'first time');
do $$ begin
  assert not exists(select 1 from public.vibe_posts where id='s7'), 'not removed';
  assert (select count(*) from public.rpc_suspended_accounts()) = 1, 'not suspended';
end $$;
select pg_temp.login('7');
select pg_temp.refused(format('insert into public.vibe_posts(id,user_id,username,caption) values (''s8'',%L,''x'',''x'')','usr_'||pg_temp.u('7')),'suspended');
select pg_temp.refused($$update public.profiles set bio='x' where handle='safety7'$$,'suspended');
select pg_temp.login('8');
select public.rpc_lift_suspension(pg_temp.u('7')::uuid);
select pg_temp.login('7');
insert into public.vibe_posts(id,user_id,username,caption) values ('s9','usr_'||pg_temp.u('7'),'x','back');
do $$ begin perform public.vq_erase_account(pg_temp.u('6')::uuid); raise exception 'a person could erase someone'; exception when insufficient_privilege then null; end $$;

-- Deletion leaves no trace of the id or name in any table, and VQ still adds up
reset role;
select set_config('request.jwt.claim.sub','',true);
insert into public.places(id,name,lat,lng,created_by) values ('77777777-0000-0000-0000-000000000009','Kept',36.8,10.1,'usr_'||pg_temp.u('7'));
insert into public.place_checkins(place_id,user_id,user_name,distance_meters) values ('p',pg_temp.u('7')::uuid,'safety7',1);
insert into public.vibe_trails(id,name,author_id,author_name,saved_by,saves_count) values ('t7','T','usr_'||pg_temp.u('7'),'Person 7','[]',0), ('t6','T','usr_'||pg_temp.u('6'),'Person 6',jsonb_build_array('usr_'||pg_temp.u('7')),1);
create temp table before as select count(*) n from public.vq_transactions;
select public.vq_erase_account(pg_temp.u('7')::uuid), public.vq_erase_account(pg_temp.u('7')::uuid);
delete from auth.users where id = pg_temp.u('7')::uuid;
do $$ declare t record; n bigint; begin
  for t in select tablename from pg_tables where schemaname='public' loop
    execute format('select count(*) from public.%I x where x::text ilike %L or x::text ilike %L or x::text like %L', t.tablename, '%'||pg_temp.u('7')||'%', '%safety7%', '%Person 7%') into n;
    assert n = 0, t.tablename||' still names the deleted person';
  end loop;
  assert exists(select 1 from public.places where name='Kept' and created_by is null), 'place lost';
  assert (select saves_count from public.vibe_trails where id='t6') = 0, 'save not removed';
  assert (select count(*) from public.vq_transactions) = (select b.n + 1 from before b), 'VQ records lost or doubled';
  assert (select amount from public.vq_transactions where description='Account closed') = 1000, 'closing amount';
end $$;
do $$ begin perform public.vq_erase_account(pg_temp.u('8')::uuid); raise exception 'administrator erased'; exception when invalid_parameter_value then null; end $$;
rollback;
\echo TRUST AND SAFETY PASSED
