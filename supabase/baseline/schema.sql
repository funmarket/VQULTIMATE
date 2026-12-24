-- Structure snapshot of the live database, taken 2026-12-24. No table rows.
-- Reference only: it is NOT a migration and must never be applied to the live project.
-- It records the live rules as they are, including the open ones that step 3 replaces.
-- To rebuild locally you need PostGIS and stand-ins for the auth and storage schemas.
set check_function_bodies = off;

create schema if not exists private;

create extension if not exists "uuid-ossp";

create extension if not exists pgcrypto;

create extension if not exists postgis;

create table public.activity (
  id text not null,
  type text not null,
  message text,
  user_id text not null,
  venue_id text,
  "timestamp" timestamp with time zone default now()
);

create table public.city_pulses (
  id text not null,
  city text not null,
  region text default 'Tunis Governorate'::text not null,
  country text default 'Tunisia'::text not null,
  active_pulses integer default 0 not null,
  metric_label text default 'active pulses'::text not null,
  image_url text not null,
  latitude double precision not null,
  longitude double precision not null,
  is_weekend boolean default false,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.community_members (
  id text not null,
  user_id text not null,
  community_id text not null,
  role text default 'member'::text,
  joined_at timestamp with time zone default now()
);

create table public.confirmed_vibes (
  id text default (gen_random_uuid())::text not null,
  user_1_id text not null,
  user_2_id text not null,
  origin_pull_id text,
  unlocked_at timestamp with time zone default now() not null
);

create table public.connection_pulls (
  id text default (gen_random_uuid())::text not null,
  sender_id text not null,
  recipient_id text not null,
  reason text,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.direct_messages (
  id text not null,
  sender_id text not null,
  recipient_id text not null,
  content text not null,
  read boolean default false,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.drift_aliases (
  id uuid default gen_random_uuid() not null,
  room_id text not null,
  user_id text not null,
  handle text not null,
  avatar_color text default '#14b8a6'::text not null,
  avatar_mask text default 'neon_mask'::text not null,
  created_at timestamp with time zone default now(),
  expires_at timestamp with time zone default (now() + '03:00:00'::interval)
);

create table public.drift_bottles (
  id uuid default gen_random_uuid() not null,
  room_id text not null,
  sender_alias_id uuid,
  sender_alias_handle text not null,
  sender_user_id text not null,
  content character varying(240) not null,
  picked_up boolean default false,
  picked_up_by_user_id text,
  picked_up_by_handle text,
  picked_up_at timestamp with time zone,
  created_at timestamp with time zone default now(),
  expires_at timestamp with time zone default (now() + '03:00:00'::interval)
);

create table public.drift_emojis (
  id text not null,
  name text not null,
  category text not null,
  "character" text not null,
  animation_type text default 'pulse'::text,
  is_animated boolean default false,
  sort_order integer default 0,
  created_at timestamp with time zone default now()
);

create table public.drift_message_reactions (
  id uuid default gen_random_uuid() not null,
  message_id uuid not null,
  alias_handle text not null,
  emoji text not null,
  created_at timestamp with time zone default now()
);

create table public.drift_messages (
  id uuid default gen_random_uuid() not null,
  room_id text not null,
  alias_id uuid,
  alias_handle text not null,
  avatar_color text default '#14b8a6'::text,
  sender_user_id text not null,
  content text,
  media_url text,
  media_type text,
  voice_duration integer,
  reply_to_id uuid,
  reply_to_handle text,
  reply_to_snippet text,
  is_pinned boolean default false,
  created_at timestamp with time zone default now(),
  expires_at timestamp with time zone default (now() + '03:00:00'::interval)
);

create table public.drift_moderation_actions (
  id uuid default gen_random_uuid() not null,
  room_id text not null,
  action_type text not null,
  target_id text not null,
  reason text,
  moderator_user_id text not null,
  created_at timestamp with time zone default now()
);

create table public.drift_private_messages (
  id uuid default gen_random_uuid() not null,
  thread_id uuid not null,
  sender_user_id text not null,
  sender_alias_handle text not null,
  content text,
  media_url text,
  media_type text,
  voice_duration integer,
  created_at timestamp with time zone default now(),
  expires_at timestamp with time zone default (now() + '03:00:00'::interval)
);

create table public.drift_private_threads (
  id uuid default gen_random_uuid() not null,
  room_id text,
  alias_1_id uuid,
  alias_1_handle text not null,
  user_1_id text not null,
  alias_2_id uuid,
  alias_2_handle text not null,
  user_2_id text not null,
  status text default 'active'::text not null,
  created_at timestamp with time zone default now(),
  expires_at timestamp with time zone default (now() + '03:00:00'::interval)
);

create table public.drift_reveal_requests (
  id uuid default gen_random_uuid() not null,
  thread_id uuid not null,
  requester_user_id text not null,
  target_user_id text not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

create table public.drift_room_moderators (
  id uuid default gen_random_uuid() not null,
  room_id text not null,
  user_id text not null,
  role text default 'moderator'::text not null,
  created_at timestamp with time zone default now()
);

create table public.drift_room_presence (
  id uuid default gen_random_uuid() not null,
  room_id text not null,
  user_id text not null,
  alias_id uuid,
  alias_handle text not null,
  avatar_color text default '#14b8a6'::text,
  last_heartbeat timestamp with time zone default now(),
  joined_at timestamp with time zone default now()
);

create table public.drift_rooms (
  id text not null,
  name text not null,
  description text not null,
  color text not null,
  banner_url text,
  pinned_announcement text,
  created_at timestamp with time zone default now()
);

create table public.example_table_1 (
  id uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now()
);

create table public.example_table_2 (
  id uuid default gen_random_uuid() not null,
  created_at timestamp with time zone default now()
);

create table public.flash_event_rsvps (
  id uuid default gen_random_uuid() not null,
  event_id uuid not null,
  user_id uuid not null,
  created_at timestamp with time zone default now() not null
);

create table public.flash_events (
  id uuid default gen_random_uuid() not null,
  title text not null,
  description text,
  place_id text,
  secret_id text,
  starts_at timestamp with time zone default now() not null,
  ends_at timestamp with time zone not null,
  max_capacity integer default 50,
  kind text default 'limited_promo'::text not null,
  created_by uuid,
  created_at timestamp with time zone default now() not null
);

create table public.follows (
  id text default (gen_random_uuid())::text not null,
  follower_id text not null,
  following_id text not null,
  created_at timestamp with time zone default now() not null
);

create table public.guardian_profiles (
  profile_id text not null,
  guardian_type text not null,
  city text not null,
  bio text not null,
  pricing_mode text,
  rate numeric(10,2),
  currency text default 'USD'::text not null,
  linked_trail_ids text[] default '{}'::text[] not null,
  selfie_captured_at timestamp with time zone not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.guardian_reviews (
  id text not null,
  guardian_id text not null,
  user_id text not null,
  user_name text not null,
  user_avatar_url text,
  rating integer not null,
  comment character varying(111) not null,
  handshake_id text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.guardian_selfie_proofs (
  profile_id text not null,
  private_storage_path text not null,
  captured_at timestamp with time zone not null,
  updated_at timestamp with time zone default now() not null
);

create table public.handshakes (
  id text not null,
  user_id text not null,
  guardian_id text not null,
  action_type text not null,
  status text default 'active'::text,
  issued_at timestamp with time zone default now(),
  expires_at timestamp with time zone default (now() + '24:00:00'::interval)
);

create table public.notifications (
  id text not null,
  title text not null,
  message text not null,
  type text default 'system'::text,
  read boolean default false,
  action_label text,
  action_url text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.place_checkins (
  id uuid default gen_random_uuid() not null,
  place_id text not null,
  place_title text,
  place_category text,
  user_id uuid not null,
  user_name text,
  user_handle text,
  user_avatar text,
  distance_meters numeric not null,
  has_livecheck_receipt boolean default false,
  receipt_photo_url text,
  mayor_points integer default 1 not null,
  vq_rewarded integer default 0 not null,
  created_at timestamp with time zone default now() not null
);

create table public.place_meetups (
  id uuid default gen_random_uuid() not null,
  place_id text not null,
  place_title text not null,
  place_address text,
  place_category text,
  lat double precision,
  lng double precision,
  host_user_id uuid not null,
  host_name text not null,
  host_avatar text,
  title text not null,
  description text not null,
  photo_url text,
  starts_at timestamp with time zone not null,
  expires_at timestamp with time zone not null,
  max_capacity integer default 10 not null,
  attendee_ids uuid[] default '{}'::uuid[] not null,
  verified_arrived_ids uuid[] default '{}'::uuid[] not null,
  created_at timestamp with time zone default now() not null
);

create table public.place_promotions (
  id uuid default gen_random_uuid() not null,
  place_id text not null,
  place_title text not null,
  sponsor_user_id uuid not null,
  total_vq_funded integer not null,
  remaining_vq_pool integer not null,
  reward_per_checkin integer default 500 not null,
  status text default 'active'::text not null,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null
);

create table public.place_reviews (
  id text not null,
  place_id text not null,
  place_name text,
  rating integer default 5 not null,
  comment text not null,
  author_id text not null,
  author_name text,
  created_at timestamp with time zone default now()
);

create table public.place_validations (
  id uuid default gen_random_uuid() not null,
  place_id text not null,
  user_id uuid not null,
  verdict text not null,
  confidence_delta integer not null,
  resulting_confidence integer not null,
  vibe_tags text[] default '{}'::text[],
  comment text,
  distance_meters numeric not null,
  created_at timestamp with time zone default now() not null
);

create table public.places (
  id uuid default gen_random_uuid() not null,
  name text not null,
  category text default 'Spots'::text not null,
  description text,
  image_url text,
  address text,
  lat double precision not null,
  lng double precision not null,
  location geography(Point,4326) generated always as ((st_setsrid(st_makepoint(lng, lat), 4326))::geography) stored,
  vq_reward integer default 50,
  created_by text,
  created_at timestamp with time zone default now(),
  pulse_intensity integer default 8,
  rating numeric(3,1) default 4.5,
  reviews_count integer default 25,
  checkins_count integer default 18,
  vibe_confidence integer default 90,
  confirmations_count integer default 8,
  is_legendary boolean default false,
  phone text,
  price_band text,
  ai_match_score integer default 75
);

create table public.profile_preferences (
  profile_id text not null,
  telegram_handle text default ''::text not null,
  x_handle text default ''::text not null,
  preferred_contact_method text default 'none'::text not null,
  locale text default 'auto'::text not null,
  theme text default 'system'::text not null,
  privacy jsonb default '{}'::jsonb not null,
  notifications jsonb default '{}'::jsonb not null,
  accessibility jsonb default '{}'::jsonb not null,
  cozy_diary_mode boolean default false not null,
  polar_romance_opt_in boolean default false not null,
  updated_at timestamp with time zone default now() not null
);

create table public.profiles (
  id text not null,
  handle text not null,
  display_name text,
  photo_url text,
  points integer default 0,
  streaks integer default 0,
  account_type text default 'vibe'::text,
  cultural_passport jsonb default '[]'::jsonb,
  latitude double precision,
  longitude double precision,
  last_active timestamp with time zone default now(),
  created_at timestamp with time zone default now(),
  bio text default ''::text not null,
  interests text[] default '{}'::text[] not null,
  languages text[] default '{}'::text[] not null,
  city text default ''::text not null,
  area text default ''::text not null,
  cultural_identity text default ''::text not null,
  vibe_preferences text[] default '{}'::text[] not null,
  updated_at timestamp with time zone default now() not null
);

create table public.s00_test_identity_links (
  auth_user_id uuid not null,
  legacy_profile_id text not null,
  handle text not null,
  cohort_id text not null,
  source_refs jsonb not null,
  created_at timestamp with time zone default now() not null
);

create table public.share_media_assets (
  id uuid default gen_random_uuid() not null,
  owner_auth_user_id uuid not null,
  bucket_id text default 'media'::text not null,
  object_path text not null,
  media_kind text not null,
  mime_type text not null,
  size_bytes bigint not null,
  captured_at timestamp with time zone not null,
  created_at timestamp with time zone default now() not null
);

create table public.social_post_comments (
  id text default (gen_random_uuid())::text not null,
  post_id text not null,
  author_profile_id text not null,
  parent_comment_id text,
  content text not null,
  created_at timestamp with time zone default now() not null
);

create table public.social_post_reactions (
  id text default (gen_random_uuid())::text not null,
  post_id text not null,
  author_profile_id text not null,
  reaction_type text default 'like'::text not null,
  created_at timestamp with time zone default now() not null
);

create table public.social_posts (
  id text not null,
  user_id text not null,
  image_uri text,
  caption text,
  venue_name text,
  "timestamp" bigint,
  live_capture boolean default true,
  created_at timestamp with time zone default now(),
  content_kind text
);

create table public.tour_reservation_requests (
  id uuid default gen_random_uuid() not null,
  tour_id text not null,
  requester_profile_id text not null,
  requested_date date not null,
  requested_time time without time zone not null,
  party_size integer not null,
  note text default ''::text not null,
  status text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null
);

create table public.trail_media (
  id bigint generated by default as identity not null,
  created_at timestamp with time zone default now() not null,
  trail_id text not null,
  owner_auth_user_id uuid default auth.uid() not null,
  object_path text not null,
  sort_order integer default 0 not null,
  is_cover boolean default false not null
);

create table public.user_search_signals (
  user_id uuid not null,
  search_queries text[] default '{}'::text[],
  category_clicks jsonb default '{}'::jsonb,
  updated_at timestamp with time zone default now()
);

create table public.vibe_check_responses (
  id uuid default gen_random_uuid() not null,
  check_id text not null,
  responder_auth_user_id uuid not null,
  scene_media_id uuid not null,
  selfie_media_id uuid not null,
  submitted_at timestamp with time zone default now() not null
);

create table public.vibe_checks (
  id text not null,
  sender_id text not null,
  target_id text not null,
  venue_id text,
  venue_name text,
  status text default 'pending'::text,
  sender_photo_url text,
  receiver_photo_url text,
  expires_at timestamp with time zone,
  created_at timestamp with time zone default now()
);

create table public.vibe_comments (
  id text not null,
  post_id text,
  username text not null,
  avatar_url text,
  content text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.vibe_flash_events (
  id uuid default gen_random_uuid() not null,
  title text not null,
  description text not null,
  vibe_type text not null,
  place_id text,
  venue_name text not null,
  address text,
  lat double precision not null,
  lng double precision not null,
  creator_id uuid not null,
  creator_name text not null,
  creator_avatar text,
  photo_url text,
  starts_at timestamp with time zone not null,
  expires_at timestamp with time zone not null,
  entry_type text default 'Free'::text not null,
  entry_price_tnd text,
  entry_rules text,
  parking_transport_notes text,
  vq_hunt_pool integer default 0 not null,
  vq_reward_per_hunter integer default 500 not null,
  max_capacity integer default 20 not null,
  interested_ids uuid[] default '{}'::uuid[] not null,
  going_ids uuid[] default '{}'::uuid[] not null,
  verified_arrived_ids uuid[] default '{}'::uuid[] not null,
  claimed_reward_ids uuid[] default '{}'::uuid[] not null,
  created_at timestamp with time zone default now() not null
);

create table public.vibe_flash_window_responses (
  id uuid default gen_random_uuid() not null,
  window_id uuid not null,
  participant_auth_user_id uuid not null,
  scene_media_id uuid not null,
  selfie_media_id uuid not null,
  submitted_at timestamp with time zone default now() not null
);

create table public.vibe_flash_windows (
  id uuid default gen_random_uuid() not null,
  initiated_by_auth_user_id uuid not null,
  starts_at timestamp with time zone default now() not null,
  expires_at timestamp with time zone default (now() + '00:01:00'::interval) not null,
  status text default 'active'::text not null,
  created_at timestamp with time zone default now() not null
);

create table public.vibe_flashes (
  id text not null,
  user_id text not null,
  window_start bigint not null,
  expires_at bigint not null,
  status text default 'active'::text not null,
  response_photo_uri text,
  response_front_photo_uri text,
  response_latitude double precision,
  response_longitude double precision,
  response_timestamp bigint,
  created_at bigint not null
);

create table public.vibe_posts (
  id text not null,
  user_id text not null,
  username text not null,
  avatar_url text,
  caption text not null,
  image_url text,
  selfie_url text,
  lat numeric,
  lng numeric,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  reactions_count integer default 0,
  comments_count integer default 0
);

create table public.vibe_reactions (
  id uuid default uuid_generate_v4() not null,
  post_id text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table public.vibe_trails (
  id text not null,
  name text not null,
  story text,
  address text,
  category text default 'General'::text,
  vibe_tags jsonb default '[]'::jsonb,
  image_url text,
  latitude double precision,
  longitude double precision,
  author_id text not null,
  author_name text,
  city text,
  stops jsonb default '[]'::jsonb,
  total_stops integer default 1,
  total_estimated_minutes integer default 60,
  saves_count integer default 0,
  saved_by jsonb default '[]'::jsonb,
  adoptions_count integer default 0,
  forked_from_trail_id text,
  forked_from_author_name text,
  is_tour boolean default false,
  tour_details jsonb,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

create table public.vq_accounts (
  user_id uuid not null,
  available_balance numeric(18,4) default 0 not null,
  locked_balance numeric(18,4) default 0 not null,
  updated_at timestamp with time zone default now()
);

create table public.vq_admin_assignments (
  auth_user_id uuid not null,
  profile_id text not null,
  role text not null,
  active boolean default true not null,
  granted_at timestamp with time zone default now() not null,
  grant_reason text not null
);

create table public.vq_ledger (
  id text not null,
  user_id text not null,
  account_type text default 'user_wallet'::text,
  direction text not null,
  amount integer not null,
  balance_after integer not null,
  reason_code text not null,
  reference_id text,
  notes text,
  created_at timestamp with time zone default now()
);

create table public.vq_transactions (
  id uuid default gen_random_uuid() not null,
  idempotency_key text not null,
  from_user_id uuid,
  to_user_id uuid,
  amount numeric(18,4) not null,
  type text not null,
  status text default 'completed'::text not null,
  description text,
  metadata jsonb default '{}'::jsonb,
  created_at timestamp with time zone default now()
);

CREATE OR REPLACE FUNCTION private.vq_provision_auth_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_handle text;
  v_display text;
  v_photo text;
  v_bio text;
  v_city text;
  v_interests text[];
  v_contact text;
  v_x text;
  v_telegram text;
  v_cozy boolean;
  v_id text;
begin
  v_handle := lower(trim(coalesce(new.raw_user_meta_data->>'handle','')));
  v_display := trim(coalesce(new.raw_user_meta_data->>'display_name',''));
  if v_handle !~ '^[a-z0-9_]{3,32}$' or char_length(v_display) not between 1 and 80 then
    return new;
  end if;
  v_photo := left(trim(coalesce(new.raw_user_meta_data->>'photo_url','')),2048);
  if v_photo <> '' and v_photo !~* '^https?://' then v_photo := ''; end if;
  v_bio := left(trim(coalesce(new.raw_user_meta_data->>'bio','')),280);
  v_city := left(trim(coalesce(new.raw_user_meta_data->>'city','')),100);
  v_interests := array(
    select lower(left(trim(value),60))
    from jsonb_array_elements_text(
      case when jsonb_typeof(new.raw_user_meta_data->'interests')='array'
      then new.raw_user_meta_data->'interests' else '[]'::jsonb end
    ) as value
    where trim(value)<>''
    limit 30
  );
  v_telegram := left(trim(coalesce(new.raw_user_meta_data->>'telegram_handle','')),64);
  v_x := left(trim(coalesce(new.raw_user_meta_data->>'x_handle','')),64);
  v_contact := coalesce(new.raw_user_meta_data->>'preferred_contact_method','none');
  if v_contact not in ('none','telegram','x','email') then v_contact:='none'; end if;
  v_cozy := coalesce(new.raw_user_meta_data->>'cozy_diary_mode','false')='true';
  v_id := 'usr_'||new.id::text;
  insert into public.profiles(id,handle,display_name,account_type,photo_url,bio,city,interests)
  values (v_id,v_handle,v_display,'vibe',nullif(v_photo,''),v_bio,v_city,v_interests);
  insert into public.profile_preferences(profile_id,telegram_handle,x_handle,preferred_contact_method,cozy_diary_mode)
  values (v_id,v_telegram,v_x,v_contact,v_cozy);
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.cancel_flash_event_rsvp(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required.';
    END IF;

    DELETE FROM public.flash_event_rsvps WHERE event_id = p_event_id AND user_id = v_user_id;
    RETURN jsonb_build_object('success', true, 'status', 'cancelled');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.cleanup_expired_drift()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
BEGIN
    DELETE FROM public.drift_messages WHERE expires_at <= NOW();
    DELETE FROM public.drift_private_messages WHERE expires_at <= NOW();
    DELETE FROM public.drift_bottles WHERE expires_at <= NOW();
    DELETE FROM public.drift_room_presence WHERE last_heartbeat < (NOW() - INTERVAL '90 seconds');
    DELETE FROM public.drift_aliases WHERE expires_at <= NOW();
END;
$function$
;

CREATE OR REPLACE FUNCTION public.execute_vq_transfer(p_idempotency_key text, p_to_user_id uuid, p_amount numeric, p_type text, p_description text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
    v_sender_id UUID := auth.uid();
    v_sender_balance NUMERIC;
BEGIN
    IF v_sender_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required for VQ transfer.';
    END IF;

    IF p_amount <= 0 THEN
        RAISE EXCEPTION 'Transfer amount must be greater than zero.';
    END IF;

    IF v_sender_id = p_to_user_id THEN
        RAISE EXCEPTION 'Cannot transfer tokens to yourself.';
    END IF;

    -- Idempotency check
    IF EXISTS (SELECT 1 FROM public.vq_transactions WHERE idempotency_key = p_idempotency_key) THEN
        RETURN;
    END IF;

    -- Lock sender account and check balance
    SELECT available_balance INTO v_sender_balance
    FROM public.vq_accounts
    WHERE user_id = v_sender_id
    FOR UPDATE;

    IF v_sender_balance IS NULL OR v_sender_balance < p_amount THEN
        RAISE EXCEPTION 'Insufficient available VQ balance.';
    END IF;

    -- Ensure recipient account exists
    INSERT INTO public.vq_accounts (user_id, available_balance, updated_at)
    VALUES (p_to_user_id, 0, NOW())
    ON CONFLICT (user_id) DO NOTHING;

    -- Debit sender
    UPDATE public.vq_accounts
    SET available_balance = available_balance - p_amount,
        updated_at = NOW()
    WHERE user_id = v_sender_id;

    -- Credit recipient
    UPDATE public.vq_accounts
    SET available_balance = available_balance + p_amount,
        updated_at = NOW()
    WHERE user_id = p_to_user_id;

    -- Log transaction
    INSERT INTO public.vq_transactions (
        idempotency_key,
        from_user_id,
        to_user_id,
        amount,
        type,
        status,
        description,
        created_at
    ) VALUES (
        p_idempotency_key,
        v_sender_id,
        p_to_user_id,
        p_amount,
        p_type,
        'completed',
        p_description,
        NOW()
    );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.get_nearby_places(user_lat double precision, user_lng double precision, radius_meters integer DEFAULT 23000)
 RETURNS TABLE(id uuid, name text, category text, description text, image_url text, address text, lat double precision, lng double precision, vq_reward integer, distance_m double precision)
 LANGUAGE sql
 STABLE
AS $function$
  SELECT
    p.id,
    p.name,
    p.category,
    p.description,
    p.image_url,
    p.address,
    p.lat,
    p.lng,
    p.vq_reward,
    ST_Distance(
      p.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) AS distance_m
  FROM public.places p
  WHERE ST_DWithin(
    p.location,
    ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
    radius_meters
  )
  ORDER BY distance_m
  LIMIT 80;
$function$
;

CREATE OR REPLACE FUNCTION public.join_flash_event(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_event RECORD;
    v_current_count INT;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required to join Flash Event.';
    END IF;

    -- Lock event row for concurrency check
    SELECT * INTO v_event FROM public.flash_events WHERE id = p_event_id FOR UPDATE;
    IF v_event IS NULL OR v_event.ends_at <= NOW() THEN
        RETURN jsonb_build_object('success', false, 'error', 'Event is not active or has expired.');
    END IF;

    -- Enforce idempotency (joining twice returns success without duplicating)
    IF EXISTS (SELECT 1 FROM public.flash_event_rsvps WHERE event_id = p_event_id AND user_id = v_user_id) THEN
        RETURN jsonb_build_object('success', true, 'status', 'already_joined');
    END IF;

    -- Enforce capacity
    SELECT COUNT(*) INTO v_current_count FROM public.flash_event_rsvps WHERE event_id = p_event_id;
    IF v_event.max_capacity IS NOT NULL AND v_current_count >= v_event.max_capacity THEN
        RETURN jsonb_build_object('success', false, 'error', 'Flash Event is at full capacity.');
    END IF;

    INSERT INTO public.flash_event_rsvps (event_id, user_id) VALUES (p_event_id, v_user_id);
    RETURN jsonb_build_object('success', true, 'status', 'joined');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.provision_user_vq_wallet()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_created UUID;
BEGIN
    -- Only create wallets for actual newly registered Auth users.
    -- Never trust user-editable account-type metadata.
    INSERT INTO public.vq_accounts (
        user_id,
        available_balance,
        locked_balance,
        updated_at
    )
    VALUES (
        NEW.id,
        1000,
        0,
        now()
    )
    ON CONFLICT (user_id) DO NOTHING
    RETURNING user_id INTO v_created;

    -- Award exactly once, only when the wallet was created.
    IF v_created IS NOT NULL THEN
        INSERT INTO public.vq_transactions (
            idempotency_key,
            from_user_id,
            to_user_id,
            amount,
            type,
            status,
            description,
            metadata,
            created_at
        )
        VALUES (
            'signup-reward-' || NEW.id::text,
            NULL,
            NEW.id,
            1000,
            'reward',
            'completed',
            'Standard signup reward: 1000 VQ',
            jsonb_build_object('source', 'signup'),
            now()
        );
    END IF;

    RETURN NEW;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rpc_claim_vibe_flash_hunt(p_flash_id uuid, p_user_id uuid, p_distance_meters numeric, p_livecheck_photo_url text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_flash RECORD;
  v_reward INTEGER;
  v_claimed UUID[];
  v_arrived UUID[];
BEGIN
  IF p_distance_meters > 33 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Must be within 33 meters to claim Vibe Flash hunt reward.');
  END IF;

  SELECT * INTO v_flash FROM public.vibe_flash_events WHERE id = p_flash_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Vibe Flash event not found.');
  END IF;

  v_arrived := COALESCE(v_flash.verified_arrived_ids, '{}'::uuid[]);
  IF NOT (p_user_id = ANY(v_arrived)) THEN
    v_arrived := array_append(v_arrived, p_user_id);
  END IF;

  v_reward := COALESCE(v_flash.vq_reward_per_hunter, 500);
  v_claimed := COALESCE(v_flash.claimed_reward_ids, '{}'::uuid[]);

  IF p_livecheck_photo_url IS NOT NULL AND v_flash.vq_hunt_pool >= v_reward AND NOT (p_user_id = ANY(v_claimed)) THEN
    v_claimed := array_append(v_claimed, p_user_id);

    UPDATE public.vibe_flash_events
    SET vq_hunt_pool = vq_hunt_pool - v_reward,
        verified_arrived_ids = v_arrived,
        claimed_reward_ids = v_claimed
    WHERE id = p_flash_id;

    INSERT INTO public.vq_accounts (user_id, available_balance, locked_balance, updated_at)
    VALUES (p_user_id, v_reward, 0, NOW())
    ON CONFLICT (user_id) DO UPDATE
    SET available_balance = public.vq_accounts.available_balance + v_reward,
        updated_at = NOW();

    INSERT INTO public.vq_transactions (idempotency_key, from_user_id, to_user_id, amount, type, status, description)
    VALUES (gen_random_uuid()::text, '00000000-0000-0000-0000-000000000000'::uuid, p_user_id, v_reward, 'earned', 'completed', 'Vibe Flash Hunt reward for ' || v_flash.title);

    RETURN jsonb_build_object('success', true, 'vq_awarded', v_reward);
  ELSE
    UPDATE public.vibe_flash_events
    SET verified_arrived_ids = v_arrived
    WHERE id = p_flash_id;

    RETURN jsonb_build_object('success', true, 'vq_awarded', 0, 'message', 'Arrival verified (no VQ reward claimed or pool depleted).');
  END IF;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rpc_fund_place_promotion(p_place_id text, p_place_title text, p_user_id uuid, p_vq_amount integer, p_reward_per_checkin integer DEFAULT 500)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_current_bal INTEGER;
  v_promo_id UUID;
BEGIN
  IF p_vq_amount <= 0 OR p_reward_per_checkin <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid promotion amount.');
  END IF;

  SELECT available_balance INTO v_current_bal
  FROM public.vq_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF COALESCE(v_current_bal, 0) < p_vq_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient VQ balance in Purse.');
  END IF;

  UPDATE public.vq_accounts
  SET available_balance = available_balance - p_vq_amount,
      updated_at = NOW()
  WHERE user_id = p_user_id;

  INSERT INTO public.vq_transactions (idempotency_key, from_user_id, to_user_id, amount, type, status, description)
  VALUES (gen_random_uuid()::text, p_user_id, '00000000-0000-0000-0000-000000000000'::uuid, p_vq_amount, 'spend', 'completed', 'Funded promotion for ' || p_place_title);

  INSERT INTO public.place_promotions (place_id, place_title, sponsor_user_id, total_vq_funded, remaining_vq_pool, reward_per_checkin, status)
  VALUES (p_place_id, p_place_title, p_user_id, p_vq_amount, p_vq_amount, p_reward_per_checkin, 'active')
  RETURNING id INTO v_promo_id;

  RETURN jsonb_build_object('success', true, 'promotion_id', v_promo_id);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rpc_get_unified_vibe_flash_board()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_flashes JSONB;
  v_meetups JSONB;
BEGIN
  SELECT json_agg(to_jsonb(f)) INTO v_flashes
  FROM (
    SELECT * FROM public.vibe_flash_events
    WHERE expires_at > NOW()
    ORDER BY starts_at ASC
  ) f;

  SELECT json_agg(to_jsonb(m)) INTO v_meetups
  FROM (
    SELECT * FROM public.place_meetups
    WHERE starts_at <= NOW() + INTERVAL '60 minutes'
      AND expires_at > NOW()
    ORDER BY starts_at ASC
  ) m;

  RETURN jsonb_build_object(
    'vibe_flashes', COALESCE(v_flashes, '[]'::jsonb),
    'upcoming_meetups', COALESCE(v_meetups, '[]'::jsonb)
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rpc_get_venue_mayor_and_badges(p_place_id text, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_mayor RECORD;
  v_total_checkins INTEGER := 0;
  v_unique_places INTEGER := 0;
  v_food_checkins INTEGER := 0;
  v_night_checkins INTEGER := 0;
  v_culture_checkins INTEGER := 0;
  v_explorer_rank TEXT := 'Newcomer';
  v_badges JSONB;
BEGIN
  SELECT user_id, user_name, user_avatar, SUM(mayor_points) as total_points
  INTO v_mayor
  FROM public.place_checkins
  WHERE place_id = p_place_id
  GROUP BY user_id, user_name, user_avatar
  ORDER BY total_points DESC, MAX(created_at) DESC
  LIMIT 1;

  SELECT
    COUNT(*),
    COUNT(DISTINCT place_id),
    COUNT(*) FILTER (WHERE LOWER(COALESCE(place_category, '')) IN ('food', 'cafe', 'cafés', 'restaurant', 'bakery')),
    COUNT(*) FILTER (WHERE LOWER(COALESCE(place_category, '')) IN ('night owl', 'night_owl', 'bar', 'lounge', 'club')),
    COUNT(*) FILTER (WHERE LOWER(COALESCE(place_category, '')) IN ('culture', 'art', 'museum', 'spots'))
  INTO v_total_checkins, v_unique_places, v_food_checkins, v_night_checkins, v_culture_checkins
  FROM public.place_checkins
  WHERE user_id = p_user_id;

  v_explorer_rank := CASE
    WHEN v_total_checkins >= 20 THEN 'Vibe Legend'
    WHEN v_total_checkins >= 8 THEN 'Pathfinder'
    WHEN v_total_checkins >= 3 THEN 'Explorer'
    WHEN v_total_checkins >= 1 THEN 'Wanderer'
    ELSE 'Newcomer'
  END;

  v_badges := jsonb_build_object(
    'caffeine_fiend', jsonb_build_object('unlocked', v_food_checkins >= 3, 'progress', LEAST(3, v_food_checkins), 'target', 3),
    'gourmet_scout', jsonb_build_object('unlocked', v_food_checkins >= 2, 'progress', LEAST(2, v_food_checkins), 'target', 2),
    'night_mayor', jsonb_build_object('unlocked', v_night_checkins >= 2, 'progress', LEAST(2, v_night_checkins), 'target', 2),
    'culture_vulture', jsonb_build_object('unlocked', v_culture_checkins >= 2, 'progress', LEAST(2, v_culture_checkins), 'target', 2),
    'vibe_vanguard', jsonb_build_object('unlocked', v_unique_places >= 5, 'progress', LEAST(5, v_unique_places), 'target', 5)
  );

  RETURN jsonb_build_object(
    'mayor', CASE WHEN v_mayor.user_id IS NOT NULL THEN jsonb_build_object(
      'user_id', v_mayor.user_id,
      'name', v_mayor.user_name,
      'avatar', v_mayor.user_avatar,
      'points', v_mayor.total_points
    ) ELSE NULL END,
    'user_checkins_count', v_total_checkins,
    'explorer_rank', v_explorer_rank,
    'badges', v_badges
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rpc_submit_checkin_and_validation(p_place_id text, p_place_title text, p_place_category text, p_user_id uuid, p_user_name text, p_user_handle text, p_user_avatar text, p_distance_meters numeric, p_verdict text, p_initial_rating numeric, p_has_livecheck_receipt boolean, p_receipt_photo_url text, p_vibe_tags text[] DEFAULT '{}'::text[], p_comment text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_last_checkin TIMESTAMPTZ;
  v_latest_conf INTEGER;
  v_confidence_delta INTEGER;
  v_computed_confidence INTEGER;
  v_vq_reward INTEGER := 0;
  v_mayor_pts INTEGER := 1;
  v_promo RECORD;
BEGIN
  IF p_distance_meters > 33 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Must be within 33 meters to check-in or validate.');
  END IF;

  SELECT created_at INTO v_last_checkin
  FROM public.place_checkins
  WHERE user_id = p_user_id AND place_id = p_place_id AND created_at > NOW() - INTERVAL '12 hours'
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'You already checked in here within the last 12 hours.');
  END IF;

  SELECT resulting_confidence INTO v_latest_conf
  FROM public.place_validations
  WHERE place_id = p_place_id
  ORDER BY created_at DESC
  LIMIT 1;

  IF p_verdict = 'yes' THEN
    v_confidence_delta := 15;
  ELSE
    v_confidence_delta := -25;
  END IF;

  IF v_latest_conf IS NOT NULL THEN
    v_computed_confidence := v_latest_conf + v_confidence_delta;
  ELSE
    v_computed_confidence := ROUND(COALESCE(p_initial_rating, 4.2) * 20) + v_confidence_delta;
  END IF;

  v_computed_confidence := GREATEST(10, LEAST(100, v_computed_confidence));

  INSERT INTO public.place_validations (place_id, user_id, verdict, confidence_delta, resulting_confidence, vibe_tags, comment, distance_meters)
  VALUES (p_place_id, p_user_id, p_verdict, v_confidence_delta, v_computed_confidence, p_vibe_tags, p_comment, p_distance_meters);

  IF p_has_livecheck_receipt AND p_receipt_photo_url IS NOT NULL AND p_distance_meters <= 33 THEN
    v_vq_reward := 500;
    v_mayor_pts := 2;

    SELECT * INTO v_promo
    FROM public.place_promotions
    WHERE place_id = p_place_id AND status = 'active' AND remaining_vq_pool >= 500
    ORDER BY created_at ASC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.place_promotions
      SET remaining_vq_pool = remaining_vq_pool - 500,
          status = CASE WHEN remaining_vq_pool - 500 <= 0 THEN 'depleted' ELSE 'active' END,
          updated_at = NOW()
      WHERE id = v_promo.id;
    END IF;

    INSERT INTO public.vq_accounts (user_id, available_balance, locked_balance, updated_at)
    VALUES (p_user_id, 500, 0, NOW())
    ON CONFLICT (user_id) DO UPDATE
    SET available_balance = public.vq_accounts.available_balance + 500,
        updated_at = NOW();

    INSERT INTO public.vq_transactions (idempotency_key, from_user_id, to_user_id, amount, type, status, description)
    VALUES (gen_random_uuid()::text, '00000000-0000-0000-0000-000000000000'::uuid, p_user_id, 500, 'earned', 'completed', 'LiveCheck receipt reward at ' || p_place_title);
  END IF;

  INSERT INTO public.place_checkins (place_id, place_title, place_category, user_id, user_name, user_handle, user_avatar, distance_meters, has_livecheck_receipt, receipt_photo_url, mayor_points, vq_rewarded)
  VALUES (p_place_id, p_place_title, p_place_category, p_user_id, p_user_name, p_user_handle, p_user_avatar, p_distance_meters, p_has_livecheck_receipt, p_receipt_photo_url, v_mayor_pts, v_vq_reward);

  RETURN jsonb_build_object(
    'success', true,
    'resulting_confidence', v_computed_confidence,
    'vq_rewarded', v_vq_reward,
    'mayor_points', v_mayor_pts
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rpc_toggle_meetup_rsvp(p_meetup_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_meetup RECORD;
  v_attendees UUID[];
  v_is_attending BOOLEAN;
  v_len INTEGER;
BEGIN
  SELECT * INTO v_meetup FROM public.place_meetups WHERE id = p_meetup_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Meetup not found');
  END IF;

  v_attendees := COALESCE(v_meetup.attendee_ids, '{}'::uuid[]);
  IF p_user_id = ANY(v_attendees) THEN
    v_attendees := array_remove(v_attendees, p_user_id);
    v_is_attending := false;
  ELSE
    v_len := COALESCE(array_length(v_attendees, 1), 0);
    IF v_len >= v_meetup.max_capacity THEN
      RETURN jsonb_build_object('success', false, 'error', 'Meetup is at full capacity');
    END IF;
    v_attendees := array_append(v_attendees, p_user_id);
    v_is_attending := true;
  END IF;

  UPDATE public.place_meetups SET attendee_ids = v_attendees WHERE id = p_meetup_id;

  RETURN jsonb_build_object('success', true, 'is_attending', v_is_attending, 'attendee_count', COALESCE(array_length(v_attendees, 1), 0));
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rpc_toggle_vibe_flash_rsvp(p_flash_id uuid, p_user_id uuid, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_flash RECORD;
  v_interested UUID[];
  v_going UUID[];
  v_status_result TEXT;
  v_going_len INTEGER;
BEGIN
  SELECT * INTO v_flash FROM public.vibe_flash_events WHERE id = p_flash_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Vibe flash event not found');
  END IF;

  v_interested := COALESCE(v_flash.interested_ids, '{}'::uuid[]);
  v_going := COALESCE(v_flash.going_ids, '{}'::uuid[]);

  IF p_mode = 'going' THEN
    IF p_user_id = ANY(v_going) THEN
      v_going := array_remove(v_going, p_user_id);
      v_status_result := 'none';
    ELSE
      v_going_len := COALESCE(array_length(v_going, 1), 0);
      IF v_going_len >= v_flash.max_capacity THEN
        RETURN jsonb_build_object('success', false, 'error', 'Vibe flash event is at full capacity');
      END IF;
      v_going := array_append(v_going, p_user_id);
      v_interested := array_remove(v_interested, p_user_id);
      v_status_result := 'going';
    END IF;
  ELSIF p_mode = 'interested' THEN
    IF p_user_id = ANY(v_interested) THEN
      v_interested := array_remove(v_interested, p_user_id);
      v_status_result := 'none';
    ELSE
      v_interested := array_append(v_interested, p_user_id);
      v_going := array_remove(v_going, p_user_id);
      v_status_result := 'interested';
    END IF;
  END IF;

  UPDATE public.vibe_flash_events
  SET interested_ids = v_interested, going_ids = v_going
  WHERE id = p_flash_id;

  RETURN jsonb_build_object(
    'success', true,
    'status', v_status_result,
    'going_count', COALESCE(array_length(v_going, 1), 0),
    'interested_count', COALESCE(array_length(v_interested, 1), 0)
  );
END;
$function$
;

CREATE OR REPLACE FUNCTION public.rsvp_flash_event(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_user_id UUID := auth.uid();
    v_event RECORD;
    v_current_count INT;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required to RSVP.';
    END IF;

    -- Lock event row for concurrency check
    SELECT * INTO v_event FROM public.flash_events WHERE id = p_event_id FOR UPDATE;
    IF v_event IS NULL OR v_event.ends_at <= NOW() THEN
        RETURN jsonb_build_object('success', false, 'error', 'Event is not active or has expired.');
    END IF;

    -- Check if already RSVP'd (allow idempotent success or toggle)
    IF EXISTS (SELECT 1 FROM public.flash_event_rsvps WHERE event_id = p_event_id AND user_id = v_user_id) THEN
        DELETE FROM public.flash_event_rsvps WHERE event_id = p_event_id AND user_id = v_user_id;
        RETURN jsonb_build_object('success', true, 'status', 'cancelled');
    END IF;

    -- Enforce capacity
    SELECT COUNT(*) INTO v_current_count FROM public.flash_event_rsvps WHERE event_id = p_event_id;
    IF v_event.max_capacity IS NOT NULL AND v_current_count >= v_event.max_capacity THEN
        RETURN jsonb_build_object('success', false, 'error', 'Flash Event is at full capacity.');
    END IF;

    INSERT INTO public.flash_event_rsvps (event_id, user_id) VALUES (p_event_id, v_user_id);
    RETURN jsonb_build_object('success', true, 'status', 'joined');
END;
$function$
;

CREATE OR REPLACE FUNCTION public.vq_register_guardian(p_profile_id text, p_guardian_type text, p_city text, p_bio text, p_pricing_mode text, p_rate numeric, p_linked_trail_ids text[], p_selfie_path text)
 RETURNS guardian_profiles
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_auth uuid := auth.uid();
  v_profile public.profiles%rowtype;
  v_guardian public.guardian_profiles%rowtype;
  v_now timestamptz := clock_timestamp();
  v_paths text[] := coalesce(p_linked_trail_ids, '{}');
begin
  if v_auth is null then raise exception 'Authentication required.' using errcode = '42501'; end if;
  select * into v_profile from public.profiles where id = p_profile_id;
  if not found then raise exception 'Profile not found.' using errcode = '23503'; end if;
  if not (
    p_profile_id = 'usr_' || v_auth::text
    or p_profile_id = v_auth::text
    or exists (select 1 from public.s00_test_identity_links l
       where l.auth_user_id = v_auth and l.legacy_profile_id = p_profile_id)
  ) then raise exception 'Profile is not owned by current user.' using errcode = '42501'; end if;
  if p_guardian_type not in ('local','pro') then raise exception 'Invalid Guardian role.'; end if;
  if p_guardian_type = 'pro' and v_profile.account_type is distinct from 'pro'
    then raise exception 'Pro Guardian requires an eligible existing Pro profile.' using errcode = '42501'; end if;
  if p_city is null or length(trim(p_city)) not between 1 and 100
     or p_bio is null or length(trim(p_bio)) not between 1 and 2000
     then raise exception 'Enter a valid city and bio.'; end if;
  if p_guardian_type = 'pro' and (
    p_pricing_mode is null or p_pricing_mode not in ('hourly','flat')
    or p_rate is null or p_rate not between 10 and 500
  ) then raise exception 'Valid Pro Guardian pricing is required.'; end if;
  if array_length(v_paths, 1) is not null and
     (select count(distinct id) from public.vibe_trails where id = any(v_paths))
       <> (select count(distinct val) from unnest(v_paths) as val)
     then raise exception 'Guardian linked Trail does not exist.'; end if;
  if p_selfie_path is null
     or p_selfie_path not like v_auth::text || '/guardians/%'
     or not exists (
       select 1 from storage.objects o
       where o.bucket_id = 'media' and o.name = p_selfie_path
         and o.owner_id = v_auth::text and o.created_at >= v_now - interval '10 minutes'
     )
     then raise exception 'Recent owned selfie upload is required.' using errcode = '42501'; end if;
  insert into public.guardian_profiles
    (profile_id,guardian_type,city,bio,pricing_mode,rate,linked_trail_ids,selfie_captured_at,created_at,updated_at)
  values
    (p_profile_id,p_guardian_type,trim(p_city),trim(p_bio),
      case when p_guardian_type='pro' then p_pricing_mode else null end,
      case when p_guardian_type='pro' then p_rate else null end,v_paths,v_now,v_now,v_now)
  on conflict (profile_id) do update
    set guardian_type=excluded.guardian_type,city=excluded.city,bio=excluded.bio,
      pricing_mode=excluded.pricing_mode,rate=excluded.rate,
      linked_trail_ids=excluded.linked_trail_ids,
      selfie_captured_at=excluded.selfie_captured_at,updated_at=excluded.updated_at
  returning * into v_guardian;
  insert into public.guardian_selfie_proofs(profile_id,private_storage_path,captured_at,updated_at)
  values(p_profile_id,p_selfie_path,v_now,v_now)
  on conflict (profile_id) do update
    set private_storage_path=excluded.private_storage_path,
        captured_at=excluded.captured_at,updated_at=excluded.updated_at;
  return v_guardian;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.vq_trail_media_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_author text;
  v_legacy_cover text;
  v_limit integer;
  v_is_admin boolean;
  v_prefix text;
  v_mime text;
  v_size bigint;
begin
  if v_uid is null then
    raise exception 'Authentication required for Trail media' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    if new.trail_id is distinct from old.trail_id
      or new.object_path is distinct from old.object_path
      or new.owner_auth_user_id is distinct from old.owner_auth_user_id then
      raise exception 'Trail media ownership is immutable' using errcode = '42501';
    end if;
  end if;
  select t.author_id, t.image_url into v_author, v_legacy_cover
    from public.vibe_trails t where t.id = new.trail_id for update;
  if not found then raise exception 'Trail not found' using errcode = '23503'; end if;
  if not (
    v_author = v_uid::text or v_author = 'usr_' || v_uid::text
    or exists (
      select 1 from public.s00_test_identity_links l
      where l.auth_user_id = v_uid and l.legacy_profile_id = v_author
    )
  ) then
    raise exception 'Only the Trail creator may edit its gallery' using errcode = '42501';
  end if;
  if new.owner_auth_user_id is distinct from v_uid then
    raise exception 'Media owner must match the authenticated user' using errcode = '42501';
  end if;
  v_prefix := v_uid::text || '/trails/' || new.trail_id || '/';
  if left(new.object_path, length(v_prefix)) <> v_prefix then
    raise exception 'Trail media must use the creator-owned Trail path' using errcode = '42501';
  end if;
  select o.metadata->>'mimetype', (o.metadata->>'size')::bigint
    into v_mime, v_size
    from storage.objects o
    where o.bucket_id = 'media' and o.name = new.object_path and o.owner_id = v_uid::text;
  if not found then
    raise exception 'Uploaded media object was not found' using errcode = '22023';
  end if;
  if v_mime not in ('image/jpeg', 'image/png', 'image/webp')
    or v_mime is null or v_size is null or v_size < 1 or v_size > 5242880 then
    raise exception 'Trail media must be a JPG, PNG or WebP image of at most 5 MB' using errcode = '22023';
  end if;

  if tg_op = 'INSERT' then
    select exists(
      select 1 from public.vq_admin_assignments a
      where a.auth_user_id = v_uid and a.active and a.role = 'platform_admin'
    ) into v_is_admin;
    select case
      when v_is_admin or coalesce(p.account_type, 'vibe') in ('pro', 'business') then 6
      else 3
    end into v_limit
    from public.profiles p where p.id = v_author;
    if v_limit is null then
      raise exception 'Verified Trail author profile not found' using errcode = '42501';
    end if;
    if ((select count(*) from public.trail_media m where m.trail_id = new.trail_id)
      + (case when nullif(btrim(coalesce(v_legacy_cover, '')), '') is null then 0 else 1 end))
      >= v_limit then
      raise exception 'Trail photo limit reached' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.vq_trail_media_legacy_cover_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_limit integer;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select exists(
    select 1 from public.vq_admin_assignments a
    where a.auth_user_id = v_uid and a.active and a.role = 'platform_admin'
  ) into v_is_admin;
  select case
    when v_is_admin or coalesce(p.account_type, 'vibe') in ('pro', 'business') then 6
    else 3 end into v_limit
  from public.profiles p where p.id = new.author_id;
  if v_limit is null then
    raise exception 'Verified Trail author profile not found' using errcode = '42501';
  end if;
  select count(*) into v_count from public.trail_media m where m.trail_id = new.id;
  if v_count + (case when nullif(btrim(coalesce(new.image_url, '')), '') is null
    then 0 else 1 end) > v_limit then
    raise exception 'Trail photo limit reached' using errcode = '22023';
  end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.vq_trail_write_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_auth text := auth.uid()::text;
  v_owned_ids text[];
  v_is_owner boolean;
  v_before_other jsonb;
  v_after_other jsonb;
  v_before_own integer;
  v_after_own integer;
begin
  if v_auth is null then
    raise exception 'Authentication required to modify a Trail' using errcode='42501';
  end if;
  select array[v_auth,'usr_'||v_auth] ||
    coalesce((select array_agg(l.legacy_profile_id)
      from public.s00_test_identity_links l
      where l.auth_user_id=v_auth::uuid),array[]::text[])
  into v_owned_ids;

  if new.saved_by is null then new.saved_by := '[]'::jsonb; end if;
  if jsonb_typeof(new.saved_by) <> 'array' then
    raise exception 'Trail saves must be an array' using errcode='22023';
  end if;

  if tg_op = 'INSERT' then
    if not (new.author_id = any(v_owned_ids)) then
      raise exception 'Trail author must be the current authenticated profile' using errcode='42501';
    end if;
    if coalesce(new.saves_count,0) <> 0 or new.saved_by <> '[]'::jsonb then
      raise exception 'New Trails cannot fabricate saves' using errcode='42501';
    end if;
  elsif tg_op = 'UPDATE' then
    v_is_owner := old.author_id = any(v_owned_ids);
    if new.id is distinct from old.id or new.author_id is distinct from old.author_id
      or new.forked_from_trail_id is distinct from old.forked_from_trail_id then
      raise exception 'Trail ownership and lineage cannot be reassigned' using errcode='42501';
    end if;
    if not v_is_owner and
      (to_jsonb(new)-'saved_by'-'saves_count'-'updated_at') is distinct from
      (to_jsonb(old)-'saved_by'-'saves_count'-'updated_at') then
      raise exception 'Only the author can modify this Trail' using errcode='42501';
    end if;
    if new.saved_by is distinct from old.saved_by
      or new.saves_count is distinct from old.saves_count then
      select coalesce(jsonb_agg(x.value order by x.value),'[]'::jsonb)
        into v_before_other from jsonb_array_elements_text(coalesce(old.saved_by,'[]'::jsonb)) as x(value)
        where not (x.value=any(v_owned_ids));
      select coalesce(jsonb_agg(x.value order by x.value),'[]'::jsonb)
        into v_after_other from jsonb_array_elements_text(new.saved_by) as x(value)
        where not (x.value=any(v_owned_ids));
      if v_before_other is distinct from v_after_other then
        raise exception 'Cannot change another user Trail save' using errcode='42501';
      end if;
      select count(*) into v_before_own
        from jsonb_array_elements_text(coalesce(old.saved_by,'[]'::jsonb)) as x(value)
        where x.value=any(v_owned_ids);
      select count(*) into v_after_own
        from jsonb_array_elements_text(new.saved_by) as x(value)
        where x.value=any(v_owned_ids);
      if v_before_own>1 or v_after_own>1 or
        abs(v_before_own-v_after_own)<>1 or
        new.saves_count <> old.saves_count + (v_after_own-v_before_own) then
        raise exception 'Only your own Trail save may be toggled' using errcode='42501';
      end if;
    end if;
  end if;

  if coalesce(new.is_tour,false)
    and (tg_op='INSERT' or (tg_op='UPDATE' and
       (new.is_tour is distinct from old.is_tour or new.tour_details is distinct from old.tour_details)))
    and not exists(select 1 from public.profiles p where p.id=any(v_owned_ids)
      and p.account_type in ('pro','business')) then
      raise exception 'Only Pro or Business accounts can publish Tours' using errcode='42501';
  end if;

  if tg_op='INSERT' and new.forked_from_trail_id is not null
    and not exists(select 1 from public.vibe_trails p where p.id=new.forked_from_trail_id) then
      raise exception 'Parent Trail not found' using errcode='23503';
  end if;
  return new;
end;
$function$
;

alter table public.activity add constraint activity_pkey PRIMARY KEY (id);

alter table public.city_pulses add constraint city_pulses_city_key UNIQUE (city);

alter table public.city_pulses add constraint city_pulses_pkey PRIMARY KEY (id);

alter table public.community_members add constraint community_members_pkey PRIMARY KEY (id);

alter table public.confirmed_vibes add constraint confirmed_vibes_no_self CHECK ((user_1_id <> user_2_id));

alter table public.confirmed_vibes add constraint confirmed_vibes_origin_pull_id_key UNIQUE (origin_pull_id);

alter table public.confirmed_vibes add constraint confirmed_vibes_pkey PRIMARY KEY (id);

alter table public.connection_pulls add constraint connection_pulls_no_self CHECK ((sender_id <> recipient_id));

alter table public.connection_pulls add constraint connection_pulls_pkey PRIMARY KEY (id);

alter table public.connection_pulls add constraint connection_pulls_reason_length CHECK (((reason IS NULL) OR (length(reason) <= 2000)));

alter table public.connection_pulls add constraint connection_pulls_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'passed'::text, 'cancelled'::text])));

alter table public.direct_messages add constraint direct_messages_pkey PRIMARY KEY (id);

alter table public.drift_aliases add constraint drift_aliases_pkey PRIMARY KEY (id);

alter table public.drift_aliases add constraint uq_drift_room_user_alias UNIQUE (room_id, user_id);

alter table public.drift_bottles add constraint drift_bottles_pkey PRIMARY KEY (id);

alter table public.drift_emojis add constraint drift_emojis_animation_type_check CHECK ((animation_type = ANY (ARRAY['pulse'::text, 'bounce'::text, 'spin'::text, 'shake'::text, 'glow'::text, 'float'::text, 'flame'::text])));

alter table public.drift_emojis add constraint drift_emojis_category_check CHECK ((category = ANY (ARRAY['animated'::text, 'vibes'::text, 'smiles'::text, 'gestures'::text, 'symbols'::text])));

alter table public.drift_emojis add constraint drift_emojis_pkey PRIMARY KEY (id);

alter table public.drift_message_reactions add constraint drift_message_reactions_pkey PRIMARY KEY (id);

alter table public.drift_message_reactions add constraint uq_drift_reaction UNIQUE (message_id, alias_handle, emoji);

alter table public.drift_messages add constraint drift_messages_media_type_check CHECK ((media_type = ANY (ARRAY['photo'::text, 'voice'::text, NULL::text])));

alter table public.drift_messages add constraint drift_messages_pkey PRIMARY KEY (id);

alter table public.drift_moderation_actions add constraint drift_moderation_actions_action_type_check CHECK ((action_type = ANY (ARRAY['pin'::text, 'unpin'::text, 'delete_message'::text, 'mute'::text, 'ban'::text, 'report'::text])));

alter table public.drift_moderation_actions add constraint drift_moderation_actions_pkey PRIMARY KEY (id);

alter table public.drift_private_messages add constraint drift_private_messages_media_type_check CHECK ((media_type = ANY (ARRAY['photo'::text, 'voice'::text, NULL::text])));

alter table public.drift_private_messages add constraint drift_private_messages_pkey PRIMARY KEY (id);

alter table public.drift_private_threads add constraint drift_private_threads_pkey PRIMARY KEY (id);

alter table public.drift_private_threads add constraint drift_private_threads_status_check CHECK ((status = ANY (ARRAY['active'::text, 'closed'::text, 'blocked'::text])));

alter table public.drift_private_threads add constraint uq_drift_private_thread_users UNIQUE (room_id, user_1_id, user_2_id);

alter table public.drift_reveal_requests add constraint drift_reveal_requests_pkey PRIMARY KEY (id);

alter table public.drift_reveal_requests add constraint drift_reveal_requests_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'declined'::text])));

alter table public.drift_reveal_requests add constraint uq_drift_reveal_thread_req UNIQUE (thread_id, requester_user_id);

alter table public.drift_room_moderators add constraint drift_room_moderators_pkey PRIMARY KEY (id);

alter table public.drift_room_moderators add constraint uq_drift_room_mod UNIQUE (room_id, user_id);

alter table public.drift_room_presence add constraint drift_room_presence_pkey PRIMARY KEY (id);

alter table public.drift_room_presence add constraint uq_drift_room_user_presence UNIQUE (room_id, user_id);

alter table public.drift_rooms add constraint drift_rooms_pkey PRIMARY KEY (id);

alter table public.example_table_1 add constraint example_table_1_pkey PRIMARY KEY (id);

alter table public.example_table_2 add constraint example_table_2_pkey PRIMARY KEY (id);

alter table public.flash_event_rsvps add constraint flash_event_rsvps_event_id_user_id_key UNIQUE (event_id, user_id);

alter table public.flash_event_rsvps add constraint flash_event_rsvps_pkey PRIMARY KEY (id);

alter table public.flash_events add constraint flash_events_pkey PRIMARY KEY (id);

alter table public.follows add constraint follows_no_self CHECK ((follower_id <> following_id));

alter table public.follows add constraint follows_pkey PRIMARY KEY (id);

alter table public.follows add constraint follows_unique_edge UNIQUE (follower_id, following_id);

alter table public.guardian_profiles add constraint guardian_max_five_linked_trails CHECK ((COALESCE(array_length(linked_trail_ids, 1), 0) <= 5));

alter table public.guardian_profiles add constraint guardian_price_contract CHECK ((((guardian_type = 'local'::text) AND (pricing_mode IS NULL) AND (rate IS NULL)) OR ((guardian_type = 'pro'::text) AND (pricing_mode IS NOT NULL) AND (rate IS NOT NULL))));

alter table public.guardian_profiles add constraint guardian_profiles_bio_check CHECK (((length(TRIM(BOTH FROM bio)) >= 1) AND (length(TRIM(BOTH FROM bio)) <= 2000)));

alter table public.guardian_profiles add constraint guardian_profiles_city_check CHECK (((length(TRIM(BOTH FROM city)) >= 1) AND (length(TRIM(BOTH FROM city)) <= 100)));

alter table public.guardian_profiles add constraint guardian_profiles_currency_check CHECK ((currency = 'USD'::text));

alter table public.guardian_profiles add constraint guardian_profiles_guardian_type_check CHECK ((guardian_type = ANY (ARRAY['local'::text, 'pro'::text])));

alter table public.guardian_profiles add constraint guardian_profiles_pkey PRIMARY KEY (profile_id);

alter table public.guardian_profiles add constraint guardian_profiles_pricing_mode_check CHECK ((pricing_mode = ANY (ARRAY['hourly'::text, 'flat'::text])));

alter table public.guardian_profiles add constraint guardian_profiles_rate_check CHECK (((rate >= (10)::numeric) AND (rate <= (500)::numeric)));

alter table public.guardian_reviews add constraint guardian_reviews_pkey PRIMARY KEY (id);

alter table public.guardian_reviews add constraint guardian_reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)));

alter table public.guardian_selfie_proofs add constraint guardian_selfie_proofs_pkey PRIMARY KEY (profile_id);

alter table public.handshakes add constraint handshakes_pkey PRIMARY KEY (id);

alter table public.notifications add constraint notifications_pkey PRIMARY KEY (id);

alter table public.place_checkins add constraint place_checkins_distance_meters_check CHECK ((distance_meters <= (33)::numeric));

alter table public.place_checkins add constraint place_checkins_pkey PRIMARY KEY (id);

alter table public.place_meetups add constraint place_meetups_pkey PRIMARY KEY (id);

alter table public.place_promotions add constraint place_promotions_pkey PRIMARY KEY (id);

alter table public.place_promotions add constraint place_promotions_remaining_vq_pool_check CHECK ((remaining_vq_pool >= 0));

alter table public.place_promotions add constraint place_promotions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'depleted'::text, 'cancelled'::text])));

alter table public.place_promotions add constraint place_promotions_total_vq_funded_check CHECK ((total_vq_funded > 0));

alter table public.place_reviews add constraint place_reviews_pkey PRIMARY KEY (id);

alter table public.place_validations add constraint place_validations_distance_meters_check CHECK ((distance_meters <= (33)::numeric));

alter table public.place_validations add constraint place_validations_pkey PRIMARY KEY (id);

alter table public.place_validations add constraint place_validations_resulting_confidence_check CHECK (((resulting_confidence >= 10) AND (resulting_confidence <= 100)));

alter table public.place_validations add constraint place_validations_verdict_check CHECK ((verdict = ANY (ARRAY['yes'::text, 'no'::text])));

alter table public.places add constraint places_pkey PRIMARY KEY (id);

alter table public.profile_preferences add constraint profile_preferences_pkey PRIMARY KEY (profile_id);

alter table public.profile_preferences add constraint profile_preferences_preferred_contact_method_check CHECK ((preferred_contact_method = ANY (ARRAY['none'::text, 'telegram'::text, 'x'::text, 'email'::text])));

alter table public.profiles add constraint profiles_handle_key UNIQUE (handle);

alter table public.profiles add constraint profiles_pkey PRIMARY KEY (id);

alter table public.s00_test_identity_links add constraint s00_cohort_nonempty CHECK (((length(cohort_id) >= 3) AND (length(cohort_id) <= 100)));

alter table public.s00_test_identity_links add constraint s00_refs_array CHECK ((jsonb_typeof(source_refs) = 'array'::text));

alter table public.s00_test_identity_links add constraint s00_test_identity_links_handle_key UNIQUE (handle);

alter table public.s00_test_identity_links add constraint s00_test_identity_links_legacy_profile_id_key UNIQUE (legacy_profile_id);

alter table public.s00_test_identity_links add constraint s00_test_identity_links_pkey PRIMARY KEY (auth_user_id);

alter table public.share_media_assets add constraint share_media_assets_bucket_id_check CHECK ((bucket_id = 'media'::text));

alter table public.share_media_assets add constraint share_media_assets_check CHECK ((((media_kind = 'photo'::text) AND (mime_type ~~ 'image/%'::text)) OR ((media_kind = 'video'::text) AND (mime_type ~~ 'video/%'::text))));

alter table public.share_media_assets add constraint share_media_assets_id_owner_auth_user_id_key UNIQUE (id, owner_auth_user_id);

alter table public.share_media_assets add constraint share_media_assets_media_kind_check CHECK ((media_kind = ANY (ARRAY['photo'::text, 'video'::text])));

alter table public.share_media_assets add constraint share_media_assets_mime_type_check CHECK ((mime_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text, 'video/webm'::text, 'video/mp4'::text])));

alter table public.share_media_assets add constraint share_media_assets_object_path_key UNIQUE (object_path);

alter table public.share_media_assets add constraint share_media_assets_pkey PRIMARY KEY (id);

alter table public.share_media_assets add constraint share_media_assets_size_bytes_check CHECK ((size_bytes > 0));

alter table public.social_post_comments add constraint social_post_comments_content_check CHECK (((char_length(TRIM(BOTH FROM content)) >= 1) AND (char_length(TRIM(BOTH FROM content)) <= 2000)));

alter table public.social_post_comments add constraint social_post_comments_pkey PRIMARY KEY (id);

alter table public.social_post_comments add constraint social_post_comments_post_id_id_unique UNIQUE (post_id, id);

alter table public.social_post_reactions add constraint social_post_reactions_pkey PRIMARY KEY (id);

alter table public.social_post_reactions add constraint social_post_reactions_reaction_type_check CHECK ((reaction_type = ANY (ARRAY['like'::text, 'resonance'::text])));

alter table public.social_post_reactions add constraint social_post_reactions_unique UNIQUE (post_id, author_profile_id, reaction_type);

alter table public.social_posts add constraint social_posts_content_kind_check CHECK (((content_kind IS NULL) OR (content_kind = ANY (ARRAY['gossip'::text, 'vibe'::text, 'share'::text, 'moment'::text]))));

alter table public.social_posts add constraint social_posts_pkey PRIMARY KEY (id);

alter table public.tour_reservation_requests add constraint tour_reservation_requests_note_check CHECK ((length(note) <= 2000));

alter table public.tour_reservation_requests add constraint tour_reservation_requests_party_size_check CHECK (((party_size >= 1) AND (party_size <= 30)));

alter table public.tour_reservation_requests add constraint tour_reservation_requests_pkey PRIMARY KEY (id);

alter table public.tour_reservation_requests add constraint tour_reservation_requests_status_check CHECK ((status = 'pending'::text));

alter table public.trail_media add constraint trail_media_object_path_key UNIQUE (object_path);

alter table public.trail_media add constraint trail_media_path_type CHECK ((object_path ~* '\.(jpg|jpeg|png|webp)$'::text));

alter table public.trail_media add constraint trail_media_pkey PRIMARY KEY (id);

alter table public.trail_media add constraint trail_media_sort_order_check CHECK ((sort_order >= 0));

alter table public.user_search_signals add constraint user_search_signals_pkey PRIMARY KEY (user_id);

alter table public.vibe_check_responses add constraint vibe_check_responses_check CHECK ((scene_media_id <> selfie_media_id));

alter table public.vibe_check_responses add constraint vibe_check_responses_check_id_responder_auth_user_id_key UNIQUE (check_id, responder_auth_user_id);

alter table public.vibe_check_responses add constraint vibe_check_responses_pkey PRIMARY KEY (id);

alter table public.vibe_checks add constraint vibe_checks_pkey PRIMARY KEY (id);

alter table public.vibe_comments add constraint vibe_comments_pkey PRIMARY KEY (id);

alter table public.vibe_flash_events add constraint vibe_flash_events_pkey PRIMARY KEY (id);

alter table public.vibe_flash_window_responses add constraint vibe_flash_window_responses_check CHECK ((scene_media_id <> selfie_media_id));

alter table public.vibe_flash_window_responses add constraint vibe_flash_window_responses_pkey PRIMARY KEY (id);

alter table public.vibe_flash_window_responses add constraint vibe_flash_window_responses_window_id_participant_auth_user_key UNIQUE (window_id, participant_auth_user_id);

alter table public.vibe_flash_windows add constraint vibe_flash_window_exact_60s CHECK ((expires_at = (starts_at + '00:01:00'::interval)));

alter table public.vibe_flash_windows add constraint vibe_flash_windows_pkey PRIMARY KEY (id);

alter table public.vibe_flash_windows add constraint vibe_flash_windows_status_check CHECK ((status = ANY (ARRAY['active'::text, 'closed'::text, 'cancelled'::text])));

alter table public.vibe_flashes add constraint vibe_flashes_pkey PRIMARY KEY (id);

alter table public.vibe_posts add constraint vibe_posts_pkey PRIMARY KEY (id);

alter table public.vibe_reactions add constraint vibe_reactions_pkey PRIMARY KEY (id);

alter table public.vibe_trails add constraint vibe_trails_pkey PRIMARY KEY (id);

alter table public.vq_accounts add constraint vq_accounts_available_balance_check CHECK ((available_balance >= (0)::numeric));

alter table public.vq_accounts add constraint vq_accounts_locked_balance_check CHECK ((locked_balance >= (0)::numeric));

alter table public.vq_accounts add constraint vq_accounts_pkey PRIMARY KEY (user_id);

alter table public.vq_admin_assignments add constraint vq_admin_assignments_pkey PRIMARY KEY (auth_user_id);

alter table public.vq_admin_assignments add constraint vq_admin_assignments_profile_id_key UNIQUE (profile_id);

alter table public.vq_admin_assignments add constraint vq_admin_assignments_role_check CHECK ((role = 'platform_admin'::text));

alter table public.vq_ledger add constraint vq_ledger_direction_check CHECK ((direction = ANY (ARRAY['credit'::text, 'debit'::text])));

alter table public.vq_ledger add constraint vq_ledger_pkey PRIMARY KEY (id);

alter table public.vq_transactions add constraint vq_transactions_amount_check CHECK ((amount > (0)::numeric));

alter table public.vq_transactions add constraint vq_transactions_idempotency_key_key UNIQUE (idempotency_key);

alter table public.vq_transactions add constraint vq_transactions_pkey PRIMARY KEY (id);

alter table public.vq_transactions add constraint vq_transactions_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text])));

