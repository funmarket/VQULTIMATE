-- Step 5: cheaper reads for many people at once, and connection pulls that really save. Not applied to live.

-- One request for a page of places instead of downloading every check-in and validation row.
create function public.vq_place_stats(p_place_ids text[])
returns table(place_id text, reward integer, pool integer, confidence integer, confirmations bigint, checkins bigint)
language sql stable security definer set search_path = '' as $$
  select ids.id, promo.reward_per_checkin, promo.remaining_vq_pool,
    (select v.resulting_confidence from public.place_validations v where v.place_id = ids.id order by v.created_at desc limit 1),
    (select count(*) from public.place_validations v where v.place_id = ids.id),
    (select count(*) from public.place_checkins c where c.place_id = ids.id)
  from (select distinct unnest(p_place_ids[1:200]) as id) ids
  left join lateral (
    select p.reward_per_checkin, p.remaining_vq_pool from public.place_promotions p
    where p.place_id = ids.id and p.status = 'active' and p.remaining_vq_pool >= p.reward_per_checkin
    order by p.created_at desc limit 1) promo on true
$$;

-- One request for all Drift rooms instead of one per room.
create function public.vq_drift_room_counts()
returns table(room_id text, souls bigint)
language sql stable security definer set search_path = '' as $$
  select p.room_id, count(*) from public.drift_room_presence p
  where p.last_heartbeat > now() - interval '90 seconds' group by p.room_id
$$;

-- Accepting a pull changes two tables, so it is one step on the server. Only the recipient may answer.
create function public.rpc_respond_connection_pull(p_pull_id text, p_accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_pull public.connection_pulls;
begin
  select * into v_pull from public.connection_pulls
    where id = p_pull_id and recipient_id = any(public.vq_my_ids()) for update;
  if not found then raise exception 'This Pull was not found.' using errcode = 'P0002'; end if;
  if v_pull.status = (case when p_accept then 'accepted' else 'passed' end) then return; end if;
  if v_pull.status <> 'pending' then raise exception 'This Pull was already answered.' using errcode = 'P0001'; end if;
  update public.connection_pulls set status = case when p_accept then 'accepted' else 'passed' end, updated_at = now() where id = v_pull.id;
  if p_accept then
    insert into public.confirmed_vibes (user_1_id, user_2_id, origin_pull_id)
      values (v_pull.sender_id, v_pull.recipient_id, v_pull.id) on conflict do nothing;
  end if;
end $$;

revoke all on function public.vq_place_stats(text[]), public.vq_drift_room_counts(), public.rpc_respond_connection_pull(text, boolean) from public, anon, authenticated;
grant execute on function public.vq_place_stats(text[]), public.vq_drift_room_counts() to anon, authenticated;
grant execute on function public.rpc_respond_connection_pull(text, boolean) to authenticated;

-- Reads that had no index.
create index if not exists place_validations_latest_idx on public.place_validations (place_id, created_at desc);
create index if not exists direct_messages_recipient_idx on public.direct_messages (recipient_id, created_at desc);
create index if not exists vibe_comments_post_idx on public.vibe_comments (post_id, created_at desc);
create index if not exists vq_transactions_from_idx on public.vq_transactions (from_user_id, created_at desc);
create index if not exists vq_transactions_to_idx on public.vq_transactions (to_user_id, created_at desc);
create index if not exists place_meetups_starts_idx on public.place_meetups (starts_at);
create index if not exists drift_private_threads_second_idx on public.drift_private_threads (user_2_id);
create index if not exists notifications_person_idx on public.notifications (user_id, created_at desc);

-- The Add a Place form uploads here, but the bucket never existed.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('place_photos', 'place_photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
  on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create policy place_photos_own_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'place_photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
