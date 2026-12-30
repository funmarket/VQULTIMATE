-- H4 real database behavior; run only in disposable replay DB.
\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
 ('bbbbbbbb-0000-4000-8000-000000000041','{"handle":"h4member","display_name":"H4 member"}'),
 ('bbbbbbbb-0000-4000-8000-000000000042','{"handle":"h4moderator","display_name":"H4 moderator"}'),
 ('bbbbbbbb-0000-4000-8000-000000000043','{"handle":"h4admin","display_name":"H4 admin"}');
insert into public.account_safety(auth_user_id,adult_confirmed_at)
select id,now() from auth.users where id::text like 'bbbbbbbb-0000-4000-8000-00000000004%'
on conflict (auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.drift_rooms(id,name,description,color,pinned_announcement) values
 ('h4-one','H4 one','fixture','teal','one before'),('h4-two','H4 two','fixture','green','two before');
insert into public.drift_room_moderators(room_id,user_id) values
 ('h4-one','usr_bbbbbbbb-0000-4000-8000-000000000042');
insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason) values
 ('bbbbbbbb-0000-4000-8000-000000000043','usr_bbbbbbbb-0000-4000-8000-000000000043','platform_admin','test');

create function pg_temp.h4_denied(q text) returns void language plpgsql as $$
begin
  begin execute q;
  exception when insufficient_privilege or check_violation or invalid_parameter_value then return;
  end;
  raise exception 'Unexpectedly allowed: %',q;
end $$;
create function pg_temp.h4_login(id text) returns void language sql as
$$ select set_config('request.jwt.claim.sub',id,true) $$;

-- Existing room/alias ownership remains intact.
set local role authenticated;
select pg_temp.h4_login('bbbbbbbb-0000-4000-8000-000000000041');
select pg_temp.h4_denied($$insert into public.drift_aliases(room_id,user_id,handle)
 values ('h4-one','usr_bbbbbbbb-0000-4000-8000-000000000041','@')$$);
select pg_temp.h4_denied($$insert into public.drift_aliases(room_id,user_id,handle)
 values ('h4-one','usr_bbbbbbbb-0000-4000-8000-000000000041','@has spaces')$$);
select pg_temp.h4_denied($$insert into public.drift_aliases(room_id,user_id,handle)
 values ('h4-one','usr_bbbbbbbb-0000-4000-8000-000000000041','@'||repeat('a',25))$$);
insert into public.drift_aliases(room_id,user_id,handle)
 values ('h4-one','usr_bbbbbbbb-0000-4000-8000-000000000041','@'||repeat('A',24));
select pg_temp.h4_denied($$update public.drift_aliases set handle='@@bad' where room_id='h4-one'$$);
update public.drift_aliases set handle='@valid_name' where room_id='h4-one';

-- Ordinary members may read rooms but cannot pin, unpin, or forge pin audit events.
select pg_temp.h4_denied($$select public.rpc_drift_set_announcement('h4-one','room','forged')$$);
select pg_temp.h4_denied($$select public.rpc_drift_set_announcement('h4-one','all','forged')$$);
select pg_temp.h4_denied($$insert into public.drift_moderation_actions(room_id,action_type,target_id,moderator_user_id)
 values ('h4-one','pin','forged','usr_bbbbbbbb-0000-4000-8000-000000000041')$$);

-- Existing room moderator can act only in that room, not globally.
select pg_temp.h4_login('bbbbbbbb-0000-4000-8000-000000000042');
select pg_temp.h4_denied($$select public.rpc_drift_set_announcement('h4-two','room','forged')$$);
select pg_temp.h4_denied($$select public.rpc_drift_set_announcement('h4-one','all','forged')$$);
select pg_temp.h4_denied($$update public.drift_rooms set pinned_announcement='direct' where id='h4-one'$$);
select pg_temp.h4_denied($$insert into public.drift_moderation_actions(room_id,action_type,target_id,moderator_user_id)
 values ('h4-one','pin','forged','usr_bbbbbbbb-0000-4000-8000-000000000042')$$);
-- Other moderation logging remains available.
insert into public.drift_moderation_actions(room_id,action_type,target_id,moderator_user_id)
 values ('h4-one','report','existing report behavior','usr_bbbbbbbb-0000-4000-8000-000000000042');
do $$ declare r jsonb; begin
 r := public.rpc_drift_set_announcement('h4-one','room','room saved');
 assert r->>'announcement'='room saved' and (r->>'updated_count')::int=1, 'wrong saved response';
 assert (select pinned_announcement from public.drift_rooms where id='h4-one')='room saved', 'room not saved';
 assert (select pinned_announcement from public.drift_rooms where id='h4-two')='two before', 'other room changed';
end $$;

-- Admin global update affects all existing rooms; unpin is persisted null.
select pg_temp.h4_login('bbbbbbbb-0000-4000-8000-000000000043');
select pg_temp.h4_denied($$select public.rpc_drift_set_announcement('missing','room','bad room')$$);
select pg_temp.h4_denied($$select public.rpc_drift_set_announcement('h4-one','invalid','bad scope')$$);
select pg_temp.h4_denied($$select public.rpc_drift_set_announcement('h4-one','room','  ')$$);
do $$ declare r jsonb; n int; begin
 select count(*) into n from public.drift_rooms;
 r:=public.rpc_drift_set_announcement('h4-one','all','global saved');
 assert (r->>'updated_count')::int=n and r->>'announcement'='global saved', 'wrong global response';
 assert not exists(select 1 from public.drift_rooms where pinned_announcement is distinct from 'global saved'), 'partial global write';
 r:=public.rpc_drift_set_announcement('h4-one','all',null);
 assert (r->>'updated_count')::int=n and r->'announcement'='null'::jsonb, 'wrong unpin response';
 assert not exists(select 1 from public.drift_rooms where pinned_announcement is not null), 'partial unpin';
end $$;

reset role;
do $$ declare n int; begin
 select count(*) into n from public.drift_rooms;
 assert (select count(*) from public.drift_moderation_actions where target_id='global saved' and action_type='pin')=n, 'global audit not recorded per room';
 assert (select count(*) from public.drift_moderation_actions where target_id='cleared' and action_type='unpin' and moderator_user_id='usr_bbbbbbbb-0000-4000-8000-000000000043')=n, 'global unpin audit missing';
 assert exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='drift_rooms'), 'room updates not published';
 assert not has_function_privilege('anon','public.rpc_drift_set_announcement(text,text,text)','EXECUTE'), 'anonymous RPC grant';
end $$;

-- Audit write failure must roll back the announcement update atomically.
create function pg_temp.h4_refuse_audit() returns trigger language plpgsql as $$
begin if new.target_id='h4_atomic_failure' then raise exception 'audit unavailable' using errcode='23514'; end if; return new; end $$;
create trigger h4_test_audit_failure before insert on public.drift_moderation_actions
 for each row execute function pg_temp.h4_refuse_audit();
set local role authenticated;
select pg_temp.h4_login('bbbbbbbb-0000-4000-8000-000000000043');
select pg_temp.h4_denied($$select public.rpc_drift_set_announcement('h4-one','all','h4_atomic_failure')$$);
reset role;
do $$ begin assert not exists(select 1 from public.drift_rooms where pinned_announcement is not null), 'failed audit left partial announcement'; end $$;
rollback;
select 'DRIFT ANNOUNCEMENTS PASSED';