alter table public.vq_transactions add constraint vq_transactions_type_check CHECK ((type = ANY (ARRAY['purchase'::text, 'reward'::text, 'tip'::text, 'transfer'::text, 'spend'::text, 'stake'::text, 'unstake'::text, 'redemption'::text])));

alter table public.confirmed_vibes add constraint confirmed_vibes_origin_pull_id_fkey FOREIGN KEY (origin_pull_id) REFERENCES connection_pulls(id);

alter table public.confirmed_vibes add constraint confirmed_vibes_user_1_id_fkey FOREIGN KEY (user_1_id) REFERENCES profiles(id);

alter table public.confirmed_vibes add constraint confirmed_vibes_user_2_id_fkey FOREIGN KEY (user_2_id) REFERENCES profiles(id);

alter table public.connection_pulls add constraint connection_pulls_recipient_id_fkey FOREIGN KEY (recipient_id) REFERENCES profiles(id);

alter table public.connection_pulls add constraint connection_pulls_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES profiles(id);

alter table public.drift_aliases add constraint drift_aliases_room_id_fkey FOREIGN KEY (room_id) REFERENCES drift_rooms(id) ON DELETE CASCADE;

alter table public.drift_bottles add constraint drift_bottles_room_id_fkey FOREIGN KEY (room_id) REFERENCES drift_rooms(id) ON DELETE CASCADE;

