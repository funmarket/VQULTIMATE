-- Emergency only: if the new app must be taken back after 20261224160000, people could not post,
-- because only the new app asks for the age confirmation. This stops asking. Block and suspension stay on.
-- To undo, run the safety.guard_write() definition from 20261224160000_trust_and_safety.sql again.
create or replace function safety.guard_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and exists(select 1 from public.account_safety s where s.auth_user_id = auth.uid() and s.suspended_until > now()) then
    raise exception 'Your account is suspended.' using errcode = '42501', hint = 'suspended';
  end if;
  if tg_nargs = 2 and safety.blocked_pair(to_jsonb(new)->>tg_argv[0], to_jsonb(new)->>tg_argv[1]) then
    raise exception 'You cannot contact this person.' using errcode = '42501', hint = 'blocked';
  end if;
  return new;
end $$;
