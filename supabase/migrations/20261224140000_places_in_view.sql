-- Step 4: bounded place reads for the map and the nearby list. Not applied to live.
-- Without bounds: the nearest places to the origin, with no radius.
-- With bounds: the places inside the visible area, nearest the middle of the view first.
-- min_lng > max_lng means the view crosses the antimeridian.

create index if not exists places_point_idx
  on public.places using gist ((st_setsrid(st_makepoint(lng, lat), 4326)));

create or replace function public.vq_places_page(
  p_lat double precision,
  p_lng double precision,
  p_category text default null,
  p_min_lng double precision default null,
  p_min_lat double precision default null,
  p_max_lng double precision default null,
  p_max_lat double precision default null,
  p_limit integer default 200
) returns setof jsonb
language plpgsql stable security invoker
set search_path = public, pg_temp
set plan_cache_mode = force_custom_plan
as $$
declare
  v_categories text[] := array['Food','Art','Spots','Culture','Night Owl'];
  v_limit integer := least(greatest(coalesce(p_limit, 200), 1), 201);
  v_origin geography := st_setsrid(st_makepoint(p_lng, p_lat), 4326)::geography;
  v_west geometry;
  v_east geometry;
  v_center geography;
  v_span double precision;
begin
  if p_category is not null then
    v_categories := array(select c from unnest(v_categories) c where c = p_category);
  end if;

  if p_min_lng is null or p_min_lat is null or p_max_lng is null or p_max_lat is null then
    return query
      select (to_jsonb(p) - 'location') || jsonb_build_object('distance_meters', round(st_distance(p.location, v_origin)))
      from places p
      where p.category = any(v_categories) and btrim(p.name) <> ''
      order by p.location <-> v_origin, p.id
      limit v_limit;
    return;
  end if;

  if p_min_lng <= p_max_lng then
    v_west := st_makeenvelope(p_min_lng, p_min_lat, p_max_lng, p_max_lat, 4326);
    v_east := v_west;
    v_span := p_max_lng - p_min_lng;
  else
    v_west := st_makeenvelope(p_min_lng, p_min_lat, 180, p_max_lat, 4326);
    v_east := st_makeenvelope(-180, p_min_lat, p_max_lng, p_max_lat, 4326);
    v_span := p_max_lng - p_min_lng + 360;
  end if;
  v_center := st_setsrid(st_makepoint(
    mod((p_min_lng + v_span / 2 + 540)::numeric, 360)::double precision - 180,
    (p_min_lat + p_max_lat) / 2), 4326)::geography;

  return query
    select (to_jsonb(p) - 'location') || jsonb_build_object('distance_meters', round(st_distance(p.location, v_origin)))
    from places p
    where (st_setsrid(st_makepoint(p.lng, p.lat), 4326) && v_west
        or st_setsrid(st_makepoint(p.lng, p.lat), 4326) && v_east)
      and p.category = any(v_categories) and btrim(p.name) <> ''
    order by p.location <-> v_center, p.id
    limit v_limit;
end $$;

revoke all on function public.vq_places_page(double precision, double precision, text, double precision, double precision, double precision, double precision, integer) from public;
grant execute on function public.vq_places_page(double precision, double precision, text, double precision, double precision, double precision, double precision, integer) to anon, authenticated, service_role;