alter table public.drift_bottles add constraint drift_bottles_sender_alias_id_fkey FOREIGN KEY (sender_alias_id) REFERENCES drift_aliases(id) ON DELETE SET NULL;

alter table public.drift_message_reactions add constraint drift_message_reactions_message_id_fkey FOREIGN KEY (message_id) REFERENCES drift_messages(id) ON DELETE CASCADE;

alter table public.drift_messages add constraint drift_messages_alias_id_fkey FOREIGN KEY (alias_id) REFERENCES drift_aliases(id) ON DELETE SET NULL;

alter table public.drift_messages add constraint drift_messages_reply_to_id_fkey FOREIGN KEY (reply_to_id) REFERENCES drift_messages(id) ON DELETE SET NULL;

alter table public.drift_messages add constraint drift_messages_room_id_fkey FOREIGN KEY (room_id) REFERENCES drift_rooms(id) ON DELETE CASCADE;

alter table public.drift_moderation_actions add constraint drift_moderation_actions_room_id_fkey FOREIGN KEY (room_id) REFERENCES drift_rooms(id) ON DELETE CASCADE;

alter table public.drift_private_messages add constraint drift_private_messages_thread_id_fkey FOREIGN KEY (thread_id) REFERENCES drift_private_threads(id) ON DELETE CASCADE;

