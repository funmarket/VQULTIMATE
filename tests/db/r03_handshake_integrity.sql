\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
 ('aaaaaaaa-0000-4000-8000-000000000071','{"handle":"r03a","display_name":"R03 A"}'),
 ('aaaaaaaa-0000-4000-8000-000000000072','{"handle":"r03b","display_name":"R03 B"}');
insert into public.account_safety(auth_user_id,adult_confirmed_at)
values ('aaaaaaaa-0000-4000-8000-000000000071',now()),('aaaaaaaa-0000-4000-8000-000000000072',now())
on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
set local role authenticated;
select set_config('request.jwt.claim.sub','aaaaaaaa-0000-4000-8000-000000000071',true);
insert into public.handshakes(id,user_id,guardian_id,action_type,status,issued_at,expires_at)
values ('r03_stamp','usr_aaaaaaaa-0000-4000-8000-000000000071','usr_aaaaaaaa-0000-4000-8000-000000000072','handshake','pending','2000-01-01','2000-01-02');
do $$ begin
 assert (select issued_at > now()-interval '1 minute' and expires_at=issued_at+interval '7 days' from public.handshakes where id='r03_stamp'), 'client-controlled Handshake timestamps';
end $$;
rollback;
select 'R03 SERVER TIMESTAMPS PASSED';
