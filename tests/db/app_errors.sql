\set QUIET on
\set ON_ERROR_STOP on
begin;
set local role anon;
select public.rpc_report_error('vibe','TypeError','index-a1.js:1:20'), public.rpc_report_error('vibe','TypeError','index-a1.js:1:20');
do $$ begin perform public.rpc_report_error('vibe','TypeError','maya wrote hello'); raise exception 'free text stored'; exception when check_violation then null; end $$;
do $$ begin perform 1 from public.app_errors; raise exception 'readable signed out'; exception when insufficient_privilege then null; end $$;
do $$ begin for i in 1..250 loop perform public.rpc_report_error('vibe','TypeError','f.js:'||i); end loop; end $$;
set local role authenticated;
select set_config('request.jwt.claim.sub','66666666-6666-6666-6666-666666666666',true);
do $$ begin assert not exists(select 1 from public.app_errors), 'readable by anyone signed in'; end $$;
reset role;
do $$ begin
  assert (select times from public.app_errors where place='index-a1.js:1:20') = 2, 'not counted';
  assert (select count(*) from public.app_errors) = 200, 'no daily limit';
end $$;
rollback;
\echo APP ERRORS PASSED
