-- Access rules: private data is private, people change only their own rows, and the server
-- decides identity for bottle pickup, identity reveal, post names and post counters.
-- Apply only with Product Owner approval, together with the matching app build.
begin;

-- Every stored id that means "me": auth id, usr_ id and linked earlier profiles.
-- Rules call it as (select ...) so it runs once per query, not once per row.
create function public.vq_my_ids() returns text[]
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then '{}'::text[] else
    array[auth.uid()::text, 'usr_'||auth.uid()::text]
    || array(select l.legacy_profile_id from public.s00_test_identity_links l where l.auth_user_id = auth.uid()) end
$$;

-- The profile id the app uses for me (a linked earlier profile wins).
create function public.vq_my_profile_id() returns text
language sql stable security definer set search_path = '' as $$
  select id from public.profiles where id = any(public.vq_my_ids())
  order by (id = 'usr_'||auth.uid()::text) limit 1
$$;

create function public.vq_is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.vq_admin_assignments a
    where a.auth_user_id = auth.uid() and a.active and a.role = 'platform_admin')
$$;

create function public.vq_can_moderate(p_room_id text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.vq_is_platform_admin()
    or exists(select 1 from public.drift_room_moderators m where m.room_id = p_room_id and m.user_id = any((select public.vq_my_ids())::text[]))
$$;

create function public.vq_in_drift_thread(p_thread_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.drift_private_threads t
    where t.id = p_thread_id and (t.user_1_id = any((select public.vq_my_ids())::text[]) or t.user_2_id = any((select public.vq_my_ids())::text[])))
$$;

-- TRUNCATE ignores row rules.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- Replace every existing rule on these tables.
do $$ declare p record; begin
  for p in select tablename, policyname from pg_policies where schemaname = 'public' and tablename in (
    'direct_messages','notifications','handshakes','vibe_posts','vibe_comments','vibe_reactions','activity',
    'community_members','place_reviews','vibe_checks','vibe_flashes','place_meetups','vibe_flash_events',
    'user_search_signals','drift_aliases','drift_bottles','drift_emojis','drift_message_reactions','drift_messages',
    'drift_moderation_actions','drift_private_messages','drift_private_threads','drift_reveal_requests',
    'drift_room_moderators','drift_room_presence','drift_rooms')
  loop execute format('drop policy %I on public.%I', p.policyname, p.tablename); end loop;
end $$;

-- Signed-out visitors may only read the public feed, catalogue-like tables and nothing private.
revoke all on public.direct_messages, public.notifications, public.handshakes, public.vibe_checks,
  public.user_search_signals, public.drift_aliases, public.drift_bottles, public.drift_message_reactions,
  public.drift_messages, public.drift_moderation_actions, public.drift_private_messages,
  public.drift_private_threads, public.drift_reveal_requests, public.drift_room_moderators,
  public.drift_room_presence from anon;
revoke insert, update, delete on public.vibe_posts, public.vibe_comments, public.vibe_reactions, public.activity,
  public.community_members, public.place_reviews, public.vibe_flashes, public.place_meetups,
  public.vibe_flash_events, public.drift_rooms, public.drift_emojis, public.drift_emoji from anon;

-- Direct messages: the two people; only the recipient marks as read.
create policy dm_read on public.direct_messages for select to authenticated
  using (sender_id = any((select public.vq_my_ids())::text[]) or recipient_id = any((select public.vq_my_ids())::text[]));
create policy dm_send on public.direct_messages for insert to authenticated
  with check (sender_id = any((select public.vq_my_ids())::text[]) and read is not true);
create policy dm_mark_read on public.direct_messages for update to authenticated
  using (recipient_id = any((select public.vq_my_ids())::text[])) with check (recipient_id = any((select public.vq_my_ids())::text[]));
revoke update on public.direct_messages from authenticated;
grant update (read) on public.direct_messages to authenticated;

-- Notifications had no owner at all. Old rows stay ownerless and are no longer readable.
alter table public.notifications add column user_id text default auth.uid()::text;
create policy notif_read on public.notifications for select to authenticated using (user_id = any((select public.vq_my_ids())::text[]));
-- Only the server writes notifications.
create policy notif_mark_read on public.notifications for update to authenticated
  using (user_id = any((select public.vq_my_ids())::text[])) with check (user_id = any((select public.vq_my_ids())::text[]));
revoke insert, update, delete on public.notifications from authenticated;
grant update (read) on public.notifications to authenticated;

-- Handshakes: the requester asks, only the other side answers.
create policy hs_read on public.handshakes for select to authenticated
  using (user_id = any((select public.vq_my_ids())::text[]) or guardian_id = any((select public.vq_my_ids())::text[]));
create policy hs_request on public.handshakes for insert to authenticated
  with check (user_id = any((select public.vq_my_ids())::text[]) and not guardian_id = any((select public.vq_my_ids())::text[]) and status = 'pending');
create policy hs_answer on public.handshakes for update to authenticated
  using (guardian_id = any((select public.vq_my_ids())::text[]))
  with check (guardian_id = any((select public.vq_my_ids())::text[]) and status in ('active','declined'));
revoke update on public.handshakes from authenticated;
grant update (status) on public.handshakes to authenticated;

drop policy "Verified users can post reviews" on public.guardian_reviews;
create policy guardian_reviews_add on public.guardian_reviews for insert to authenticated
  with check (user_id = any((select public.vq_my_ids())::text[]) and not guardian_id = any((select public.vq_my_ids())::text[]));

-- Posts and comments: names come from the profile, counters from the database.
alter table public.vibe_comments add column user_id text;
alter table public.vibe_reactions add column user_id text default auth.uid()::text;

create function public.vq_stamp_author() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v public.profiles;
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name = 'vibe_posts' then
    select * into v from public.profiles where id = new.user_id;
  else
    select * into v from public.profiles where id = public.vq_my_profile_id();
    new.user_id := coalesce(v.id, auth.uid()::text);
  end if;
  if v.id is null then raise exception 'Create your profile first' using errcode = '42501'; end if;
  new.username := v.handle;
  new.avatar_url := v.photo_url;
  return new;
end $$;
create trigger vq_stamp_post_author before insert on public.vibe_posts
  for each row execute function public.vq_stamp_author();
create trigger vq_stamp_comment_author before insert on public.vibe_comments
  for each row execute function public.vq_stamp_author();

create function public.vq_count_post_activity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_post text := case when tg_op = 'DELETE' then old.post_id else new.post_id end;
        v_step int := case when tg_op = 'DELETE' then -1 else 1 end;
begin
  if tg_table_name = 'vibe_comments' then
    update public.vibe_posts set comments_count = greatest(0, coalesce(comments_count,0) + v_step) where id = v_post;
  else
    update public.vibe_posts set reactions_count = greatest(0, coalesce(reactions_count,0) + v_step) where id = v_post;
  end if;
  return null;
end $$;
create trigger vq_count_comments after insert or delete on public.vibe_comments
  for each row execute function public.vq_count_post_activity();
create trigger vq_count_reactions after insert or delete on public.vibe_reactions
  for each row execute function public.vq_count_post_activity();

create policy posts_read on public.vibe_posts for select to anon, authenticated using (true);
create policy posts_add on public.vibe_posts for insert to authenticated
  with check (user_id = any((select public.vq_my_ids())::text[]) and coalesce(reactions_count,0) = 0 and coalesce(comments_count,0) = 0);
create policy posts_edit on public.vibe_posts for update to authenticated
  using (user_id = any((select public.vq_my_ids())::text[])) with check (user_id = any((select public.vq_my_ids())::text[]));
create policy posts_remove on public.vibe_posts for delete to authenticated using (user_id = any((select public.vq_my_ids())::text[]));
revoke update on public.vibe_posts from authenticated;
grant update (caption, image_url, selfie_url) on public.vibe_posts to authenticated;

create policy comments_read on public.vibe_comments for select to anon, authenticated using (true);
create policy comments_add on public.vibe_comments for insert to authenticated with check (user_id = any((select public.vq_my_ids())::text[]));
create policy comments_remove on public.vibe_comments for delete to authenticated using (user_id = any((select public.vq_my_ids())::text[]));
revoke update on public.vibe_comments from authenticated;

create policy reactions_read on public.vibe_reactions for select to anon, authenticated using (true);
create policy reactions_add on public.vibe_reactions for insert to authenticated with check (user_id = any((select public.vq_my_ids())::text[]));
create policy reactions_remove on public.vibe_reactions for delete to authenticated using (user_id = any((select public.vq_my_ids())::text[]));
revoke update on public.vibe_reactions from authenticated;

-- Public to read, owner to change.
create policy activity_read on public.activity for select to anon, authenticated using (true);
create policy activity_add on public.activity for insert to authenticated with check (user_id = any((select public.vq_my_ids())::text[]));
create policy activity_edit on public.activity for update to authenticated
  using (user_id = any((select public.vq_my_ids())::text[])) with check (user_id = any((select public.vq_my_ids())::text[]));
create policy activity_remove on public.activity for delete to authenticated using (user_id = any((select public.vq_my_ids())::text[]));

create policy members_read on public.community_members for select to anon, authenticated using (true);
create policy members_join on public.community_members for insert to authenticated
  with check (user_id = any((select public.vq_my_ids())::text[]) and role = 'member');
create policy members_leave on public.community_members for delete to authenticated using (user_id = any((select public.vq_my_ids())::text[]));
revoke update on public.community_members from authenticated;

create policy place_reviews_read on public.place_reviews for select to anon, authenticated using (true);
create policy place_reviews_add on public.place_reviews for insert to authenticated with check (author_id = any((select public.vq_my_ids())::text[]));
create policy place_reviews_edit on public.place_reviews for update to authenticated
  using (author_id = any((select public.vq_my_ids())::text[])) with check (author_id = any((select public.vq_my_ids())::text[]));
create policy place_reviews_remove on public.place_reviews for delete to authenticated using (author_id = any((select public.vq_my_ids())::text[]));

create policy flashes_read on public.vibe_flashes for select to anon, authenticated using (true);
create policy flashes_add on public.vibe_flashes for insert to authenticated with check (user_id = any((select public.vq_my_ids())::text[]));
create policy flashes_edit on public.vibe_flashes for update to authenticated
  using (user_id = any((select public.vq_my_ids())::text[])) with check (user_id = any((select public.vq_my_ids())::text[]));
create policy flashes_remove on public.vibe_flashes for delete to authenticated using (user_id = any((select public.vq_my_ids())::text[]));

-- Vibe checks carry photos: only the two people. The person asked answers; the sender may withdraw.
create policy checks_read on public.vibe_checks for select to authenticated
  using (sender_id = any((select public.vq_my_ids())::text[]) or target_id = any((select public.vq_my_ids())::text[]));
create policy checks_send on public.vibe_checks for insert to authenticated
  with check (sender_id = any((select public.vq_my_ids())::text[]) and status = 'pending' and receiver_photo_url is null);
create policy checks_answer on public.vibe_checks for update to authenticated
  using (target_id = any((select public.vq_my_ids())::text[])) with check (target_id = any((select public.vq_my_ids())::text[]));
create policy checks_withdraw on public.vibe_checks for delete to authenticated using (sender_id = any((select public.vq_my_ids())::text[]));
revoke update on public.vibe_checks from authenticated;
grant update (status, receiver_photo_url) on public.vibe_checks to authenticated;

-- Meetups and flash events: the host edits; RSVP lists change only through the server functions.
create policy meetups_read on public.place_meetups for select to anon, authenticated using (true);
create policy meetups_add on public.place_meetups for insert to authenticated
  with check (host_user_id = auth.uid() and cardinality(verified_arrived_ids) = 0 and attendee_ids <@ array[auth.uid()]);
create policy meetups_edit on public.place_meetups for update to authenticated
  using (host_user_id = auth.uid()) with check (host_user_id = auth.uid());
create policy meetups_remove on public.place_meetups for delete to authenticated using (host_user_id = auth.uid());
revoke update on public.place_meetups from authenticated;
grant update (title, description, photo_url, starts_at, expires_at, max_capacity) on public.place_meetups to authenticated;

create policy flash_events_v_read on public.vibe_flash_events for select to anon, authenticated using (true);
create policy flash_events_v_add on public.vibe_flash_events for insert to authenticated
  with check (creator_id = auth.uid() and vq_hunt_pool = 0 and cardinality(verified_arrived_ids) = 0
    and cardinality(claimed_reward_ids) = 0 and going_ids <@ array[auth.uid()] and interested_ids <@ array[auth.uid()]);
create policy flash_events_v_edit on public.vibe_flash_events for update to authenticated
  using (creator_id = auth.uid()) with check (creator_id = auth.uid());
create policy flash_events_v_remove on public.vibe_flash_events for delete to authenticated using (creator_id = auth.uid());
revoke update on public.vibe_flash_events from authenticated;
grant update (title, description, photo_url, starts_at, expires_at, max_capacity, entry_rules) on public.vibe_flash_events to authenticated;

create policy signals_own on public.user_search_signals for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Drift. Rooms and the emoji list are public; everything people write needs sign-in.
create policy rooms_read on public.drift_rooms for select to anon, authenticated using (true);
create policy rooms_announce on public.drift_rooms for update to authenticated
  using (public.vq_can_moderate(id)) with check (public.vq_can_moderate(id));
revoke insert, update, delete on public.drift_rooms from authenticated;
grant update (pinned_announcement) on public.drift_rooms to authenticated;

create policy emojis_read on public.drift_emojis for select to anon, authenticated using (true);
revoke insert, update, delete on public.drift_emojis, public.drift_emoji from authenticated;
alter view public.drift_emoji set (security_invoker = true);

-- Moderators are appointed outside the app.
create policy moderators_read on public.drift_room_moderators for select to authenticated using (public.vq_can_moderate(room_id));
revoke insert, update, delete on public.drift_room_moderators from authenticated;

create policy moderation_read on public.drift_moderation_actions for select to authenticated
  using (moderator_user_id = any((select public.vq_my_ids())::text[]) or public.vq_can_moderate(room_id));
create policy moderation_add on public.drift_moderation_actions for insert to authenticated
  with check (moderator_user_id = any((select public.vq_my_ids())::text[]) and (action_type = 'report' or public.vq_can_moderate(room_id)));
revoke update, delete on public.drift_moderation_actions from authenticated;

create policy aliases_own on public.drift_aliases for all to authenticated
  using (user_id = any((select public.vq_my_ids())::text[])) with check (user_id = any((select public.vq_my_ids())::text[]));

create policy drift_msg_read on public.drift_messages for select to authenticated
  using (expires_at > now() or sender_user_id = any((select public.vq_my_ids())::text[]));
create policy drift_msg_send on public.drift_messages for insert to authenticated
  with check (sender_user_id = any((select public.vq_my_ids())::text[]) and is_pinned is not true
    and expires_at <= now() + interval '3 hours 5 minutes'
    and (alias_id is null or exists(select 1 from public.drift_aliases a where a.id = alias_id and a.user_id = any((select public.vq_my_ids())::text[]))));
create policy drift_msg_pin on public.drift_messages for update to authenticated
  using (public.vq_can_moderate(room_id)) with check (public.vq_can_moderate(room_id));
create policy drift_msg_remove on public.drift_messages for delete to authenticated
  using (sender_user_id = any((select public.vq_my_ids())::text[]) or public.vq_can_moderate(room_id));
revoke update on public.drift_messages from authenticated;
grant update (is_pinned) on public.drift_messages to authenticated;

alter table public.drift_message_reactions add column user_id text default auth.uid()::text;
create policy drift_react_read on public.drift_message_reactions for select to authenticated using (true);
create policy drift_react_add on public.drift_message_reactions for insert to authenticated with check (user_id = any((select public.vq_my_ids())::text[]));
create policy drift_react_remove on public.drift_message_reactions for delete to authenticated using (user_id = any((select public.vq_my_ids())::text[]));
revoke update on public.drift_message_reactions from authenticated;

create policy presence_read on public.drift_room_presence for select to authenticated using (true);
create policy presence_join on public.drift_room_presence for insert to authenticated with check (user_id = any((select public.vq_my_ids())::text[]));
create policy presence_beat on public.drift_room_presence for update to authenticated
  using (user_id = any((select public.vq_my_ids())::text[])) with check (user_id = any((select public.vq_my_ids())::text[]));
create policy presence_leave on public.drift_room_presence for delete to authenticated using (user_id = any((select public.vq_my_ids())::text[]));

create policy bottles_read on public.drift_bottles for select to authenticated
  using (sender_user_id = any((select public.vq_my_ids())::text[]) or (picked_up is not true and expires_at > now()));
create policy bottles_cast on public.drift_bottles for insert to authenticated
  with check (sender_user_id = any((select public.vq_my_ids())::text[]) and picked_up is not true and picked_up_by_user_id is null
    and expires_at <= now() + interval '12 hours 5 minutes');
-- Senders may take theirs back; expired ones are swept by the scheduled job below.
create policy bottles_remove on public.drift_bottles for delete to authenticated using (sender_user_id = any((select public.vq_my_ids())::text[]));
revoke update on public.drift_bottles from authenticated;

create policy threads_read on public.drift_private_threads for select to authenticated
  using (user_1_id = any((select public.vq_my_ids())::text[]) or user_2_id = any((select public.vq_my_ids())::text[]));
create policy threads_start on public.drift_private_threads for insert to authenticated
  with check (user_1_id = any((select public.vq_my_ids())::text[]) and not user_2_id = any((select public.vq_my_ids())::text[]) and status = 'active'
    and expires_at <= now() + interval '3 hours 5 minutes');
create policy threads_close on public.drift_private_threads for update to authenticated
  using (user_1_id = any((select public.vq_my_ids())::text[]) or user_2_id = any((select public.vq_my_ids())::text[]))
  with check ((user_1_id = any((select public.vq_my_ids())::text[]) or user_2_id = any((select public.vq_my_ids())::text[])) and status in ('closed','blocked'));
revoke update, delete on public.drift_private_threads from authenticated;
grant update (status) on public.drift_private_threads to authenticated;

create policy private_msg_read on public.drift_private_messages for select to authenticated
  using (public.vq_in_drift_thread(thread_id));
create policy private_msg_send on public.drift_private_messages for insert to authenticated
  with check (sender_user_id = any((select public.vq_my_ids())::text[]) and public.vq_in_drift_thread(thread_id)
    and expires_at <= now() + interval '3 hours 5 minutes'
    and exists(select 1 from public.drift_private_threads t where t.id = thread_id and t.status = 'active'));
create policy private_msg_remove on public.drift_private_messages for delete to authenticated
  using (sender_user_id = any((select public.vq_my_ids())::text[]));
revoke update on public.drift_private_messages from authenticated;

create policy reveal_read on public.drift_reveal_requests for select to authenticated
  using (public.vq_in_drift_thread(thread_id));
revoke insert, update, delete on public.drift_reveal_requests from authenticated;

create function public.rpc_pickup_drift_bottle(p_bottle_id uuid, p_handle text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); b public.drift_bottles; v_me text; v_thread uuid;
begin
  if v_uid is null then raise exception 'Sign in to pick up a bottle' using errcode = '42501'; end if;
  select * into b from public.drift_bottles where id = p_bottle_id for update;
  if not found or b.picked_up or b.expires_at <= now() then
    return jsonb_build_object('success',false,'error','This bottle is gone.');
  end if;
  if b.sender_user_id = any((select public.vq_my_ids())::text[]) then
    return jsonb_build_object('success',false,'error','You cannot pick up your own bottle.');
  end if;
  v_me := coalesce(public.vq_my_profile_id(), v_uid::text);

  select id into v_thread from public.drift_private_threads
    where expires_at > now() and status = 'active'
      and ((user_1_id = b.sender_user_id and user_2_id = v_me) or (user_1_id = v_me and user_2_id = b.sender_user_id))
    limit 1;
  if v_thread is null then
    insert into public.drift_private_threads (room_id, alias_1_handle, user_1_id, alias_2_handle, user_2_id)
      values (b.room_id, b.sender_alias_handle, b.sender_user_id, left(coalesce(nullif(trim(p_handle),''),'@voyager'),40), v_me)
      on conflict (room_id, user_1_id, user_2_id) do update
        set status = 'active', created_at = now(), expires_at = now() + interval '3 hours'
      returning id into v_thread;
    -- A revived thread starts without the old reveal requests.
    delete from public.drift_reveal_requests where thread_id = v_thread;
  end if;
  insert into public.drift_private_messages (thread_id, sender_user_id, sender_alias_handle, content)
    values (v_thread, b.sender_user_id, b.sender_alias_handle, '🌊 [Bottle Picked Up]: "'||b.content||'"');
  delete from public.drift_bottles where id = b.id;
  return jsonb_build_object('success',true,'thread_id',v_thread);
end $$;

create function public.rpc_request_drift_reveal(p_thread_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.drift_private_threads; v_me text; v_other text; v_mutual boolean;
begin
  if auth.uid() is null then raise exception 'Sign in to reveal' using errcode = '42501'; end if;
  select * into t from public.drift_private_threads where id = p_thread_id for update;
  if not found or not (t.user_1_id = any((select public.vq_my_ids())::text[]) or t.user_2_id = any((select public.vq_my_ids())::text[]))
     or t.status <> 'active' or t.expires_at <= now() then
    return jsonb_build_object('success',false,'error','This private Drift is not available.');
  end if;
  if t.user_1_id = any((select public.vq_my_ids())::text[]) then v_me := t.user_1_id; v_other := t.user_2_id;
  else v_me := t.user_2_id; v_other := t.user_1_id; end if;

  insert into public.drift_reveal_requests (thread_id, requester_user_id, target_user_id)
    values (t.id, v_me, v_other) on conflict (thread_id, requester_user_id) do nothing;
  v_mutual := exists(select 1 from public.drift_reveal_requests where thread_id = t.id and requester_user_id = v_other);
  if v_mutual then
    update public.drift_reveal_requests set status = 'accepted', updated_at = now() where thread_id = t.id;
    if (select count(*) from public.profiles where id in (v_me, v_other)) = 2 then
      insert into public.confirmed_vibes (user_1_id, user_2_id) values (v_me, v_other) on conflict do nothing;
    end if;
  end if;
  return jsonb_build_object('success',true,'mutual',v_mutual);
end $$;

revoke execute on function public.vq_my_ids(), public.vq_my_profile_id(), public.vq_is_platform_admin(), public.vq_can_moderate(text),
  public.vq_in_drift_thread(uuid), public.rpc_pickup_drift_bottle(uuid,text), public.rpc_request_drift_reveal(uuid),
  public.vq_stamp_author(), public.vq_count_post_activity() from public, anon, authenticated;
grant execute on function public.vq_my_ids(), public.vq_my_profile_id(), public.vq_is_platform_admin(), public.vq_can_moderate(text),
  public.vq_in_drift_thread(uuid), public.rpc_pickup_drift_bottle(uuid,text), public.rpc_request_drift_reveal(uuid)
  to authenticated;

-- Uploads. Public buckets still serve a file to anyone holding its link; these rules stop
-- anonymous uploads, listing and touching other people's files.
drop policy "Allow public storage insert" on storage.objects;
drop policy "Allow public storage select" on storage.objects;
drop policy "Authenticated Upload vibe-media" on storage.objects;
drop policy "Public Access vibe-media" on storage.objects;
create policy vq_shared_media_upload on storage.objects for insert to authenticated
  with check (bucket_id in ('vibe-media','drift_media') and owner_id = auth.uid()::text);
create policy vq_shared_media_own_read on storage.objects for select to authenticated
  using (bucket_id in ('vibe-media','drift_media') and owner_id = auth.uid()::text);
create policy vq_shared_media_own_delete on storage.objects for delete to authenticated
  using (bucket_id in ('vibe-media','drift_media') and owner_id = auth.uid()::text);
-- 'media' and 'users' are read through signed links only.
update storage.buckets set public = false where id in ('media','users');

-- One effect per double tap or second device; one owner per handle whatever the capitals.
create unique index profiles_handle_lower_unique on public.profiles (lower(handle));
create unique index vibe_reactions_one_per_person on public.vibe_reactions (post_id, user_id) where user_id is not null;
create unique index handshakes_one_pending on public.handshakes (user_id, guardian_id) where status = 'pending';

-- Sending VQ: the server finds the recipient; an unknown name moves nothing.
create function public.rpc_send_vq(p_recipient text, p_amount numeric, p_type text, p_note text, p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_name text := regexp_replace(trim(coalesce(p_recipient,'')), '^@', ''); v_profile text; v_to uuid;
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if v_uid is null then raise exception 'Sign in to send VQ' using errcode='42501'; end if;
  if p_type not in ('tip','transfer') or p_amount is null or p_amount <= 0 or coalesce(p_key,'') = '' then
    return jsonb_build_object('success',false,'error','Invalid transfer.');
  end if;
  select id into v_profile from public.profiles where id = v_name or lower(handle) = lower(v_name)
    order by (id = v_name) desc limit 1;
  v_profile := coalesce(v_profile, v_name);
  if regexp_replace(v_profile, '^usr_', '') ~* v_uuid then v_to := regexp_replace(v_profile, '^usr_', '')::uuid;
  else select auth_user_id into v_to from public.s00_test_identity_links where legacy_profile_id = v_profile limit 1;
  end if;
  if v_to is null or not exists(select 1 from auth.users where id = v_to) then
    return jsonb_build_object('success',false,'error','That explorer was not found.');
  end if;
  if v_to = v_uid then return jsonb_build_object('success',false,'error','You cannot send VQ to yourself.'); end if;
  perform public.execute_vq_transfer(v_uid::text||':'||p_key, v_to, p_amount, p_type, left(p_note, 200));
  return jsonb_build_object('success',true);
end $$;
revoke execute on function public.execute_vq_transfer(text,uuid,numeric,text,text) from public, anon, authenticated;
revoke execute on function public.rpc_send_vq(text,numeric,text,text,text) from public, anon;
grant execute on function public.rpc_send_vq(text,numeric,text,text,text) to authenticated;

-- Older privileged functions: fixed search path. Drift cleanup runs on the server only.
alter function public.execute_vq_transfer(text,uuid,numeric,text,text) set search_path = public, pg_temp;
alter function public.rpc_get_unified_vibe_flash_board() set search_path = public, pg_temp;
alter function public.rpc_get_venue_mayor_and_badges(text,uuid) set search_path = public, pg_temp;
alter function public.cleanup_expired_drift() set search_path = public, pg_temp;
revoke execute on function public.cleanup_expired_drift() from public, anon, authenticated;
-- Signed-out visitors have nothing to do with these.
revoke execute on function public.join_flash_event(uuid), public.cancel_flash_event_rsvp(uuid),
  public.rpc_get_unified_vibe_flash_board() from public, anon;
grant execute on function public.join_flash_event(uuid), public.cancel_flash_event_rsvp(uuid),
  public.rpc_get_unified_vibe_flash_board() to authenticated;
do $$ begin
  if exists(select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('vq-cleanup-expired-drift', '*/10 * * * *', 'select public.cleanup_expired_drift()');
  end if;
end $$;

-- Upload limits (the free plan caps a file at 50 MB).
update storage.buckets set file_size_limit = 52428800,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','audio/*','video/*'] where id in ('vibe-media','drift_media');
update storage.buckets set file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'] where id in ('media','users');

commit;
