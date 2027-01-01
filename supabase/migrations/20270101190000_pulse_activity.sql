-- D04: explicitly opted-in recent app activity by member-reported catalog city.
-- This is not GPS, verified physical presence, profile-location telemetry, or movement history.
begin;

-- One latest row per consenting actor. No public row access and no history on city change.
create table private.d04_pulse_participation (
  actor uuid primary key references auth.users(id) on delete cascade,
  city_id text not null references public.city_pulses(id) on delete cascade,
  last_interaction_at timestamptz not null
);
alter table private.d04_pulse_participation enable row level security;
revoke all on private.d04_pulse_participation from public, anon, authenticated;
create index d04_pulse_recent on private.d04_pulse_participation(last_interaction_at);

-- The existing city catalog remains the only city identity/coordinate owner.
revoke insert, update, delete, truncate, select on public.city_pulses from public, anon, authenticated;
grant select(id,city,region,country,image_url,latitude,longitude) on public.city_pulses to anon, authenticated;

create function public.d04_pulse_my_city(p_actor uuid)
returns text language plpgsql stable security definer set search_path='' as $$
declare v_city text;
begin
  if auth.uid() is null or auth.uid() is distinct from p_actor then
    raise exception 'Account changed' using errcode='42501';
  end if;
  select city_id into v_city from private.d04_pulse_participation where actor=p_actor;
  return v_city;
end $$;

-- A null city withdraws consent, including for suspended or changed profiles.
-- Selection itself is a real, authenticated interaction; the server owns its timestamp.
create function public.d04_pulse_set_city(p_actor uuid,p_city_id text)
returns text language plpgsql volatile security definer set search_path='' as $$
begin
  if auth.uid() is null or auth.uid() is distinct from p_actor then
    raise exception 'Account changed' using errcode='42501';
  end if;
  if p_city_id is null then
    delete from private.d04_pulse_participation where actor=p_actor;
    return null;
  end if;
  if public.vq_my_profile_id() is null or
    exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>clock_timestamp()) then
    raise exception 'Pulse participation unavailable' using errcode='42501';
  end if;
  perform 1 from public.city_pulses where id=p_city_id and length(trim(city))>0 and length(trim(country))>0
    and latitude between -90 and 90 and longitude between -180 and 180 for share;
  if not found then raise exception 'Unknown city' using errcode='22023';end if;
  insert into private.d04_pulse_participation(actor,city_id,last_interaction_at)
  values(p_actor,p_city_id,clock_timestamp())
  on conflict(actor) do update set city_id=excluded.city_id,last_interaction_at=clock_timestamp();
  return p_city_id;
end $$;

-- Foreground interactions from opted-in clients renew their single record.
-- Never creates consent. No client timestamp/city, and at most one write per minute.
create function public.d04_pulse_interact(p_actor uuid)
returns text language plpgsql volatile security definer set search_path='' as $$
declare v_city text;v_now timestamptz:=clock_timestamp();
begin
  if auth.uid() is null or auth.uid() is distinct from p_actor then
    raise exception 'Account changed' using errcode='42501';
  end if;
  if public.vq_my_profile_id() is null or
    exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>v_now) then
    raise exception 'Pulse participation unavailable' using errcode='42501';
  end if;
  update private.d04_pulse_participation set last_interaction_at=v_now
    where actor=p_actor and last_interaction_at<v_now-interval '1 minute';
  select city_id into v_city from private.d04_pulse_participation where actor=p_actor;
  return v_city;
end $$;

-- Minimum group 5; larger counts disclosed as five-person lower-bound buckets.
-- True zero is distinct from a small, suppressed group and a failed read.
create function private.d04_pulse_bucket(n bigint) returns bigint
language sql immutable strict set search_path='' as $$
  select case when n=0 then 0 when n<5 then null else (n/5)*5 end
$$;
revoke all on function private.d04_pulse_bucket(bigint) from public,anon,authenticated;

create function public.d04_pulse_summary()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_now timestamptz:=clock_timestamp();v_result jsonb;
begin
  with catalog as materialized (
    select id,city,region,country,image_url,latitude,longitude from public.city_pulses
    where length(trim(city))>0 and length(trim(country))>0
      and latitude between -90 and 90 and longitude between -180 and 180
  ), recent as materialized (
    select m.city_id from private.d04_pulse_participation m join catalog c on c.id=m.city_id
    where m.last_interaction_at>v_now-interval '30 minutes' and m.last_interaction_at<=v_now
    and not exists(select 1 from public.account_safety s where s.auth_user_id=m.actor and s.suspended_until>v_now)
    and exists(select 1 from public.profiles p where p.id=any(safety.id_forms(array[m.actor::text])))
  ), cities_counted as materialized (
    select c.*,count(r.city_id) as n from catalog c left join recent r on r.city_id=c.id
    group by c.id,c.city,c.region,c.country,c.image_url,c.latitude,c.longitude
  ), city_public as (
    select id,city,region,country,image_url,latitude,longitude,private.d04_pulse_bucket(n) active_members
    from cities_counted
  ), country_public as (
    select country,private.d04_pulse_bucket(sum(n)::bigint) active_members
    from cities_counted group by country
  )
  select jsonb_build_object(
    'as_of',v_now,'window_minutes',30,'privacy_bucket',5,
    'total_count',private.d04_pulse_bucket((select count(*) from recent)),
    'catalog_size',(select count(*) from catalog),
    'cities',coalesce((select jsonb_agg(to_jsonb(c) order by c.active_members desc nulls last,c.country,c.city,c.id)
      from (select * from city_public order by active_members desc nulls last,country,city,id limit 200)c),'[]'::jsonb),
    'countries',coalesce((select jsonb_agg(to_jsonb(c) order by c.active_members desc nulls last,c.country)
      from (select * from country_public order by active_members desc nulls last,country limit 200)c),'[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

revoke all on function public.d04_pulse_my_city(uuid),public.d04_pulse_set_city(uuid,text),public.d04_pulse_interact(uuid),public.d04_pulse_summary() from public,anon,authenticated;
grant execute on function public.d04_pulse_my_city(uuid),public.d04_pulse_set_city(uuid,text),public.d04_pulse_interact(uuid) to authenticated;
grant execute on function public.d04_pulse_summary() to anon,authenticated;
commit;
