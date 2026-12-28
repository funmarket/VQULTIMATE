-- Recent check-ins: signed-in people see who checked in where. Each person can hide theirs.
-- Also: the mayor function answers badge counts only about the person asking.
begin;

alter table public.account_safety add column hide_checkins boolean not null default false;

create function public.rpc_my_checkins_hidden() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select hide_checkins from public.account_safety where auth_user_id = auth.uid()), false)
$$;

create function public.rpc_set_checkins_hidden(p_hidden boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  insert into public.account_safety (auth_user_id, hide_checkins) values (auth.uid(), coalesce(p_hidden, false))
    on conflict (auth_user_id) do update set hide_checkins = excluded.hide_checkins;
end $$;

-- The last 30 days. Never the position, the receipt photo or the reward.
create function public.vq_recent_checkins()
returns table(id uuid, place_id text, place_name text, user_name text, user_avatar text, mine boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.id, c.place_id, pl.name, pr.display_name, pr.photo_url, c.user_id = auth.uid(), c.created_at
  from public.place_checkins c
  join public.places pl on pl.id::text = c.place_id
  left join public.account_safety s on s.auth_user_id = c.user_id
  cross join lateral (select p.display_name, p.photo_url from public.profiles p
    where p.id = any(safety.id_forms(array[c.user_id::text])) order by (p.id = 'usr_'||c.user_id) limit 1) pr
  where auth.uid() is not null and c.created_at > now() - interval '30 days'
    and (c.user_id = auth.uid() or (
      not coalesce(s.hide_checkins, false) and coalesce(s.suspended_until <= now(), true)
      -- Blocked either way, or muted by me.
      and not (c.user_id::text = any(safety.hidden_ids()))))
  order by c.created_at desc limit 20
$$;

alter function public.rpc_get_venue_mayor_and_badges(text, uuid) set schema safety;
revoke all on function safety.rpc_get_venue_mayor_and_badges(text, uuid) from public, anon, authenticated;

-- Same answer as before, except: the id sent in is ignored, and a mayor who hides check-ins has no name.
create function public.rpc_get_venue_mayor_and_badges(p_place_id text, p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb := safety.rpc_get_venue_mayor_and_badges(p_place_id, auth.uid()); v_mayor text := v->'mayor'->>'user_id';
begin
  if v_mayor is not null and v_mayor is distinct from auth.uid()::text and (
       exists(select 1 from public.account_safety where auth_user_id::text = v_mayor and hide_checkins)
       or v_mayor = any(safety.hidden_ids())) then
    v := jsonb_set(v, '{mayor}', jsonb_build_object('user_id', null, 'name', '', 'avatar', null, 'points', v->'mayor'->'points'));
  end if;
  return v;
end $$;

revoke all on function public.rpc_my_checkins_hidden(), public.rpc_set_checkins_hidden(boolean), public.vq_recent_checkins(),
  public.rpc_get_venue_mayor_and_badges(text, uuid) from public, anon, authenticated;
grant execute on function public.rpc_my_checkins_hidden(), public.rpc_set_checkins_hidden(boolean), public.vq_recent_checkins() to authenticated;
grant execute on function public.rpc_get_venue_mayor_and_badges(text, uuid) to anon, authenticated;

commit;
