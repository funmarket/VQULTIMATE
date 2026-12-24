-- Freshness: opening hours, "last confirmed", and "this is wrong" reports for places.
-- Additive: the released app keeps working before and after. Not applied to live.
alter table public.places add column opening_hours text check (length(opening_hours) <= 220);
alter table public.places add column hidden_at timestamptz;
-- A place the moderator hid disappears from every read the app makes.
create policy "Hidden places" on public.places as restrictive for select using (hidden_at is null);

-- When someone last confirmed or checked in at each place. Dates only, never who.
create function public.vq_place_freshness(p_place_ids text[])
returns table(place_id text, confirmed_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select ids.id, greatest(
    (select max(v.created_at) from public.place_validations v where v.place_id = ids.id),
    (select max(c.created_at) from public.place_checkins c where c.place_id = ids.id))
  from (select distinct unnest(p_place_ids[1:200]) as id) ids
$$;
revoke all on function public.vq_place_freshness(text[]) from public;
grant execute on function public.vq_place_freshness(text[]) to anon, authenticated;
create index if not exists place_checkins_latest_idx on public.place_checkins (place_id, created_at desc);

alter table public.reports drop constraint reports_reason_check;
alter table public.reports add constraint reports_reason_check check (reason in
  ('harassment','hate','sexual','violence','self_harm','minor','spam','scam','other',
   'closed','wrong_location','wrong_details','not_real'));

create or replace function safety.subject(p_type text, p_id text, out author text, out evidence jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare v_me text[] := public.vq_my_ids();
begin
  case p_type
    when 'profile' then select p.id, jsonb_build_object('text', p.display_name||E'\n'||p.bio, 'image', p.photo_url) into author, evidence from public.profiles p where p.id = p_id;
    when 'post' then select p.user_id, jsonb_build_object('text', p.caption, 'image', nullif(p.image_url,'')) into author, evidence from public.vibe_posts p where p.id = p_id;
    when 'comment' then select c.user_id, jsonb_build_object('text', c.content) into author, evidence from public.vibe_comments c where c.id = p_id;
    when 'direct_message' then select m.sender_id, jsonb_build_object('text', m.content) into author, evidence from public.direct_messages m
      where m.id = p_id and (m.sender_id = any(v_me) or m.recipient_id = any(v_me));
    when 'drift_message' then select m.sender_user_id, jsonb_build_object('text', m.content, 'image', m.media_url) into author, evidence from public.drift_messages m where m.id = p_id::uuid;
    when 'drift_private_message' then select m.sender_user_id, jsonb_build_object('text', m.content, 'image', m.media_url) into author, evidence from public.drift_private_messages m
      where m.id = p_id::uuid and public.vq_in_drift_thread(m.thread_id);
    when 'drift_person' then -- The person's id: evidence is their Drift name and newest room messages.
      select p_id, jsonb_build_object('text', max(a.handle)||coalesce(E'\n'||(select string_agg(m.content, E'\n') from
        (select content from public.drift_messages where sender_user_id = p_id order by created_at desc limit 10) m), '')) into author, evidence
      from public.drift_aliases a where a.user_id = p_id having count(*) > 0;
    when 'meetup' then select m.host_user_id::text, jsonb_build_object('text', m.title||E'\n'||m.description, 'image', m.photo_url) into author, evidence from public.place_meetups m where m.id = p_id::uuid;
    when 'flash' then select f.creator_id::text, jsonb_build_object('text', f.title||E'\n'||f.description, 'image', f.photo_url) into author, evidence from public.vibe_flash_events f where f.id = p_id::uuid;
    when 'trail' then select t.author_id, jsonb_build_object('text', t.name||E'\n'||coalesce(t.story,'')) into author, evidence from public.vibe_trails t where t.id = p_id;
    when 'place' then -- No author: a wrong listing is corrected, nobody is suspended for it.
      select null, jsonb_build_object('text', p.name||E'\n'||coalesce(p.address,''), 'image', p.image_url) into author, evidence
      from public.places p where p.id = p_id::uuid and p.hidden_at is null;
    else raise exception 'This cannot be reported.' using errcode = '22023';
  end case;
end $$;

create or replace function public.rpc_moderate(p_type text, p_id text, p_remove boolean, p_suspend_days integer default null, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_key text; v_action text := concat_ws('+', case when p_remove then 'remove' end, case when p_suspend_days is not null then 'suspend:'||p_suspend_days end);
begin
  perform safety.require_moderator();
  select max(author_key) into v_key from public.reports where subject_type = p_type and subject_id = p_id and status = 'open';
  if not found or not exists(select 1 from public.reports where subject_type = p_type and subject_id = p_id and status = 'open') then
    raise exception 'This report was already handled.' using errcode = 'P0002'; end if;
  if p_suspend_days is not null then
    if p_suspend_days < 0 then raise exception 'Choose a real duration.' using errcode = '22023'; end if;
    if exists(select 1 from public.vq_admin_assignments a where a.auth_user_id::text = v_key and a.active) then
      raise exception 'An administrator cannot be suspended.' using errcode = '22023'; end if;
    if not exists(select 1 from auth.users u where u.id::text = v_key) then raise exception 'There is no account to suspend.' using errcode = 'P0002'; end if;
    insert into public.account_safety (auth_user_id, suspended_until, suspension_note)
      values (v_key::uuid, case when p_suspend_days = 0 then 'infinity' else now() + make_interval(days => p_suspend_days) end, left(p_note,500))
      on conflict (auth_user_id) do update set suspended_until = greatest(public.account_safety.suspended_until, excluded.suspended_until), suspension_note = excluded.suspension_note;
  end if;
  if p_remove then
    case p_type
      when 'profile' then update public.profiles set display_name = handle, bio = '', photo_url = null where id = p_id;
      when 'post' then delete from public.vibe_posts where id = p_id;
      when 'comment' then delete from public.vibe_comments where id = p_id;
      when 'direct_message' then delete from public.direct_messages where id = p_id;
      when 'drift_message' then delete from public.drift_messages where id = p_id::uuid;
      when 'drift_private_message' then delete from public.drift_private_messages where id = p_id::uuid;
      when 'drift_person' then delete from public.drift_messages where sender_user_id = p_id;
      when 'meetup' then delete from public.place_meetups where id = p_id::uuid;
      when 'flash' then delete from public.vibe_flash_events where id = p_id::uuid;
      when 'place' then update public.places set hidden_at = now() where id = p_id::uuid;
      when 'trail' then
        delete from public.trail_media where trail_id = p_id;
        delete from public.tour_reservation_requests where tour_id = p_id;
        delete from public.vibe_trails where id = p_id;
    end case;
  end if;
  update public.reports set status = case when v_action = '' then 'dismissed' else 'actioned' end, handled_by = auth.uid(), handled_at = now()
    where subject_type = p_type and subject_id = p_id and status = 'open';
  insert into public.moderation_log (moderator_id, subject_type, subject_id, author_key, action, note)
    values (auth.uid(), p_type, p_id, v_key, coalesce(nullif(v_action,''),'dismiss'), left(coalesce(p_note,''),500));
end $$;
