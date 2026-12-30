-- R01 lifecycle and canonical pair regression. Isolated DB only.
begin;
insert into auth.users(id,raw_user_meta_data) values
 ('a0100000-0000-4000-8000-000000000001','{"handle":"r01aa","display_name":"R01 A"}'),
 ('a0100000-0000-4000-8000-000000000002','{"handle":"r01bb","display_name":"R01 B"}');
insert into public.drift_rooms(id,name,description,color) values ('r01-a','R01 A','test','teal'),('r01-b','R01 B','test','teal');
set local role authenticated;
select set_config('request.jwt.claim.sub','a0100000-0000-4000-8000-000000000001',true);
select public.rpc_confirm_adult('1990-01-01');
select set_config('r01.first',public.rpc_open_drift_thread('r01-a','usr_a0100000-0000-4000-8000-000000000002','@r01aa','@r01bb')->>'id',true);
select set_config('request.jwt.claim.sub','a0100000-0000-4000-8000-000000000002',true);
select public.rpc_confirm_adult('1990-01-01');
do $$ begin
  assert public.rpc_open_drift_thread('r01-b','a0100000-0000-4000-8000-000000000001','@r01bb','@r01aa')->>'id'=current_setting('r01.first'),'reverse/cross-room duplicate';
end $$;
reset role;
update public.drift_private_threads set expires_at=clock_timestamp()-interval '1 second' where id=current_setting('r01.first')::uuid;
set local role authenticated;
do $$ begin
  begin
    insert into public.drift_private_messages(thread_id,sender_user_id,sender_alias_handle,content)
      values(current_setting('r01.first')::uuid,'usr_a0100000-0000-4000-8000-000000000002','@r01bb','late');
    raise exception 'expired send allowed';
  exception when insufficient_privilege then null; end;
  assert not (public.rpc_request_drift_reveal(current_setting('r01.first')::uuid)->>'success')::boolean;
  assert public.rpc_open_drift_thread(null,'a0100000-0000-4000-8000-000000000001','@r01bb','@r01aa')->>'id'<>current_setting('r01.first'),'expired history reused';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.drift_private_threads where pair_low='a0100000-0000-4000-8000-000000000001' and status='active')=1;
  assert exists(select 1 from public.drift_private_threads where id=current_setting('r01.first')::uuid and status='closed');
end $$;
rollback;
