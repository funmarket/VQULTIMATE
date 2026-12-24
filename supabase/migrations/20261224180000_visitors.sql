-- Anyone may look around without an account. What strangers can read is limited here:
-- no positions, no personal check-in history, and no list of who is going somewhere.

-- Profiles: the public card only. Position, last activity and the unused points column stay on the server.
revoke select on public.profiles from anon, authenticated;
grant select (id, handle, display_name, photo_url, bio, city, interests, languages, account_type, streaks, created_at)
  on public.profiles to anon, authenticated;

-- Check-ins and place confirmations: your own. Totals per place come from vq_place_stats.
drop policy "Allow public read for place_checkins" on public.place_checkins;
create policy place_checkins_own_read on public.place_checkins for select to authenticated using (user_id = (select auth.uid()));
drop policy "Allow public read for place_validations" on public.place_validations;
create policy place_validations_own_read on public.place_validations for select to authenticated using (user_id = (select auth.uid()));
revoke select on public.place_checkins, public.place_validations, public.activity, public.community_members from anon;

-- Gatherings: visitors see how many are going, not who.
alter table public.place_meetups
  add column attendee_count integer generated always as (cardinality(attendee_ids)) stored;
alter table public.vibe_flash_events
  add column going_count integer generated always as (cardinality(going_ids)) stored,
  add column interested_count integer generated always as (cardinality(interested_ids)) stored;
revoke select on public.place_meetups, public.vibe_flash_events from anon;
grant select (id, place_id, place_title, place_address, place_category, lat, lng, host_user_id, host_name, host_avatar,
  title, description, photo_url, starts_at, expires_at, max_capacity, attendee_count, created_at) on public.place_meetups to anon;
grant select (id, title, description, vibe_type, place_id, venue_name, address, lat, lng, creator_id, creator_name, creator_avatar,
  photo_url, starts_at, expires_at, entry_type, entry_price_tnd, max_capacity, going_count, interested_count, created_at)
  on public.vibe_flash_events to anon;