alter table public.drift_private_threads add constraint drift_private_threads_alias_1_id_fkey FOREIGN KEY (alias_1_id) REFERENCES drift_aliases(id) ON DELETE SET NULL;

alter table public.drift_private_threads add constraint drift_private_threads_alias_2_id_fkey FOREIGN KEY (alias_2_id) REFERENCES drift_aliases(id) ON DELETE SET NULL;

alter table public.drift_private_threads add constraint drift_private_threads_room_id_fkey FOREIGN KEY (room_id) REFERENCES drift_rooms(id) ON DELETE SET NULL;

alter table public.drift_reveal_requests add constraint drift_reveal_requests_thread_id_fkey FOREIGN KEY (thread_id) REFERENCES drift_private_threads(id) ON DELETE CASCADE;

alter table public.drift_room_moderators add constraint drift_room_moderators_room_id_fkey FOREIGN KEY (room_id) REFERENCES drift_rooms(id) ON DELETE CASCADE;

alter table public.drift_room_presence add constraint drift_room_presence_alias_id_fkey FOREIGN KEY (alias_id) REFERENCES drift_aliases(id) ON DELETE CASCADE;

alter table public.drift_room_presence add constraint drift_room_presence_room_id_fkey FOREIGN KEY (room_id) REFERENCES drift_rooms(id) ON DELETE CASCADE;

