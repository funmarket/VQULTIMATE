-- Place ratings come only from people: one rating of 1 to 5 per person and place. The place row keeps the average
-- and the count, so the list, the map and the place page all read the same numbers.
-- Clears the sample ratings. Release the matching app build FIRST: older builds cannot show a place without a rating.
begin;

alter table public.places alter column rating drop default, alter column reviews_count set default 0;
update public.places set rating = null, reviews_count = 0;

alter table public.place_reviews alter column rating drop default,
  add constraint place_reviews_rating_range check (rating between 1 and 5);
create unique index place_reviews_one_each on public.place_reviews (place_id, author_id);

-- Written only through vq_rate_place: a person has several ids, and direct writes could rate once with each.
revoke insert, update on public.place_reviews from authenticated;

-- Whoever publishes a place cannot give it a rating.
create function public.vq_place_starts_unrated() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.rating := null;
  new.reviews_count := 0;
  return new;
end $$;
create trigger vq_place_starts_unrated before insert on public.places
  for each row execute function public.vq_place_starts_unrated();

create function public.vq_refresh_place_rating() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_place text := coalesce(new.place_id, old.place_id);
begin
  -- Lock first, count second: two ratings at the same moment must both be counted.
  perform 1 from public.places where id::text = v_place for update;
  update public.places p set (rating, reviews_count) =
    (select round(avg(r.rating), 1), count(*) from public.place_reviews r where r.place_id = v_place)
  where p.id::text = v_place;
  return null;
end $$;
create trigger vq_refresh_place_rating after insert or delete or update of rating on public.place_reviews
  for each row execute function public.vq_refresh_place_rating();

create function public.vq_rate_place(p_place_id uuid, p_rating int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_me text := public.vq_my_profile_id();
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if v_me is null then raise exception 'Create your profile first.' using errcode = '42501'; end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose 1 to 5 stars.' using errcode = '22023'; end if;
  if not exists(select 1 from public.places where id = p_place_id) then
    raise exception 'This place is not in the catalogue.' using errcode = '22023'; end if;
  insert into public.place_reviews (id, place_id, rating, comment, author_id)
    values (gen_random_uuid()::text, p_place_id::text, p_rating, '', v_me)
    on conflict (place_id, author_id) do update set rating = excluded.rating;
  return (select jsonb_build_object('rating', rating, 'reviews_count', reviews_count) from public.places where id = p_place_id);
end $$;

-- My own rating, so the page can show it again.
create function public.vq_my_place_rating(p_place_id uuid) returns int
language sql stable security definer set search_path = '' as $$
  select rating from public.place_reviews where place_id = p_place_id::text and author_id = public.vq_my_profile_id()
$$;

revoke all on function public.vq_place_starts_unrated(), public.vq_refresh_place_rating(),
  public.vq_rate_place(uuid, int), public.vq_my_place_rating(uuid) from public, anon, authenticated;
grant execute on function public.vq_rate_place(uuid, int), public.vq_my_place_rating(uuid) to authenticated;

commit;
