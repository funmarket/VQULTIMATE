-- One switch for the 18+ check. Off while the app is being tested; MUST be on before launch.
-- To turn it on:  create or replace function safety.age_check_on() returns boolean language sql stable set search_path = '' as 'select true';
-- Confirmations already given are kept. Blocking and suspension are not affected.
create function safety.age_check_on() returns boolean language sql stable set search_path = '' as 'select false';
revoke all on function safety.age_check_on() from public, anon, authenticated;

create or replace function safety.guard_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.account_safety;
begin
  if auth.uid() is not null then
    select * into s from public.account_safety where auth_user_id = auth.uid();
    if s.suspended_until > now() then
      raise exception 'Your account is suspended.' using errcode = '42501', hint = 'suspended';
    end if;
    -- A single argument means: suspension only.
    if tg_nargs <> 1 and s.adult_confirmed_at is null and safety.age_check_on() then
      raise exception 'Confirm that you are 18 or older first.' using errcode = '42501', hint = 'adult';
    end if;
  end if;
  if tg_nargs = 2 and safety.blocked_pair(to_jsonb(new)->>tg_argv[0], to_jsonb(new)->>tg_argv[1]) then
    raise exception 'You cannot contact this person.' using errcode = '42501', hint = 'blocked';
  end if;
  return new;
end $$;

-- The app asks for the birth date only when "adult" is false, so the question follows the switch.
create or replace function public.rpc_my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('adult', coalesce(bool_or(s.adult_confirmed_at is not null), false) or not safety.age_check_on(),
    'suspended_until', max(s.suspended_until) filter (where s.suspended_until > now()))
  from public.account_safety s where s.auth_user_id = auth.uid()
$$;