alter table public.flash_event_rsvps add constraint flash_event_rsvps_event_id_fkey FOREIGN KEY (event_id) REFERENCES flash_events(id) ON DELETE CASCADE;

alter table public.flash_event_rsvps add constraint flash_event_rsvps_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.flash_events add constraint flash_events_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);

alter table public.follows add constraint follows_follower_id_fkey FOREIGN KEY (follower_id) REFERENCES profiles(id);

alter table public.follows add constraint follows_following_id_fkey FOREIGN KEY (following_id) REFERENCES profiles(id);

alter table public.guardian_profiles add constraint guardian_profiles_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE RESTRICT;

alter table public.guardian_selfie_proofs add constraint guardian_selfie_proofs_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES guardian_profiles(profile_id) ON DELETE CASCADE;

alter table public.places add constraint places_created_by_fkey FOREIGN KEY (created_by) REFERENCES profiles(id);

alter table public.profile_preferences add constraint profile_preferences_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE;

alter table public.s00_test_identity_links add constraint s00_test_identity_links_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.s00_test_identity_links add constraint s00_test_identity_links_legacy_profile_id_fkey FOREIGN KEY (legacy_profile_id) REFERENCES profiles(id) ON DELETE RESTRICT;

alter table public.share_media_assets add constraint share_media_assets_owner_auth_user_id_fkey FOREIGN KEY (owner_auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

alter table public.social_post_comments add constraint social_post_comments_author_profile_id_fkey FOREIGN KEY (author_profile_id) REFERENCES profiles(id);

alter table public.social_post_comments add constraint social_post_comments_post_id_fkey FOREIGN KEY (post_id) REFERENCES social_posts(id) ON DELETE CASCADE;

alter table public.social_post_comments add constraint social_post_comments_same_post_parent FOREIGN KEY (post_id, parent_comment_id) REFERENCES social_post_comments(post_id, id);

alter table public.social_post_reactions add constraint social_post_reactions_author_profile_id_fkey FOREIGN KEY (author_profile_id) REFERENCES profiles(id);

alter table public.social_post_reactions add constraint social_post_reactions_post_id_fkey FOREIGN KEY (post_id) REFERENCES social_posts(id) ON DELETE CASCADE;

alter table public.social_posts add constraint social_posts_author_profile_fkey FOREIGN KEY (user_id) REFERENCES profiles(id);

alter table public.tour_reservation_requests add constraint tour_reservation_requests_requester_profile_id_fkey FOREIGN KEY (requester_profile_id) REFERENCES profiles(id) ON DELETE RESTRICT;

alter table public.tour_reservation_requests add constraint tour_reservation_requests_tour_id_fkey FOREIGN KEY (tour_id) REFERENCES vibe_trails(id) ON DELETE RESTRICT;

alter table public.trail_media add constraint trail_media_trail_id_fkey FOREIGN KEY (trail_id) REFERENCES vibe_trails(id) ON DELETE RESTRICT;

alter table public.vibe_check_responses add constraint vibe_check_responses_check_id_fkey FOREIGN KEY (check_id) REFERENCES vibe_checks(id) ON DELETE RESTRICT;

alter table public.vibe_check_responses add constraint vibe_check_responses_responder_auth_user_id_fkey FOREIGN KEY (responder_auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

alter table public.vibe_check_responses add constraint vibe_check_responses_scene_media_id_fkey FOREIGN KEY (scene_media_id) REFERENCES share_media_assets(id) ON DELETE RESTRICT;

alter table public.vibe_check_responses add constraint vibe_check_responses_selfie_media_id_fkey FOREIGN KEY (selfie_media_id) REFERENCES share_media_assets(id) ON DELETE RESTRICT;

alter table public.vibe_comments add constraint vibe_comments_post_id_fkey FOREIGN KEY (post_id) REFERENCES vibe_posts(id) ON DELETE CASCADE;

alter table public.vibe_flash_window_responses add constraint vibe_flash_window_responses_participant_auth_user_id_fkey FOREIGN KEY (participant_auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

alter table public.vibe_flash_window_responses add constraint vibe_flash_window_responses_scene_media_id_fkey FOREIGN KEY (scene_media_id) REFERENCES share_media_assets(id) ON DELETE RESTRICT;

alter table public.vibe_flash_window_responses add constraint vibe_flash_window_responses_selfie_media_id_fkey FOREIGN KEY (selfie_media_id) REFERENCES share_media_assets(id) ON DELETE RESTRICT;

alter table public.vibe_flash_window_responses add constraint vibe_flash_window_responses_window_id_fkey FOREIGN KEY (window_id) REFERENCES vibe_flash_windows(id) ON DELETE RESTRICT;

alter table public.vibe_flash_windows add constraint vibe_flash_windows_initiated_by_auth_user_id_fkey FOREIGN KEY (initiated_by_auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

alter table public.vibe_reactions add constraint vibe_reactions_post_id_fkey FOREIGN KEY (post_id) REFERENCES vibe_posts(id) ON DELETE CASCADE;

alter table public.vq_accounts add constraint vq_accounts_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.vq_admin_assignments add constraint vq_admin_assignments_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;

alter table public.vq_admin_assignments add constraint vq_admin_assignments_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE RESTRICT;

alter table public.vq_transactions add constraint vq_transactions_from_user_id_fkey FOREIGN KEY (from_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

alter table public.vq_transactions add constraint vq_transactions_to_user_id_fkey FOREIGN KEY (to_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX confirmed_vibes_by_second ON public.confirmed_vibes USING btree (user_2_id, unlocked_at DESC);

CREATE INDEX connection_pulls_recipient_status ON public.connection_pulls USING btree (recipient_id, status, created_at DESC);

CREATE INDEX follows_by_target ON public.follows USING btree (following_id, created_at DESC);

CREATE INDEX guardian_profiles_recent_selfie_idx ON public.guardian_profiles USING btree (selfie_captured_at DESC);

CREATE INDEX idx_direct_messages_participants ON public.direct_messages USING btree (sender_id, recipient_id, created_at DESC);

CREATE INDEX idx_drift_aliases_expires ON public.drift_aliases USING btree (expires_at);

CREATE INDEX idx_drift_aliases_room_handle ON public.drift_aliases USING btree (room_id, handle);

CREATE INDEX idx_drift_bottles_expires ON public.drift_bottles USING btree (expires_at);

CREATE INDEX idx_drift_bottles_room_unpicked ON public.drift_bottles USING btree (room_id, picked_up, created_at DESC);

CREATE INDEX idx_drift_emojis_anim ON public.drift_emojis USING btree (is_animated);

CREATE INDEX idx_drift_emojis_cat_sort ON public.drift_emojis USING btree (category, sort_order);

CREATE INDEX idx_drift_messages_expires ON public.drift_messages USING btree (expires_at);

CREATE INDEX idx_drift_messages_room_created ON public.drift_messages USING btree (room_id, created_at);

CREATE INDEX idx_drift_presence_room_hb ON public.drift_room_presence USING btree (room_id, last_heartbeat);

CREATE INDEX idx_drift_priv_msgs_expires ON public.drift_private_messages USING btree (expires_at);

CREATE INDEX idx_drift_priv_msgs_thread ON public.drift_private_messages USING btree (thread_id, created_at);

CREATE INDEX idx_drift_priv_threads_expires ON public.drift_private_threads USING btree (expires_at);

CREATE INDEX idx_drift_priv_threads_users ON public.drift_private_threads USING btree (user_1_id, user_2_id);

CREATE INDEX idx_drift_reactions_msg ON public.drift_message_reactions USING btree (message_id);

CREATE INDEX idx_drift_reveal_thread ON public.drift_reveal_requests USING btree (thread_id);

CREATE INDEX idx_guardian_reviews_guardian ON public.guardian_reviews USING btree (guardian_id, created_at DESC);

CREATE INDEX idx_handshakes_users ON public.handshakes USING btree (user_id, guardian_id, status);

CREATE INDEX idx_notifications_created ON public.notifications USING btree (created_at DESC);

CREATE INDEX idx_place_checkins_place_id ON public.place_checkins USING btree (place_id);

CREATE INDEX idx_place_checkins_user_id ON public.place_checkins USING btree (user_id);

CREATE INDEX idx_place_meetups_host ON public.place_meetups USING btree (host_user_id);

CREATE INDEX idx_place_meetups_place_id ON public.place_meetups USING btree (place_id);

CREATE INDEX idx_place_promotions_place_id ON public.place_promotions USING btree (place_id);

CREATE INDEX idx_place_promotions_status ON public.place_promotions USING btree (status);

CREATE INDEX idx_place_validations_place_id ON public.place_validations USING btree (place_id);

CREATE INDEX idx_place_validations_user_id ON public.place_validations USING btree (user_id);

CREATE INDEX idx_vibe_flash_expires ON public.vibe_flash_events USING btree (expires_at);

CREATE INDEX idx_vibe_posts_created ON public.vibe_posts USING btree (created_at DESC);

CREATE INDEX idx_vq_ledger_user ON public.vq_ledger USING btree (user_id, created_at DESC);

CREATE INDEX places_location_idx ON public.places USING gist (location);

CREATE INDEX share_media_assets_owner_idx ON public.share_media_assets USING btree (owner_auth_user_id, created_at);

CREATE INDEX social_post_comments_by_post ON public.social_post_comments USING btree (post_id, created_at, id);

CREATE INDEX social_post_reactions_by_author ON public.social_post_reactions USING btree (author_profile_id, created_at DESC);

CREATE INDEX trail_media_trail_order_idx ON public.trail_media USING btree (trail_id, sort_order, created_at);

CREATE INDEX vibe_check_responses_check_idx ON public.vibe_check_responses USING btree (check_id, submitted_at);

CREATE INDEX vibe_flash_responses_window_idx ON public.vibe_flash_window_responses USING btree (window_id, submitted_at);

CREATE INDEX vibe_flash_windows_active_idx ON public.vibe_flash_windows USING btree (status, expires_at);

CREATE UNIQUE INDEX confirmed_vibes_unordered_pair ON public.confirmed_vibes USING btree (LEAST(user_1_id, user_2_id), GREATEST(user_1_id, user_2_id));

CREATE UNIQUE INDEX connection_pulls_pending_unique ON public.connection_pulls USING btree (sender_id, recipient_id) WHERE (status = 'pending'::text);

CREATE UNIQUE INDEX trail_media_one_cover_per_trail ON public.trail_media USING btree (trail_id) WHERE (is_cover = true);

create view public.drift_emoji as
 SELECT id,
    name,
    category,
    "character",
    animation_type,
    is_animated,
    sort_order,
    created_at
   FROM drift_emojis;

CREATE TRIGGER on_auth_user_created_vq_wallet AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION provision_user_vq_wallet();

CREATE TRIGGER vq_auth_provision_profile AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION private.vq_provision_auth_profile();

CREATE TRIGGER vq_trail_media_guard_trigger BEFORE INSERT OR UPDATE ON public.trail_media FOR EACH ROW EXECUTE FUNCTION vq_trail_media_guard();

CREATE TRIGGER vq_trail_media_legacy_cover_guard_trigger BEFORE UPDATE OF image_url ON public.vibe_trails FOR EACH ROW WHEN ((new.image_url IS DISTINCT FROM old.image_url)) EXECUTE FUNCTION vq_trail_media_legacy_cover_guard();

CREATE TRIGGER vq_trail_write_guard_trigger BEFORE INSERT OR UPDATE ON public.vibe_trails FOR EACH ROW EXECUTE FUNCTION vq_trail_write_guard();

alter table public.activity enable row level security;

alter table public.city_pulses enable row level security;

alter table public.community_members enable row level security;

alter table public.confirmed_vibes enable row level security;

alter table public.connection_pulls enable row level security;

alter table public.direct_messages enable row level security;

alter table public.drift_aliases enable row level security;

alter table public.drift_bottles enable row level security;

alter table public.drift_emojis enable row level security;

alter table public.drift_message_reactions enable row level security;

alter table public.drift_messages enable row level security;

alter table public.drift_moderation_actions enable row level security;

alter table public.drift_private_messages enable row level security;

alter table public.drift_private_threads enable row level security;

alter table public.drift_reveal_requests enable row level security;

alter table public.drift_room_moderators enable row level security;

alter table public.drift_room_presence enable row level security;

alter table public.drift_rooms enable row level security;

alter table public.example_table_1 enable row level security;

alter table public.example_table_2 enable row level security;

alter table public.flash_event_rsvps enable row level security;

alter table public.flash_events enable row level security;

alter table public.follows enable row level security;

alter table public.guardian_profiles enable row level security;

alter table public.guardian_reviews enable row level security;

alter table public.guardian_selfie_proofs enable row level security;

alter table public.handshakes enable row level security;

alter table public.notifications enable row level security;

alter table public.place_checkins enable row level security;

alter table public.place_meetups enable row level security;

alter table public.place_promotions enable row level security;

alter table public.place_reviews enable row level security;

alter table public.place_validations enable row level security;

alter table public.places enable row level security;

alter table public.profile_preferences enable row level security;

alter table public.profiles enable row level security;

alter table public.s00_test_identity_links enable row level security;

alter table public.share_media_assets enable row level security;

alter table public.social_post_comments enable row level security;

alter table public.social_post_reactions enable row level security;

alter table public.social_posts enable row level security;

alter table public.tour_reservation_requests enable row level security;

alter table public.trail_media enable row level security;

alter table public.user_search_signals enable row level security;

alter table public.vibe_check_responses enable row level security;

alter table public.vibe_checks enable row level security;

alter table public.vibe_comments enable row level security;

alter table public.vibe_flash_events enable row level security;

alter table public.vibe_flash_window_responses enable row level security;

alter table public.vibe_flash_windows enable row level security;

alter table public.vibe_flashes enable row level security;

alter table public.vibe_posts enable row level security;

alter table public.vibe_reactions enable row level security;

alter table public.vibe_trails enable row level security;

alter table public.vq_accounts enable row level security;

alter table public.vq_admin_assignments enable row level security;

alter table public.vq_ledger enable row level security;

alter table public.vq_transactions enable row level security;

create policy "Allow all direct_messages" on public.direct_messages as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Allow all for user_search_signals" on public.user_search_signals as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Allow all notifications" on public.notifications as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Allow all vibe_posts" on public.vibe_posts as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Allow authenticated insert for place_checkins" on public.place_checkins as PERMISSIVE for INSERT to public with check (true);

create policy "Allow authenticated insert for place_meetups" on public.place_meetups as PERMISSIVE for INSERT to public with check (true);

create policy "Allow authenticated insert for place_promotions" on public.place_promotions as PERMISSIVE for INSERT to public with check (true);

create policy "Allow authenticated insert for place_validations" on public.place_validations as PERMISSIVE for INSERT to public with check (true);

create policy "Allow authenticated insert for vibe_flash_events" on public.vibe_flash_events as PERMISSIVE for INSERT to public with check (true);

create policy "Allow public read for place_checkins" on public.place_checkins as PERMISSIVE for SELECT to public using (true);

create policy "Allow public read for place_meetups" on public.place_meetups as PERMISSIVE for SELECT to public using (true);

create policy "Allow public read for place_promotions" on public.place_promotions as PERMISSIVE for SELECT to public using (true);

create policy "Allow public read for place_validations" on public.place_validations as PERMISSIVE for SELECT to public using (true);

create policy "Allow public read for vibe_flash_events" on public.vibe_flash_events as PERMISSIVE for SELECT to public using (true);

create policy "Allow public storage insert" on storage.objects as PERMISSIVE for INSERT to public with check (true);

create policy "Allow public storage select" on storage.objects as PERMISSIVE for SELECT to public using (true);

create policy "Allow update for place_meetups" on public.place_meetups as PERMISSIVE for UPDATE to public using (true);

create policy "Allow update for place_promotions" on public.place_promotions as PERMISSIVE for UPDATE to public using (true);

create policy "Allow update for vibe_flash_events" on public.vibe_flash_events as PERMISSIVE for UPDATE to public using (true);

create policy "Authenticated Upload vibe-media" on storage.objects as PERMISSIVE for INSERT to public with check ((bucket_id = 'vibe-media'::text));

create policy "Authenticated insert places" on public.places as PERMISSIVE for INSERT to public with check ((auth.uid() IS NOT NULL));

create policy "Authenticated users can initiate handshakes" on public.handshakes as PERMISSIVE for INSERT to public with check (((auth.uid())::text = user_id));

create policy "Authenticated users read own legacy ledger" on public.vq_ledger as PERMISSIVE for SELECT to authenticated using (((user_id = (auth.uid())::text) OR (user_id = ('usr_'::text || (auth.uid())::text))));

create policy "No direct client inserts on vq_accounts" on public.vq_accounts as PERMISSIVE for INSERT to public with check (false);

create policy "No direct client inserts on vq_transactions" on public.vq_transactions as PERMISSIVE for INSERT to public with check (false);

create policy "No direct client updates on vq_accounts" on public.vq_accounts as PERMISSIVE for UPDATE to public using (false);

create policy "Participants can update handshake status" on public.handshakes as PERMISSIVE for UPDATE to public using ((((auth.uid())::text = guardian_id) OR ((auth.uid())::text = user_id)));

create policy "Public Access vibe-media" on storage.objects as PERMISSIVE for SELECT to public using ((bucket_id = 'vibe-media'::text));

create policy "Public access policy for activity" on public.activity as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Public access policy for community_members" on public.community_members as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Public access policy for handshakes" on public.handshakes as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Public access policy for place_reviews" on public.place_reviews as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Public access policy for vibe_checks" on public.vibe_checks as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Public access policy for vibe_flashes" on public.vibe_flashes as PERMISSIVE for ALL to public using (true) with check (true);

create policy "Public can read city pulses" on public.city_pulses as PERMISSIVE for SELECT to public using (true);

create policy "Public can read guardian reviews" on public.guardian_reviews as PERMISSIVE for SELECT to public using (true);

create policy "Public insert direct_messages" on public.direct_messages as PERMISSIVE for INSERT to public with check (true);

create policy "Public insert notifications" on public.notifications as PERMISSIVE for INSERT to public with check (true);

create policy "Public insert vibe_comments" on public.vibe_comments as PERMISSIVE for INSERT to public with check (true);

create policy "Public insert vibe_posts" on public.vibe_posts as PERMISSIVE for INSERT to public with check (true);

create policy "Public insert vibe_reactions" on public.vibe_reactions as PERMISSIVE for INSERT to public with check (true);

create policy "Public read active flash_events" on public.flash_events as PERMISSIVE for SELECT to anon, authenticated using ((ends_at > now()));

create policy "Public read direct_messages" on public.direct_messages as PERMISSIVE for SELECT to public using (true);

create policy "Public read notifications" on public.notifications as PERMISSIVE for SELECT to public using (true);

create policy "Public read places" on public.places as PERMISSIVE for SELECT to public using (true);

create policy "Public read vibe_comments" on public.vibe_comments as PERMISSIVE for SELECT to public using (true);

create policy "Public read vibe_posts" on public.vibe_posts as PERMISSIVE for SELECT to public using (true);

create policy "Public read vibe_reactions" on public.vibe_reactions as PERMISSIVE for SELECT to public using (true);

create policy "Public update direct_messages" on public.direct_messages as PERMISSIVE for UPDATE to public using (true);

create policy "Public update notifications" on public.notifications as PERMISSIVE for UPDATE to public using (true);

create policy "Users can read own vq account" on public.vq_accounts as PERMISSIVE for SELECT to public using ((auth.uid() = user_id));

create policy "Users can read own vq transactions" on public.vq_transactions as PERMISSIVE for SELECT to public using (((auth.uid() = from_user_id) OR (auth.uid() = to_user_id)));

create policy "Users can view their own handshakes" on public.handshakes as PERMISSIVE for SELECT to public using ((((auth.uid())::text = user_id) OR ((auth.uid())::text = guardian_id) OR true));

create policy "Users read own RSVPs" on public.flash_event_rsvps as PERMISSIVE for SELECT to authenticated using ((auth.uid() = user_id));

create policy "Verified users can post reviews" on public.guardian_reviews as PERMISSIVE for INSERT to public with check (((auth.uid())::text = user_id));

create policy authenticated_read_own_legacy_ledger on public.vq_ledger as PERMISSIVE for SELECT to authenticated using (((user_id = (auth.uid())::text) OR (user_id = ('usr_'::text || (auth.uid())::text))));

create policy confirmed_vibes_participant_read on public.confirmed_vibes as PERMISSIVE for SELECT to authenticated using (((user_1_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))) OR (user_2_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id)))))))));

