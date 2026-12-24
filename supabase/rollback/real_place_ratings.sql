-- Puts the sample ratings of December 2026 back. Ratings people gave stay in place_reviews but are no longer shown.
begin;
update public.places p set rating = v.rating, reviews_count = v.n from (values
  ('29c97830-96d3-4aca-b1f0-a4ae804629a4'::uuid, 4.5::numeric, 25),
  ('6a4212f7-5d01-4a9f-a3f5-72c864762d61'::uuid, 4.5::numeric, 25),
  ('fbe186c0-3766-4442-828b-80ee907eee11'::uuid, 4.5::numeric, 25),
  ('e0010000-0000-0000-0000-000000000001'::uuid, 4.9::numeric, 9),
  ('e0010000-0000-0000-0000-000000000002'::uuid, 3.8::numeric, 196),
  ('e0010000-0000-0000-0000-000000000003'::uuid, 4.6::numeric, 130),
  ('e0010000-0000-0000-0000-000000000004'::uuid, 4::numeric, 109),
  ('e0010000-0000-0000-0000-000000000005'::uuid, 3.5::numeric, 322),
  ('e0010000-0000-0000-0000-000000000006'::uuid, 4.1::numeric, 36),
  ('e0010000-0000-0000-0000-000000000007'::uuid, 3.1::numeric, 364),
  ('e0010000-0000-0000-0000-000000000008'::uuid, 3.7::numeric, 117),
  ('e0010000-0000-0000-0000-000000000009'::uuid, 3.9::numeric, 11),
  ('e0010000-0000-0000-0000-000000000010'::uuid, 4.8::numeric, 450),
  ('e0010000-0000-0000-0000-000000000011'::uuid, 3.8::numeric, 368)
) v(id, rating, n) where p.id = v.id;
drop trigger vq_refresh_place_rating on public.place_reviews;
drop trigger vq_place_starts_unrated on public.places;
alter table public.places alter column rating set default 4.5, alter column reviews_count set default 25;
grant insert, update on public.place_reviews to authenticated;
commit;
