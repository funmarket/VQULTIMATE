\set ON_ERROR_STOP on
begin;
insert into auth.users(id,raw_user_meta_data) values
('a0808000-0000-4000-8000-000000000001','{"handle":"r08alice","display_name":"Original Alice","bio":"Original bio","city":"Sfax"}'),
('a0808000-0000-4000-8000-000000000002','{"handle":"r08bob","display_name":"Bob"}');
-- Inject a real failure in the second mutation. A failed complete edit must leave the first untouched.
create function pg_temp.r08_refuse_pref() returns trigger language plpgsql as $$begin
 if new.telegram_handle='r08_refuse' then raise exception 'forced private preference failure' using errcode='23514'; end if;
 return new;
end $$;
create trigger r08_refuse_pref before update or insert on public.profile_preferences for each row execute function pg_temp.r08_refuse_pref();
set local role authenticated;
set local request.jwt.claim.sub='a0808000-0000-4000-8000-000000000001';
do $$ declare pid text:='usr_a0808000-0000-4000-8000-000000000001';begin
 if to_regprocedure('public.rpc_save_profile(uuid,text,jsonb)') is null then
  -- The original client performs these writes as two distinct requests.
  update public.profiles set display_name='Partial change' where id=pid;
  begin update public.profile_preferences set telegram_handle='r08_refuse' where profile_id=pid;
  exception when check_violation or insufficient_privilege then null;end;
 else
  begin perform public.rpc_save_profile(auth.uid(),pid,'{"display_name":"Partial change","telegram_handle":"r08_refuse"}');
  raise exception 'R08 expected private preference refusal';
  exception when check_violation then null;end;
 end if;
 assert (select display_name='Original Alice' from public.profiles where id=pid),'R08 BUG: profile persisted although preference save failed';
end $$;
do $$ declare pid text:='usr_a0808000-0000-4000-8000-000000000001'; snapshot jsonb;begin
 snapshot:=public.rpc_save_profile(auth.uid(),pid,'{"display_name":"Saved Alice","telegram_handle":"alice_test","preferred_contact_method":"telegram","cozy_diary_mode":true}');
 assert snapshot->'profile'->>'display_name'='Saved Alice';
 assert snapshot->'preferences'->>'telegram_handle'='alice_test';
 assert not (snapshot->'profile'?'telegram_handle');
 assert (select bio='Original bio' and city='Sfax' from public.profiles where id=pid),'omitted public fields changed';
 assert (select locale='auto' and theme='system' from public.profile_preferences where profile_id=pid),'unrelated preferences changed';
 begin perform public.rpc_save_profile(auth.uid(),pid,'{"bio":""}');raise exception 'invalid Cozy accepted';exception when invalid_parameter_value then null;end;
 begin perform public.rpc_save_profile(auth.uid(),'usr_a0808000-0000-4000-8000-000000000002','{"display_name":"Not Bob"}');raise exception 'nonowner accepted';exception when insufficient_privilege then null;end;
 begin perform public.rpc_save_profile('a0808000-0000-4000-8000-000000000002',pid,'{"display_name":"Wrong actor"}');raise exception 'wrong actor accepted';exception when insufficient_privilege then null;end;
 begin perform public.rpc_save_profile(auth.uid(),'missing','{}');raise exception 'missing row accepted';exception when insufficient_privilege then null;end;
 assert not has_function_privilege('anon','public.rpc_save_profile(uuid,text,jsonb)','execute');
 begin update public.profiles set display_name='Old partial save' where id=pid;raise exception 'old writer still accepted';exception when insufficient_privilege then null;end;
 begin update public.profiles set photo_url='https://example.test/old-avatar' where id=pid;raise exception 'old avatar writer still accepted';exception when insufficient_privilege then null;end;
 assert not has_column_privilege('authenticated','public.profile_preferences','telegram_handle','INSERT');
 assert has_column_privilege('authenticated','public.profile_preferences','locale','INSERT');
 assert has_column_privilege('authenticated','public.profiles','area','UPDATE');
end $$;
reset role;
set local request.jwt.claim.sub='';
-- Add a distinct authenticated identity with an existing linked profile, no special application behavior.
insert into auth.users(id,raw_user_meta_data) values('a0808000-0000-4000-8000-000000000003','{"handle":"r08legacy"}');
delete from public.profiles where id='usr_a0808000-0000-4000-8000-000000000003';
insert into public.profiles(id,handle,display_name) values('r08-linked','r08legacy','Legacy');
insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs) values('a0808000-0000-4000-8000-000000000003','r08-linked','r08legacy','r08','[]');
set local role authenticated;
set local request.jwt.claim.sub='a0808000-0000-4000-8000-000000000003';
do $$ begin
 assert public.rpc_save_profile(auth.uid(),'r08-linked','{"display_name":"Legacy saved"}')->'profile'->>'display_name'='Legacy saved';
 assert not exists(select 1 from public.profile_preferences where profile_id='usr_a0808000-0000-4000-8000-000000000001'),'private preference exposure';
end $$;
reset role;
rollback;