create policy connection_pulls_participant_read on public.connection_pulls as PERMISSIVE for SELECT to authenticated using (((sender_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))) OR (recipient_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id)))))))));

create policy connection_pulls_sender_create on public.connection_pulls as PERMISSIVE for INSERT to authenticated with check (((status = 'pending'::text) AND (sender_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id)))))))));

create policy drift_aliases_all on public.drift_aliases as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_bottles_all on public.drift_bottles as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_emojis_admin_all on public.drift_emojis as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_emojis_read_all on public.drift_emojis as PERMISSIVE for SELECT to public using (true);

create policy drift_messages_all on public.drift_messages as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_moderation_actions_all on public.drift_moderation_actions as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_moderators_all on public.drift_room_moderators as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_presence_all on public.drift_room_presence as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_private_messages_all on public.drift_private_messages as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_private_threads_all on public.drift_private_threads as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_reactions_all on public.drift_message_reactions as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_reveal_all on public.drift_reveal_requests as PERMISSIVE for ALL to public using (true) with check (true);

create policy drift_rooms_read_all on public.drift_rooms as PERMISSIVE for SELECT to public using (true);

create policy drift_rooms_write_all on public.drift_rooms as PERMISSIVE for ALL to public using (true) with check (true);

create policy follows_owner_delete on public.follows as PERMISSIVE for DELETE to authenticated using ((follower_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))));

