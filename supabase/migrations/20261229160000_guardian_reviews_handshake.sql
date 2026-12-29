-- H2: a Guardian review is accepted only after an accepted (active) Handshake.
-- One review per reviewer per Handshake, so each side may review the other once.
-- The reviewer's name and photo come from their profile. Blocks are checked against the signed-in person.
-- Existing reviews stay as they are, including rows with no Handshake and repeated reviewers.
-- Apply only with Product Owner approval. Rollback: supabase/rollback/guardian_reviews_handshake.sql
begin;

-- The accepted Handshake between the signed-in person and this Guardian, in either stored direction.
-- Status 'active' is what the app writes on accept; 'accepted' is treated the same.
create function public.vq_accepted_handshake_for_review(p_guardian_id text) returns text
language sql stable security definer set search_path = '' as $$
  select h.id
  from public.handshakes h
  where auth.uid() is not null
    and p_guardian_id is not null
    and h.status in ('active', 'accepted')
    and (
      (h.user_id = any(public.vq_my_ids()) and h.guardian_id = any(public.vq_ids_of(p_guardian_id)))
      or (h.guardian_id = any(public.vq_my_ids()) and h.user_id = any(public.vq_ids_of(p_guardian_id)))
    )
  order by h.issued_at desc nulls last
  limit 1
$$;

-- Stamp identity from the profile, attach the Handshake, and refuse a second review
-- by the same person. The other side of the Handshake may still review once.
-- Block checks use the signed-in person, never the client-supplied user_id.
-- This trigger is named to run before safety_guard, and it still checks the block
-- itself so a later rename cannot reopen the spoofed-id path.
create function public.vq_stamp_guardian_review() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v public.profiles;
  v_handshake text;
  v_name text;
begin
  -- App roles must be signed in. Table owners and service jobs may keep or repair older rows.
  if auth.uid() is null then
    if current_user in ('anon', 'authenticated') then
      raise exception 'Sign in before submitting a review.' using errcode = '42501';
    end if;
    return new;
  end if;

  select * into v from public.profiles where id = public.vq_my_profile_id();
  if v.id is null then
    raise exception 'Create your profile first' using errcode = '42501';
  end if;

  if new.guardian_id is null or new.guardian_id = any(public.vq_my_ids()) then
    raise exception 'Guardians cannot review themselves.' using errcode = '42501';
  end if;

  -- Canonical block helper: either direction, resolved from the session, not NEW.user_id.
  if safety.blocked_pair(auth.uid()::text, new.guardian_id) then
    raise exception 'You cannot contact this person.' using errcode = '42501', hint = 'blocked';
  end if;

  v_handshake := public.vq_accepted_handshake_for_review(new.guardian_id);
  if v_handshake is null then
    raise exception 'Handshake required before reviews can be posted.' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.guardian_reviews r
    where r.user_id = any(public.vq_my_ids())
      and (
        r.handshake_id = v_handshake
        or r.guardian_id = any(public.vq_ids_of(new.guardian_id))
      )
  ) then
    raise exception 'You already reviewed this Guardian.' using errcode = '42501';
  end if;

  v_name := left(coalesce(nullif(trim(v.display_name), ''), nullif(trim(v.handle), ''), 'Explorer'), 80);
  new.user_id := v.id;
  new.user_name := v_name;
  new.user_avatar_url := v.photo_url;
  new.handshake_id := v_handshake;
  new.rating := greatest(1, least(5, coalesce(new.rating, 5)));
  new.comment := left(trim(coalesce(new.comment, '')), 111);
  if new.comment = '' then
    raise exception 'Review text cannot be empty.' using errcode = '42501';
  end if;
  if new.id is null or trim(new.id) = '' then
    new.id := 'rev_' || gen_random_uuid()::text;
  end if;
  return new;
end $$;

-- Name sorts before safety_guard, so the existing block trigger sees the stamped user_id.
create trigger a_vq_stamp_guardian_review
  before insert on public.guardian_reviews
  for each row execute function public.vq_stamp_guardian_review();

-- New rows carry a Handshake. Older rows may keep a null handshake_id.
-- Unique per reviewer on that Handshake, so each side may review the other once.
-- Grandfathered duplicates with a null handshake_id stay.
create unique index guardian_reviews_one_per_reviewer_handshake
  on public.guardian_reviews (handshake_id, user_id)
  where handshake_id is not null;

-- Replace the insert rule: signed-in reviewer, not the Guardian, accepted Handshake required.
drop policy if exists guardian_reviews_add on public.guardian_reviews;
create policy guardian_reviews_add on public.guardian_reviews for insert to authenticated
  with check (
    user_id = any((select public.vq_my_ids())::text[])
    and not guardian_id = any((select public.vq_my_ids())::text[])
    and public.vq_accepted_handshake_for_review(guardian_id) is not null
  );

revoke insert, update, delete on public.guardian_reviews from anon;
revoke update, delete on public.guardian_reviews from authenticated;
grant select on public.guardian_reviews to anon, authenticated;
grant insert on public.guardian_reviews to authenticated;

revoke all on function public.vq_accepted_handshake_for_review(text) from public, anon;
grant execute on function public.vq_accepted_handshake_for_review(text) to authenticated;
revoke all on function public.vq_stamp_guardian_review() from public, anon, authenticated;

commit;
