-- Step 6: 18+ confirmation, block, mute, report, moderation, suspension and account deletion.
-- Owner decisions: minimum age 18; deletion erases personal data but keeps nameless VQ records; the
-- platform administrator is the only moderator. Not applied to live.

-- Helpers live in a schema the API does not expose, so nobody can ask "who blocked me?".
create schema safety;
revoke all on schema safety from public;
grant usage on schema safety to authenticated;

-- Only the fact of confirmation is stored, never the birth date.
create table public.account_safety (
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  adult_confirmed_at timestamptz,
  suspended_until timestamptz,
  suspension_note text check (length(suspension_note) <= 500)
);
create table public.user_blocks (
  blocker_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  blocked_key text not null,
  kind text not null check (kind in ('block','mute')),
  -- The name the blocker knew them by. For Drift this is the alias, so blocking never reveals a profile.
  label text not null default '' check (length(label) <= 60),
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_key),
  check (blocker_id::text <> blocked_key)
);
create index user_blocks_blocked_idx on public.user_blocks (blocked_key) where kind = 'block';
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  subject_type text not null,
  subject_id text not null,
  author_key text,
  reason text not null check (reason in ('harassment','hate','sexual','violence','self_harm','minor','spam','scam','other')),
  details text not null default '' check (length(details) <= 500),
  -- What was reported, copied when reported: Drift messages disappear after three hours.
  evidence jsonb not null default '{}',
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  created_at timestamptz not null default now(),
  handled_by uuid references auth.users(id) on delete set null,
  handled_at timestamptz
);
create unique index reports_one_open_per_person on public.reports (reporter_id, subject_type, subject_id) where status = 'open';
create index reports_open_idx on public.reports (created_at) where status = 'open';
create table public.moderation_log (
  id bigint generated always as identity primary key,
  moderator_id uuid references auth.users(id) on delete set null,
  subject_type text not null,
  subject_id text not null,
  author_key text,
  action text not null,
  note text not null default '' check (length(note) <= 500),
  created_at timestamptz not null default now()
);
alter table public.account_safety enable row level security;
alter table public.user_blocks enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_log enable row level security;
revoke all on public.account_safety, public.user_blocks, public.reports, public.moderation_log from public, anon, authenticated;
grant select on public.user_blocks to authenticated;
create policy blocks_own on public.user_blocks for select to authenticated using (blocker_id = (select auth.uid()));

-- One key per person, whichever id form a table uses.
create function safety.key(p_id text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select l.auth_user_id::text from public.s00_test_identity_links l where l.legacy_profile_id = p_id limit 1),
    regexp_replace(p_id, '^usr_', ''))
$$;
create function safety.id_forms(p_keys text[]) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(f), '{}') from (
    select k from unnest(p_keys) k union select 'usr_'||k from unnest(p_keys) k
    union select l.legacy_profile_id from public.s00_test_identity_links l where l.auth_user_id::text = any(p_keys)) x(f)
$$;
create function safety.blocked_pair(p_a text, p_b text) returns boolean
language sql stable security definer set search_path = '' as $$
  with k as (select safety.key(p_a) a, safety.key(p_b) b)
  select exists(select 1 from k join public.user_blocks u on u.kind = 'block'
    and ((u.blocker_id::text = k.a and u.blocked_key = k.b) or (u.blocker_id::text = k.b and u.blocked_key = k.a)))
$$;
-- Blocked either way.
create function safety.blocked_ids() returns text[]
language sql stable security definer set search_path = '' as $$
  select safety.id_forms(array(
    select u.blocked_key from public.user_blocks u where u.blocker_id = auth.uid() and u.kind = 'block'
    union select u.blocker_id::text from public.user_blocks u where u.blocked_key = auth.uid()::text and u.kind = 'block'))
$$;
-- Blocked either way, or muted by me.
create function safety.hidden_ids() returns text[]
language sql stable security definer set search_path = '' as $$
  select safety.id_forms(array(
    select u.blocked_key from public.user_blocks u where u.blocker_id = auth.uid()
    union select u.blocker_id::text from public.user_blocks u where u.blocked_key = auth.uid()::text and u.kind = 'block'))