create policy follows_owner_insert on public.follows as PERMISSIVE for INSERT to authenticated with check ((follower_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))));

create policy follows_participant_read on public.follows as PERMISSIVE for SELECT to authenticated using (((follower_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))) OR (following_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id)))))))));

create policy guardian_directory_real_records on public.guardian_profiles as PERMISSIVE for SELECT to anon, authenticated using (true);

create policy guardian_private_selfie_owner on public.guardian_selfie_proofs as PERMISSIVE for SELECT to authenticated using (((profile_id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (profile_id = (( SELECT auth.uid() AS uid))::text) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links l
  WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = guardian_selfie_proofs.profile_id))))));

create policy p02_owner_insert on public.profile_preferences as PERMISSIVE for INSERT to authenticated with check (((profile_id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links l
  WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = profile_preferences.profile_id))))));

create policy p02_owner_read on public.profile_preferences as PERMISSIVE for SELECT to authenticated using (((profile_id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links l
  WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = profile_preferences.profile_id))))));

create policy p02_owner_update on public.profile_preferences as PERMISSIVE for UPDATE to authenticated using (((profile_id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links l
  WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = profile_preferences.profile_id)))))) with check (((profile_id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links l
  WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = profile_preferences.profile_id))))));

create policy p03_public_post_read on public.social_posts as PERMISSIVE for SELECT to anon, authenticated using (true);

create policy p03_verified_post_create on public.social_posts as PERMISSIVE for INSERT to authenticated with check (((user_id = (( SELECT auth.uid() AS uid))::text) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = social_posts.user_id) AND ((p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (p.id = (( SELECT auth.uid() AS uid))::text) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))))));

create policy p03_verified_post_update_compat on public.social_posts as PERMISSIVE for UPDATE to authenticated using (((user_id = (( SELECT auth.uid() AS uid))::text) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = social_posts.user_id) AND ((p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (p.id = (( SELECT auth.uid() AS uid))::text) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id)))))))))) with check (((user_id = (( SELECT auth.uid() AS uid))::text) OR (EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = social_posts.user_id) AND ((p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (p.id = (( SELECT auth.uid() AS uid))::text) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))))));

create policy social_post_comments_author_insert on public.social_post_comments as PERMISSIVE for INSERT to authenticated with check ((author_profile_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))));

create policy social_post_comments_public_read on public.social_post_comments as PERMISSIVE for SELECT to anon, authenticated using (true);

create policy social_post_reactions_owner_delete on public.social_post_reactions as PERMISSIVE for DELETE to authenticated using ((author_profile_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))));

create policy social_post_reactions_owner_insert on public.social_post_reactions as PERMISSIVE for INSERT to authenticated with check ((author_profile_id IN ( SELECT p.id
   FROM profiles p
  WHERE ((p.id = (( SELECT auth.uid() AS uid))::text) OR (p.id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = p.id))))))));

create policy social_post_reactions_public_read on public.social_post_reactions as PERMISSIVE for SELECT to anon, authenticated using (true);

create policy social_posts_author_delete on public.social_posts as PERMISSIVE for DELETE to authenticated using (((user_id = (( SELECT auth.uid() AS uid))::text) OR (user_id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links link
  WHERE ((link.auth_user_id = ( SELECT auth.uid() AS uid)) AND (link.legacy_profile_id = social_posts.user_id))))));

create policy trail_media_owner_delete on public.trail_media as PERMISSIVE for DELETE to authenticated using ((owner_auth_user_id = ( SELECT auth.uid() AS uid)));

create policy trail_media_owner_insert on public.trail_media as PERMISSIVE for INSERT to authenticated with check ((owner_auth_user_id = ( SELECT auth.uid() AS uid)));

create policy trail_media_owner_update on public.trail_media as PERMISSIVE for UPDATE to authenticated using ((owner_auth_user_id = ( SELECT auth.uid() AS uid))) with check ((owner_auth_user_id = ( SELECT auth.uid() AS uid)));

create policy trail_media_public_read on public.trail_media as PERMISSIVE for SELECT to anon, authenticated using (true);

create policy vq_admin_self_read on public.vq_admin_assignments as PERMISSIVE for SELECT to authenticated using ((auth_user_id = ( SELECT auth.uid() AS uid)));

create policy vq_auth_link_self_read on public.s00_test_identity_links as PERMISSIVE for SELECT to authenticated using ((auth_user_id = ( SELECT auth.uid() AS uid)));

create policy vq_media_owner_read_v1 on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'media'::text) AND (( SELECT auth.uid() AS uid) IS NOT NULL) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

create policy vq_media_owner_upload_v1 on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'media'::text) AND (( SELECT auth.uid() AS uid) IS NOT NULL) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

create policy vq_owner_profile_update on public.profiles as PERMISSIVE for UPDATE to authenticated using (((id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links l
  WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = profiles.id)))))) with check (((id = ('usr_'::text || (( SELECT auth.uid() AS uid))::text)) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links l
  WHERE ((l.auth_user_id = ( SELECT auth.uid() AS uid)) AND (l.legacy_profile_id = profiles.id))))));

create policy vq_p02_avatars_owner_insert on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'avatars'::text) AND (( SELECT auth.uid() AS uid) IS NOT NULL) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

create policy vq_p02_avatars_public_read on storage.objects as PERMISSIVE for SELECT to anon, authenticated using ((bucket_id = 'avatars'::text));

create policy vq_public_profile_read on public.profiles as PERMISSIVE for SELECT to anon, authenticated using (true);

create policy vq_tour_reservation_owner_create on public.tour_reservation_requests as PERMISSIVE for INSERT to authenticated with check ((((requester_profile_id = (auth.uid())::text) OR (requester_profile_id = ('usr_'::text || (auth.uid())::text)) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links l
  WHERE ((l.auth_user_id = auth.uid()) AND (l.legacy_profile_id = tour_reservation_requests.requester_profile_id))))) AND (EXISTS ( SELECT 1
   FROM vibe_trails t
  WHERE ((t.id = tour_reservation_requests.tour_id) AND (t.is_tour = true))))));

