-- Counts app failures: where and what kind, never the message, the person or their location. Not applied to live.
create table public.app_errors (
  day date not null default current_date,
  area text not null check (area ~ '^[a-z-]{1,40}$'),
  name text not null check (name ~ '^[A-Za-z]{1,60}$'),
  place text not null check (place ~ '^[A-Za-z0-9_.-]{0,80}(:[0-9]{1,9}){0,2}$'),
  times bigint not null default 1,
  primary key (day, area, name, place)
);
alter table public.app_errors enable row level security;
revoke all on public.app_errors from public, anon, authenticated;
grant select on public.app_errors to authenticated;
create policy app_errors_admin on public.app_errors for select to authenticated using ((select public.vq_is_platform_admin()));

-- Open to signed-out visitors, so it can only add to a small table: 200 different errors a day, kept 30 days.
create function public.rpc_report_error(p_area text, p_name text, p_place text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.app_errors set times = times + 1 where day = current_date and area = p_area and name = p_name and place = p_place;
  if found or (select count(*) from public.app_errors where day = current_date) >= 200 then return; end if;
  delete from public.app_errors where day < current_date - 30;
  insert into public.app_errors (area, name, place) values (p_area, p_name, p_place)
    on conflict (day, area, name, place) do update set times = public.app_errors.times + 1;
end $$;
revoke all on function public.rpc_report_error(text,text,text) from public, anon, authenticated;
grant execute on function public.rpc_report_error(text,text,text) to anon, authenticated;