$$;

-- Restrictive rules narrow what the existing rules allow.
create policy safety_posts on public.vibe_posts as restrictive for select to authenticated using (user_id <> all((select safety.hidden_ids())::text[]));
create policy safety_comments on public.vibe_comments as restrictive for select to authenticated using (coalesce(user_id,'') <> all((select safety.hidden_ids())::text[]));
create policy safety_drift_messages on public.drift_messages as restrictive for select to authenticated using (sender_user_id <> all((select safety.hidden_ids())::text[]));
create policy safety_presence on public.drift_room_presence as restrictive for select to authenticated using (user_id <> all((select safety.blocked_ids())::text[]));
create policy safety_bottles on public.drift_bottles as restrictive for select to authenticated using (coalesce(sender_user_id,'') <> all((select safety.hidden_ids())::text[]));
create policy safety_meetups on public.place_meetups as restrictive for select to authenticated using (host_user_id::text <> all((select safety.blocked_ids())::text[]));
create policy safety_flashes on public.vibe_flash_events as restrictive for select to authenticated using (creator_id::text <> all((select safety.blocked_ids())::text[]));

-- Triggers, not rules, guard writes: they also cover the server functions.
create function safety.guard_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.account_safety;
begin
  if auth.uid() is not null then
    select * into s from public.account_safety where auth_user_id = auth.uid();
    if s.suspended_until > now() then
      raise exception 'Your account is suspended.' using errcode = '42501', hint = 'suspended';
    end if;
    -- A single argument means: suspension only.
    if tg_nargs <> 1 and s.adult_confirmed_at is null then
      raise exception 'Confirm that you are 18 or older first.' using errcode = '42501', hint = 'adult';
    end if;
  end if;
  if tg_nargs = 2 and safety.blocked_pair(to_jsonb(new)->>tg_argv[0], to_jsonb(new)->>tg_argv[1]) then
    raise exception 'You cannot contact this person.' using errcode = '42501', hint = 'blocked';
  end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['vibe_posts','vibe_reactions','drift_messages','drift_private_messages','drift_bottles',
    'drift_aliases','drift_room_presence','drift_message_reactions','place_meetups','vibe_flash_events','vibe_flashes','places',
    'place_reviews','place_checkins','place_validations','place_promotions','vibe_trails','trail_media','guardian_profiles',
    'social_posts','social_post_comments','activity','community_members','tour_reservation_requests']
  loop execute format('create trigger safety_guard before insert on public.%I for each row execute function safety.guard_write()', t); end loop;
end $$;
create trigger safety_guard before insert on public.direct_messages for each row execute function safety.guard_write('sender_id','recipient_id');
create trigger safety_guard before insert on public.handshakes for each row execute function safety.guard_write('user_id','guardian_id');
create trigger safety_guard before insert on public.connection_pulls for each row execute function safety.guard_write('sender_id','recipient_id');
create trigger safety_guard before insert on public.confirmed_vibes for each row execute function safety.guard_write('user_1_id','user_2_id');
create trigger safety_guard before insert on public.follows for each row execute function safety.guard_write('follower_id','following_id');
create trigger safety_guard before insert on public.vibe_checks for each row execute function safety.guard_write('sender_id','target_id');
create trigger safety_guard before insert on public.guardian_reviews for each row execute function safety.guard_write('user_id','guardian_id');
create trigger safety_guard before insert on public.vq_transactions for each row execute function safety.guard_write('from_user_id','to_user_id');
create trigger safety_guard before insert on public.drift_private_threads for each row execute function safety.guard_write('user_1_id','user_2_id');
create trigger safety_guard_revive before update of status on public.drift_private_threads for each row when (new.status = 'active') execute function safety.guard_write('user_1_id','user_2_id');
create trigger safety_guard_edit before update of caption, image_url, selfie_url on public.vibe_posts for each row execute function safety.guard_write('suspension');
create trigger safety_guard_edit before update of display_name, bio, photo_url on public.profiles for each row execute function safety.guard_write('suspension');

