-- The 18+ switch: off lets a new account write, on asks again. Suspension holds either way. Throwaway database only.
\set QUIET on
\set ON_ERROR_STOP on
begin;
insert into auth.users(id, raw_user_meta_data) values ('abababab-0000-0000-0000-000000000001', '{"handle":"switch1","display_name":"Switch"}');
select set_config('request.jwt.claim.sub', 'abababab-0000-0000-0000-000000000001', true);
create function pg_temp.post(n text) returns text language plpgsql as $$
declare v text; begin
  insert into public.vibe_posts(id,user_id,username,caption) values (n,'usr_abababab-0000-0000-0000-000000000001','x','x'); return 'ok';
exception when insufficient_privilege then get stacked diagnostics v = pg_exception_hint; return v; end $$;
set local role authenticated;
do $$ begin
  assert public.rpc_my_account() = '{"adult":true,"suspended_until":null}', 'the question is still asked';
  assert pg_temp.post('sw1') = 'ok', 'a new account could not post';
end $$;
reset role;
create or replace function safety.age_check_on() returns boolean language sql stable set search_path = '' as 'select true';
set local role authenticated;
do $$ begin
  assert public.rpc_my_account() = '{"adult":false,"suspended_until":null}', 'the question did not come back';
  assert pg_temp.post('sw2') = 'adult', 'the check did not come back';
end $$;
reset role;
create or replace function safety.age_check_on() returns boolean language sql stable set search_path = '' as 'select false';
insert into public.account_safety(auth_user_id, suspended_until) values ('abababab-0000-0000-0000-000000000001', now() + interval '1 day')
  on conflict (auth_user_id) do update set suspended_until = excluded.suspended_until;
set local role authenticated;
do $$ begin assert pg_temp.post('sw3') = 'suspended', 'a suspended account posted'; end $$;
reset role;
rollback;
select 'AGE CHECK SWITCH: all passed';
