-- Behaviour and speed of vq_places_page. Runs on the throwaway database only.
\set QUIET on
begin;
delete from public.places where name like 'T4 %';
insert into public.places(name, category, lat, lng) values
  ('T4 near cafe','Food',36.800,10.180), ('T4 far park','Spots',37.800,10.180),
  ('T4 east','Spots',0,179.5), ('T4 west','Spots',0,-179.5), ('T4 bank','Bank',36.800,10.180);
set local role anon;
do $$
declare names text[];
begin
  select array_agg(j->>'name') into names from vq_places_page(36.8,10.18) j where j->>'name' like 'T4 %';
  if names[1] <> 'T4 near cafe' or not ('T4 far park' = any(names)) then raise exception 'nearest first without radius: %', names; end if;
  if 'T4 bank' = any(names) then raise exception 'non leisure category returned'; end if;
  select array_agg(j->>'name') into names from vq_places_page(36.8,10.18,null,10,36,11,37) j where j->>'name' like 'T4 %';
  if names <> array['T4 near cafe'] then raise exception 'bounds: %', names; end if;
  select array_agg(j->>'name' order by j->>'name') into names from vq_places_page(0,0,null,179,-1,-179,1) j;
  if names <> array['T4 east','T4 west'] then raise exception 'antimeridian: %', names; end if;
  if exists(select 1 from vq_places_page(36.8,10.18,'Food') j where j->>'category' <> 'Food') then raise exception 'category filter'; end if;
  if exists(select 1 from vq_places_page(36.8,10.18) j where j ? 'location' or not j ? 'distance_meters') then raise exception 'row shape'; end if;
end $$;
reset role;

-- 50,000 places: p95 under 300 ms and never more than the cap.
insert into public.places(name, category, lat, lng)
select 'T4 bulk '||i, (array['Food','Art','Spots','Culture','Night Owl'])[1 + i % 5],
       30 + random() * 15, random() * 20
from generate_series(1, 50000) i;
analyze public.places;
set local role anon;
do $$
declare ms double precision[] := '{}'; t timestamptz; n int; p95 double precision; i int;
begin
  for i in 1..60 loop
    t := clock_timestamp();
    case i % 4
      when 0 then select count(*) into n from vq_places_page(36.8,10.18);
      when 1 then select count(*) into n from vq_places_page(36.8,10.18,'Art');
      when 2 then select count(*) into n from vq_places_page(36.8,10.18,null,10.1,36.7,10.3,36.9);
      else select count(*) into n from vq_places_page(36.8,10.18,null,-180,-85,180,85,201);
    end case;
    ms := ms || extract(epoch from clock_timestamp() - t) * 1000;
    if n > 201 then raise exception 'cap exceeded: %', n; end if;
  end loop;
  select percentile_cont(0.95) within group (order by x) into p95 from unnest(ms) x;
  raise notice 'vq_places_page p95 over 50k places: % ms', round(p95::numeric, 1);
  if p95 > 300 then raise exception 'too slow: % ms', p95; end if;
end $$;
rollback;
\echo PLACES IN VIEW PASSED