-- Comments: also refused on the post of someone who is blocked, or who blocked you.
create function safety.guard_comment() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and exists(select 1 from public.vibe_posts p where p.id = new.post_id and safety.blocked_pair(auth.uid()::text, p.user_id)) then
    raise exception 'You cannot contact this person.' using errcode = '42501', hint = 'blocked';
  end if;
  return new;
end $$;
create trigger safety_guard before insert on public.vibe_comments for each row execute function safety.guard_write();
create trigger safety_guard_post before insert on public.vibe_comments for each row execute function safety.guard_comment();

-- Joining a gathering of someone who is blocked, or who blocked you.
create function safety.guard_rsvp() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_old jsonb := to_jsonb(old); v_new jsonb := to_jsonb(new); c text; v_id text;
begin
  foreach c in array tg_argv[1:] loop
    for v_id in select jsonb_array_elements_text(v_new->c) except select jsonb_array_elements_text(v_old->c) loop
      if safety.blocked_pair(v_id, v_new->>tg_argv[0]) then
        raise exception 'You cannot join this gathering.' using errcode = '42501', hint = 'blocked';
      end if;
    end loop;
  end loop;
  return new;
end $$;
create trigger safety_guard_rsvp before update of attendee_ids on public.place_meetups for each row execute function safety.guard_rsvp('host_user_id','attendee_ids');
create trigger safety_guard_rsvp before update of going_ids, interested_ids on public.vibe_flash_events for each row execute function safety.guard_rsvp('creator_id','going_ids','interested_ids');

create function public.rpc_my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('adult', coalesce(bool_or(s.adult_confirmed_at is not null), false),
    'suspended_until', max(s.suspended_until) filter (where s.suspended_until > now()))
  from public.account_safety s where s.auth_user_id = auth.uid()
$$;

