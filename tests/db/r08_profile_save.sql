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
  exception when check_violation then null;end;
 else
  begin perform public.rpc_save_profile(auth.uid(),pid,'{"display_name":"Partial change","telegram_handle":"r08_refuse"}');
  exception when check_violation then null;end;
 end if;
 assert (select display_name='Original Alice' from public.profiles where id=pid),'R08 BUG: profile persisted although preference save failed';
end $$;
reset role;
rollback;