create policy vq_tour_reservation_owner_read on public.tour_reservation_requests as PERMISSIVE for SELECT to authenticated using (((requester_profile_id = (auth.uid())::text) OR (requester_profile_id = ('usr_'::text || (auth.uid())::text)) OR (EXISTS ( SELECT 1
   FROM s00_test_identity_links l
  WHERE ((l.auth_user_id = auth.uid()) AND (l.legacy_profile_id = tour_reservation_requests.requester_profile_id)))) OR (EXISTS ( SELECT 1
   FROM vibe_trails t
  WHERE ((t.id = tour_reservation_requests.tour_id) AND ((t.author_id = (auth.uid())::text) OR (t.author_id = ('usr_'::text || (auth.uid())::text)) OR (EXISTS ( SELECT 1
           FROM s00_test_identity_links l
          WHERE ((l.auth_user_id = auth.uid()) AND (l.legacy_profile_id = t.author_id))))))))));

create policy vq_trail_attached_media_read on storage.objects as PERMISSIVE for SELECT to anon, authenticated using (((bucket_id = 'media'::text) AND (EXISTS ( SELECT 1
   FROM trail_media tm
  WHERE (tm.object_path = objects.name)))));

create policy vq_trail_unattached_media_owner_delete on storage.objects as PERMISSIVE for DELETE to authenticated using (((bucket_id = 'media'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND ((storage.foldername(name))[2] = 'trails'::text) AND (NOT (EXISTS ( SELECT 1
   FROM trail_media tm
  WHERE (tm.object_path = objects.name))))));

create policy vq_trails_authenticated_create on public.vibe_trails as PERMISSIVE for INSERT to authenticated with check ((( SELECT auth.uid() AS uid) IS NOT NULL));

create policy vq_trails_authenticated_update on public.vibe_trails as PERMISSIVE for UPDATE to authenticated using ((( SELECT auth.uid() AS uid) IS NOT NULL)) with check ((( SELECT auth.uid() AS uid) IS NOT NULL));

create policy vq_trails_public_read on public.vibe_trails as PERMISSIVE for SELECT to anon, authenticated using (true);

create policy vq_users_owner_read_v1 on storage.objects as PERMISSIVE for SELECT to authenticated using (((bucket_id = 'users'::text) AND (( SELECT auth.uid() AS uid) IS NOT NULL) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

create policy vq_users_owner_upload_v1 on storage.objects as PERMISSIVE for INSERT to authenticated with check (((bucket_id = 'users'::text) AND (( SELECT auth.uid() AS uid) IS NOT NULL) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

revoke all on public.activity from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.activity to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.activity to authenticated;

revoke all on public.city_pulses from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.city_pulses to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.city_pulses to authenticated;

revoke all on public.community_members from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.community_members to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.community_members to authenticated;

revoke all on public.confirmed_vibes from anon, authenticated;
grant SELECT on public.confirmed_vibes to authenticated;

revoke all on public.connection_pulls from anon, authenticated;
grant INSERT, SELECT on public.connection_pulls to authenticated;

revoke all on public.direct_messages from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.direct_messages to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.direct_messages to authenticated;

revoke all on public.drift_aliases from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_aliases to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_aliases to authenticated;

revoke all on public.drift_bottles from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_bottles to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_bottles to authenticated;

revoke all on public.drift_emoji from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_emoji to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_emoji to authenticated;

revoke all on public.drift_emojis from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_emojis to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_emojis to authenticated;

revoke all on public.drift_message_reactions from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_message_reactions to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_message_reactions to authenticated;

revoke all on public.drift_messages from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_messages to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_messages to authenticated;

revoke all on public.drift_moderation_actions from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_moderation_actions to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_moderation_actions to authenticated;

revoke all on public.drift_private_messages from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_private_messages to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_private_messages to authenticated;

revoke all on public.drift_private_threads from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_private_threads to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_private_threads to authenticated;

revoke all on public.drift_reveal_requests from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_reveal_requests to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_reveal_requests to authenticated;

revoke all on public.drift_room_moderators from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_room_moderators to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_room_moderators to authenticated;

revoke all on public.drift_room_presence from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_room_presence to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_room_presence to authenticated;

revoke all on public.drift_rooms from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_rooms to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.drift_rooms to authenticated;

revoke all on public.example_table_1 from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.example_table_1 to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.example_table_1 to authenticated;

revoke all on public.example_table_2 from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.example_table_2 to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.example_table_2 to authenticated;

revoke all on public.flash_event_rsvps from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.flash_event_rsvps to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.flash_event_rsvps to authenticated;

revoke all on public.flash_events from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.flash_events to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.flash_events to authenticated;

revoke all on public.follows from anon, authenticated;
grant DELETE, INSERT, SELECT on public.follows to authenticated;

revoke all on public.guardian_profiles from anon, authenticated;
grant SELECT on public.guardian_profiles to anon;
grant SELECT on public.guardian_profiles to authenticated;

revoke all on public.guardian_reviews from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.guardian_reviews to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.guardian_reviews to authenticated;

revoke all on public.guardian_selfie_proofs from anon, authenticated;
grant SELECT on public.guardian_selfie_proofs to authenticated;

revoke all on public.handshakes from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.handshakes to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.handshakes to authenticated;

revoke all on public.notifications from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.notifications to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.notifications to authenticated;

revoke all on public.place_checkins from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_checkins to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_checkins to authenticated;

revoke all on public.place_meetups from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_meetups to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_meetups to authenticated;

revoke all on public.place_promotions from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_promotions to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_promotions to authenticated;

revoke all on public.place_reviews from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_reviews to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_reviews to authenticated;

revoke all on public.place_validations from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_validations to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.place_validations to authenticated;

revoke all on public.places from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.places to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.places to authenticated;

revoke all on public.profile_preferences from anon, authenticated;
grant INSERT, SELECT on public.profile_preferences to authenticated;

revoke all on public.profiles from anon, authenticated;
grant SELECT on public.profiles to anon;
grant SELECT on public.profiles to authenticated;

revoke all on public.s00_test_identity_links from anon, authenticated;
grant SELECT on public.s00_test_identity_links to authenticated;

revoke all on public.share_media_assets from anon, authenticated;

revoke all on public.social_post_comments from anon, authenticated;
grant SELECT on public.social_post_comments to anon;
grant INSERT, SELECT on public.social_post_comments to authenticated;

revoke all on public.social_post_reactions from anon, authenticated;
grant SELECT on public.social_post_reactions to anon;
grant DELETE, INSERT, SELECT on public.social_post_reactions to authenticated;

revoke all on public.social_posts from anon, authenticated;
grant SELECT on public.social_posts to anon;
grant DELETE, INSERT, SELECT, UPDATE on public.social_posts to authenticated;

revoke all on public.tour_reservation_requests from anon, authenticated;
grant INSERT, SELECT on public.tour_reservation_requests to authenticated;

revoke all on public.trail_media from anon, authenticated;
grant DELETE on public.trail_media to authenticated;

revoke all on public.user_search_signals from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.user_search_signals to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.user_search_signals to authenticated;

revoke all on public.vibe_check_responses from anon, authenticated;

revoke all on public.vibe_checks from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_checks to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_checks to authenticated;

revoke all on public.vibe_comments from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_comments to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_comments to authenticated;

revoke all on public.vibe_flash_events from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_flash_events to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_flash_events to authenticated;

revoke all on public.vibe_flash_window_responses from anon, authenticated;

revoke all on public.vibe_flash_windows from anon, authenticated;

revoke all on public.vibe_flashes from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_flashes to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_flashes to authenticated;

revoke all on public.vibe_posts from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_posts to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_posts to authenticated;

revoke all on public.vibe_reactions from anon, authenticated;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_reactions to anon;
grant DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on public.vibe_reactions to authenticated;

revoke all on public.vibe_trails from anon, authenticated;
grant SELECT on public.vibe_trails to anon;
grant INSERT, SELECT, UPDATE on public.vibe_trails to authenticated;

revoke all on public.vq_accounts from anon, authenticated;
grant REFERENCES, SELECT, TRIGGER, TRUNCATE on public.vq_accounts to anon;
grant REFERENCES, SELECT, TRIGGER, TRUNCATE on public.vq_accounts to authenticated;

revoke all on public.vq_admin_assignments from anon, authenticated;
grant SELECT on public.vq_admin_assignments to authenticated;

revoke all on public.vq_ledger from anon, authenticated;
grant REFERENCES, SELECT, TRIGGER, TRUNCATE on public.vq_ledger to anon;
grant REFERENCES, SELECT, TRIGGER, TRUNCATE on public.vq_ledger to authenticated;

revoke all on public.vq_transactions from anon, authenticated;
grant REFERENCES, SELECT, TRIGGER, TRUNCATE on public.vq_transactions to anon;
grant REFERENCES, SELECT, TRIGGER, TRUNCATE on public.vq_transactions to authenticated;

revoke update on public.profiles from authenticated; grant update (area, bio, city, cultural_identity, display_name, interests, languages, photo_url, vibe_preferences) on public.profiles to authenticated;

revoke execute on function cancel_flash_event_rsvp(uuid) from public, anon, authenticated;
grant execute on function cancel_flash_event_rsvp(uuid) to anon;
grant execute on function cancel_flash_event_rsvp(uuid) to authenticated;

revoke execute on function cleanup_expired_drift() from public, anon, authenticated;
grant execute on function cleanup_expired_drift() to anon;
grant execute on function cleanup_expired_drift() to authenticated;

revoke execute on function execute_vq_transfer(text,uuid,numeric,text,text) from public, anon, authenticated;
grant execute on function execute_vq_transfer(text,uuid,numeric,text,text) to anon;
grant execute on function execute_vq_transfer(text,uuid,numeric,text,text) to authenticated;

revoke execute on function get_nearby_places(double precision,double precision,integer) from public, anon, authenticated;
grant execute on function get_nearby_places(double precision,double precision,integer) to anon;
grant execute on function get_nearby_places(double precision,double precision,integer) to authenticated;

revoke execute on function join_flash_event(uuid) from public, anon, authenticated;
grant execute on function join_flash_event(uuid) to anon;
grant execute on function join_flash_event(uuid) to authenticated;

revoke execute on function provision_user_vq_wallet() from public, anon, authenticated;

revoke execute on function rpc_claim_vibe_flash_hunt(uuid,uuid,numeric,text) from public, anon, authenticated;
grant execute on function rpc_claim_vibe_flash_hunt(uuid,uuid,numeric,text) to anon;
grant execute on function rpc_claim_vibe_flash_hunt(uuid,uuid,numeric,text) to authenticated;

revoke execute on function rpc_fund_place_promotion(text,text,uuid,integer,integer) from public, anon, authenticated;
grant execute on function rpc_fund_place_promotion(text,text,uuid,integer,integer) to anon;
grant execute on function rpc_fund_place_promotion(text,text,uuid,integer,integer) to authenticated;

revoke execute on function rpc_get_unified_vibe_flash_board() from public, anon, authenticated;
grant execute on function rpc_get_unified_vibe_flash_board() to anon;
grant execute on function rpc_get_unified_vibe_flash_board() to authenticated;

revoke execute on function rpc_get_venue_mayor_and_badges(text,uuid) from public, anon, authenticated;
grant execute on function rpc_get_venue_mayor_and_badges(text,uuid) to anon;
grant execute on function rpc_get_venue_mayor_and_badges(text,uuid) to authenticated;

revoke execute on function rpc_submit_checkin_and_validation(text,text,text,uuid,text,text,text,numeric,text,numeric,boolean,text,text[],text) from public, anon, authenticated;
grant execute on function rpc_submit_checkin_and_validation(text,text,text,uuid,text,text,text,numeric,text,numeric,boolean,text,text[],text) to anon;
grant execute on function rpc_submit_checkin_and_validation(text,text,text,uuid,text,text,text,numeric,text,numeric,boolean,text,text[],text) to authenticated;

revoke execute on function rpc_toggle_meetup_rsvp(uuid,uuid) from public, anon, authenticated;
grant execute on function rpc_toggle_meetup_rsvp(uuid,uuid) to anon;
grant execute on function rpc_toggle_meetup_rsvp(uuid,uuid) to authenticated;

revoke execute on function rpc_toggle_vibe_flash_rsvp(uuid,uuid,text) from public, anon, authenticated;
grant execute on function rpc_toggle_vibe_flash_rsvp(uuid,uuid,text) to anon;
grant execute on function rpc_toggle_vibe_flash_rsvp(uuid,uuid,text) to authenticated;

revoke execute on function rsvp_flash_event(uuid) from public, anon, authenticated;
grant execute on function rsvp_flash_event(uuid) to anon;
grant execute on function rsvp_flash_event(uuid) to authenticated;

revoke execute on function vq_register_guardian(text,text,text,text,text,numeric,text[],text) from public, anon, authenticated;
grant execute on function vq_register_guardian(text,text,text,text,text,numeric,text[],text) to authenticated;

revoke execute on function vq_trail_media_guard() from public, anon, authenticated;
grant execute on function vq_trail_media_guard() to anon;
grant execute on function vq_trail_media_guard() to authenticated;

revoke execute on function vq_trail_media_legacy_cover_guard() from public, anon, authenticated;
grant execute on function vq_trail_media_legacy_cover_guard() to anon;
grant execute on function vq_trail_media_legacy_cover_guard() to authenticated;

revoke execute on function vq_trail_write_guard() from public, anon, authenticated;
grant execute on function vq_trail_write_guard() to anon;
grant execute on function vq_trail_write_guard() to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('avatars','avatars','t','5242880','{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('drift_media','drift_media','t',NULL,NULL) on conflict (id) do nothing;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('media','media','t',NULL,NULL) on conflict (id) do nothing;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('users','users','t',NULL,NULL) on conflict (id) do nothing;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('vibe-media','vibe-media','t',NULL,NULL) on conflict (id) do nothing;

alter publication supabase_realtime add table public.drift_bottles;

alter publication supabase_realtime add table public.drift_emojis;

alter publication supabase_realtime add table public.drift_message_reactions;

alter publication supabase_realtime add table public.drift_messages;

alter publication supabase_realtime add table public.drift_private_messages;

alter publication supabase_realtime add table public.drift_reveal_requests;

alter publication supabase_realtime add table public.drift_room_presence;