create function public.rpc_confirm_adult(p_birth_date date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_birth_date is null or p_birth_date < date '1900-01-01' or p_birth_date > current_date then
    raise exception 'Enter a real birth date.' using errcode = '22023'; end if;
  if p_birth_date > (current_date - interval '18 years')::date then
    raise exception 'VibeQuest is only for people aged 18 or older.' using errcode = 'P0001'; end if;
  insert into public.account_safety (auth_user_id, adult_confirmed_at) values (auth.uid(), now())
    on conflict (auth_user_id) do update set adult_confirmed_at = coalesce(public.account_safety.adult_confirmed_at, now());
end $$;

-- p_kind: 'block', 'mute', or null to undo.
create function public.rpc_set_block(p_person text, p_kind text, p_label text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_key text := safety.key(p_person); v_me text[]; v_them text[];
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if v_key is null or v_key = '' or v_key = auth.uid()::text then raise exception 'You cannot block yourself.' using errcode = '22023'; end if;
  if p_kind is null then
    delete from public.user_blocks where blocker_id = auth.uid() and blocked_key = v_key;
    return;
  end if;
  insert into public.user_blocks (blocker_id, blocked_key, kind, label) values (auth.uid(), v_key, p_kind, left(coalesce(p_label,''),60))
    on conflict (blocker_id, blocked_key) do update set kind = excluded.kind;
  if p_kind <> 'block' then return; end if;
  v_me := public.vq_my_ids(); v_them := safety.id_forms(array[v_key]);
  -- Undo what connects the two people. Unblocking does not bring it back.
  delete from public.follows where (follower_id = any(v_me) and following_id = any(v_them)) or (follower_id = any(v_them) and following_id = any(v_me));
  update public.connection_pulls set status = 'cancelled', updated_at = now() where status = 'pending'
    and ((sender_id = any(v_me) and recipient_id = any(v_them)) or (sender_id = any(v_them) and recipient_id = any(v_me)));
  update public.handshakes set status = 'declined' where status = 'pending'
    and ((user_id = any(v_me) and guardian_id = any(v_them)) or (user_id = any(v_them) and guardian_id = any(v_me)));
  update public.drift_private_threads set status = 'blocked' where status = 'active'
    and ((user_1_id = any(v_me) and user_2_id = any(v_them)) or (user_1_id = any(v_them) and user_2_id = any(v_me)));
end $$;

-- Finds what is reported. Private messages are found only for the people in them.
create function safety.subject(p_type text, p_id text, out author text, out evidence jsonb)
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
    else raise exception 'This cannot be reported.' using errcode = '22023';
  end case;
end $$;

create function public.rpc_report(p_type text, p_id text, p_reason text, p_details text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if auth.uid() is null then raise exception 'Sign in to report.' using errcode = '42501'; end if;
  if (select count(*) from public.reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then
    raise exception 'You have sent many reports today. Please try again tomorrow.' using errcode = 'P0001'; end if;
  select * into v from safety.subject(p_type, p_id);
  if v.evidence is null then raise exception 'This is no longer available.' using errcode = 'P0002'; end if;
  insert into public.reports (reporter_id, subject_type, subject_id, author_key, reason, details, evidence)
    values (auth.uid(), p_type, p_id, safety.key(v.author), p_reason, left(trim(coalesce(p_details,'')),500), v.evidence)
    on conflict (reporter_id, subject_type, subject_id) where status = 'open' do nothing;
end $$;

create function safety.require_moderator() returns void
language plpgsql stable security definer set search_path = '' as $$
begin if not public.vq_is_platform_admin() then raise exception 'Only the administrator can do this.' using errcode = '42501'; end if; end $$;

-- One row per reported item; people at risk first, then most reported.
create function public.rpc_moderation_queue() returns table(subject_type text, subject_id text, author_handle text, author_can_be_suspended boolean,
  suspended_until timestamptz, reasons text[], details text[], evidence jsonb, report_count bigint, first_reported_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform safety.require_moderator();
  return query
    select r.subject_type, r.subject_id,
      (select p.handle from public.profiles p where p.id = any(safety.id_forms(array[max(r.author_key)])) limit 1),
      exists(select 1 from auth.users u where u.id::text = max(r.author_key)),
      (select s.suspended_until from public.account_safety s where s.auth_user_id::text = max(r.author_key) and s.suspended_until > now()),
      array_agg(distinct r.reason), array_remove(array_agg(distinct r.details), ''), (array_agg(r.evidence order by r.created_at))[1], count(*), min(r.created_at)
    from public.reports r where r.status = 'open' group by r.subject_type, r.subject_id
    order by bool_or(r.reason in ('minor','self_harm','violence')) desc, count(*) desc, min(r.created_at) limit 100;
end $$;

-- p_suspend_days: null leaves the account alone, 0 is permanent. Closes every open report about the item.
create function public.rpc_moderate(p_type text, p_id text, p_remove boolean, p_suspend_days integer default null, p_note text default '') returns void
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

create function public.rpc_suspended_accounts() returns table(account_id uuid, handle text, suspended_until timestamptz, note text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform safety.require_moderator();
  return query select s.auth_user_id, (select p.handle from public.profiles p where p.id = any(safety.id_forms(array[s.auth_user_id::text])) limit 1),
    s.suspended_until, s.suspension_note from public.account_safety s where s.suspended_until > now() order by s.suspended_until limit 200;
end $$;
create function public.rpc_lift_suspension(p_account_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform safety.require_moderator();
  update public.account_safety set suspended_until = null, suspension_note = null where auth_user_id = p_account_id;
  insert into public.moderation_log (moderator_id, subject_type, subject_id, author_key, action) values (auth.uid(), 'account', p_account_id::text, p_account_id::text, 'lift');
end $$;

-- The Trail guards protect against app users. Moderation and deletion run as the database owner.
drop trigger vq_trail_write_guard_trigger on public.vibe_trails;
create trigger vq_trail_write_guard_trigger before insert or update on public.vibe_trails
  for each row when (current_user in ('anon','authenticated')) execute function public.vq_trail_write_guard();

-- Account deletion, called only by the delete-account function: list files, erase rows, then remove the login.
create function public.vq_account_files(p_account_id uuid) returns table(bucket_id text, name text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id, o.name from storage.objects o
  where o.owner_id = p_account_id::text or split_part(o.name, '/', 1) = p_account_id::text limit 1000
$$;
create function public.vq_erase_account(p_account_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_key text := p_account_id::text; ids text[]; v_balance numeric; v_trails text[]; nobody constant uuid := '00000000-0000-0000-0000-000000000000';
begin
  if exists(select 1 from public.vq_admin_assignments a where a.auth_user_id = p_account_id and a.active) then
    raise exception 'An administrator account cannot be deleted here.' using errcode = '22023'; end if;
  ids := safety.id_forms(array[v_key]);

  -- VQ: close the balance with a record, then remove every name from the history.
  select available_balance + locked_balance into v_balance from public.vq_accounts where user_id = p_account_id for update;
  if v_balance > 0 then
    insert into public.vq_transactions (idempotency_key, from_user_id, amount, type, description)
      values ('account-closed-'||gen_random_uuid(), p_account_id, v_balance, 'spend', 'Account closed');
  end if;
  update public.vq_transactions set description = case when description in ('Account closed') then description end, metadata = '{}',
      idempotency_key = 'erased-'||id, from_user_id = nullif(from_user_id, p_account_id), to_user_id = nullif(to_user_id, p_account_id)
    where from_user_id = p_account_id or to_user_id = p_account_id;
  delete from public.vq_accounts where user_id = p_account_id;
  update public.vq_ledger set user_id = 'deleted', notes = null, reference_id = null where user_id = any(ids);
  update public.place_promotions set sponsor_user_id = nobody where sponsor_user_id = p_account_id;

  -- Conversations and connections.
  delete from public.direct_messages where sender_id = any(ids) or recipient_id = any(ids);
  delete from public.confirmed_vibes where user_1_id = any(ids) or user_2_id = any(ids);
  delete from public.connection_pulls where sender_id = any(ids) or recipient_id = any(ids);
  delete from public.follows where follower_id = any(ids) or following_id = any(ids);
  delete from public.guardian_reviews where user_id = any(ids) or guardian_id = any(ids);
  delete from public.handshakes where user_id = any(ids) or guardian_id = any(ids);
  delete from public.notifications where user_id = any(ids);
  delete from public.drift_private_threads where user_1_id = any(ids) or user_2_id = any(ids);
  delete from public.drift_messages where sender_user_id = any(ids);
  delete from public.drift_message_reactions where user_id = any(ids);
  delete from public.drift_bottles where sender_user_id = any(ids) or picked_up_by_user_id = any(ids);
  delete from public.drift_room_presence where user_id = any(ids);
  delete from public.drift_aliases where user_id = any(ids);
  delete from public.drift_room_moderators where user_id = any(ids);
  update public.drift_moderation_actions set moderator_user_id = 'deleted' where moderator_user_id = any(ids);
  update public.drift_moderation_actions set target_id = 'deleted' where target_id = any(ids);

  -- Posts and photos.
  delete from public.vibe_reactions where user_id = any(ids);
  delete from public.vibe_comments where user_id = any(ids);
  delete from public.vibe_posts where user_id = any(ids);
  delete from public.social_post_reactions where author_profile_id = any(ids);
  delete from public.social_posts where user_id = any(ids);
  with recursive mine as (select id from public.social_post_comments where author_profile_id = any(ids)
    union select c.id from public.social_post_comments c join mine on c.parent_comment_id = mine.id)
  delete from public.social_post_comments where id in (select id from mine);
  delete from public.vibe_check_responses r where r.responder_auth_user_id = p_account_id
    or r.check_id in (select c.id from public.vibe_checks c where c.sender_id = any(ids) or c.target_id = any(ids));
  delete from public.vibe_checks where sender_id = any(ids) or target_id = any(ids);
  delete from public.vibe_flash_window_responses r where r.participant_auth_user_id = p_account_id
    or r.window_id in (select w.id from public.vibe_flash_windows w where w.initiated_by_auth_user_id = p_account_id);
  delete from public.vibe_flash_windows where initiated_by_auth_user_id = p_account_id;
  delete from public.share_media_assets where owner_auth_user_id = p_account_id;
  delete from public.vibe_flashes where user_id = any(ids);
  delete from public.activity where user_id = any(ids);
  delete from public.community_members where user_id = any(ids);
  delete from public.user_search_signals where user_id = p_account_id;

  -- Places stay on the map without a name; where the person has been does not.
  update public.places set created_by = null where created_by = any(ids);
  delete from public.place_reviews where author_id = any(ids);
  delete from public.place_checkins where user_id = p_account_id;
  delete from public.place_validations where user_id = p_account_id;
  delete from public.place_meetups where host_user_id = p_account_id;
  update public.place_meetups set attendee_ids = array_remove(attendee_ids, p_account_id), verified_arrived_ids = array_remove(verified_arrived_ids, p_account_id)
    where p_account_id = any(attendee_ids) or p_account_id = any(verified_arrived_ids);
  delete from public.vibe_flash_events where creator_id = p_account_id;
  update public.vibe_flash_events set going_ids = array_remove(going_ids, p_account_id), interested_ids = array_remove(interested_ids, p_account_id),
      verified_arrived_ids = array_remove(verified_arrived_ids, p_account_id), claimed_reward_ids = array_remove(claimed_reward_ids, p_account_id)
    where p_account_id = any(going_ids || interested_ids || verified_arrived_ids || claimed_reward_ids);
  delete from public.flash_events where created_by = p_account_id;

  -- Trails. Copies other people made stay theirs, without this name.
  select coalesce(array_agg(id), '{}') into v_trails from public.vibe_trails where author_id = any(ids);
  delete from public.trail_media where trail_id = any(v_trails) or owner_auth_user_id = p_account_id;
  delete from public.tour_reservation_requests where tour_id = any(v_trails) or requester_profile_id = any(ids);
  update public.vibe_trails set forked_from_trail_id = null, forked_from_author_name = null where forked_from_trail_id = any(v_trails);
  delete from public.vibe_trails where id = any(v_trails);
  update public.vibe_trails set saved_by = saved_by - ids, saves_count = greatest(0, coalesce(saves_count,0) - 1) where saved_by ?| ids;

  -- Safety records keep the decision, not the person.
  update public.reports set evidence = '{}', details = '', author_key = null, status = case when status = 'open' then 'dismissed' else status end,
    subject_id = 'deleted-'||id where author_key = v_key;
  update public.reports set details = '' where reporter_id = p_account_id;
  update public.moderation_log set author_key = null, note = '', subject_id = 'deleted' where author_key = v_key;
  delete from public.user_blocks where blocked_key = v_key;

  delete from public.guardian_profiles where profile_id = any(ids);
  delete from public.vq_admin_assignments where auth_user_id = p_account_id;
  delete from public.s00_test_identity_links where auth_user_id = p_account_id;
  delete from public.profiles where id = any(ids);
end $$;

revoke all on all functions in schema safety from public, anon, authenticated;
grant execute on function safety.hidden_ids(), safety.blocked_ids() to authenticated;
revoke all on function public.rpc_my_account(), public.rpc_confirm_adult(date), public.rpc_set_block(text,text,text), public.rpc_report(text,text,text,text),
  public.rpc_moderation_queue(), public.rpc_moderate(text,text,boolean,integer,text), public.rpc_suspended_accounts(), public.rpc_lift_suspension(uuid),
  public.vq_account_files(uuid), public.vq_erase_account(uuid) from public, anon, authenticated;
grant execute on function public.rpc_my_account(), public.rpc_confirm_adult(date), public.rpc_set_block(text,text,text), public.rpc_report(text,text,text,text),
  public.rpc_moderation_queue(), public.rpc_moderate(text,text,boolean,integer,text), public.rpc_suspended_accounts(), public.rpc_lift_suspension(uuid) to authenticated;
grant execute on function public.vq_account_files(uuid), public.vq_erase_account(uuid) to service_role;
