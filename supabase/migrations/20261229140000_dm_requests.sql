-- Message requests: anyone signed in may start a DM. Mutual ECHO or a confirmed Vibe skips
-- the request. Otherwise the first message creates a pending request and the sender may send
-- only that one message until the recipient accepts. A recipient reply counts as accept.
-- Apply only with Product Owner approval. Rollback: supabase/rollback/dm_requests.sql
begin;

create table public.dm_requests (
  id text primary key default (gen_random_uuid())::text,
  requester_id text not null,
  recipient_id text not null,
  pair_lo text not null,
  pair_hi text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> recipient_id),
  unique (pair_lo, pair_hi)
);

alter table public.dm_requests enable row level security;
revoke all on public.dm_requests from anon, authenticated;
grant select on public.dm_requests to authenticated;

create policy dm_requests_participant_read on public.dm_requests
  for select to authenticated
  using (
    requester_id = any((select public.vq_my_ids())::text[])
    or recipient_id = any((select public.vq_my_ids())::text[])
    or pair_lo = any((select public.vq_my_ids())::text[])
    or pair_hi = any((select public.vq_my_ids())::text[])
  );

create function public.vq_dm_pair_keys(p_a text, p_b text, out pair_lo text, out pair_hi text)
language sql stable security definer set search_path = '' as $$
  select least(safety.key(p_a), safety.key(p_b)), greatest(safety.key(p_a), safety.key(p_b))
$$;

create function public.vq_has_confirmed_vibe(p_other text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.confirmed_vibes v
    where (v.user_1_id = any(public.vq_my_ids()) and v.user_2_id = any(public.vq_ids_of(p_other)))
       or (v.user_2_id = any(public.vq_my_ids()) and v.user_1_id = any(public.vq_ids_of(p_other)))
  )
$$;

create function public.vq_dm_skips_request(p_other text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.vq_is_mutual_echo(p_other) or public.vq_has_confirmed_vibe(p_other)
$$;

create function public.vq_dm_request_for(p_other text) returns public.dm_requests
language sql stable security definer set search_path = '' as $$
  select r.* from public.dm_requests r
  join lateral public.vq_dm_pair_keys(
    coalesce((public.vq_my_ids())[1], ''),
    p_other
  ) k on r.pair_lo = k.pair_lo and r.pair_hi = k.pair_hi
  limit 1
$$;

-- Pair state for the caller and one other person. request_id is the request row, never a linked account id.
create function public.rpc_dm_pair_state(p_other text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.dm_requests;
  v_state text;
  v_direction text;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_other is null or p_other = any(public.vq_my_ids()) or safety.key(p_other) = safety.key(coalesce((public.vq_my_ids())[1], '')) then
    return jsonb_build_object('state', 'open', 'request_id', null, 'direction', null);
  end if;
  r := public.vq_dm_request_for(p_other);
  if r.id is not null and r.status = 'accepted' then
    return jsonb_build_object('state', 'open', 'request_id', r.id, 'direction', null);
  end if;
  if public.vq_dm_skips_request(p_other) then
    return jsonb_build_object('state', 'open', 'request_id', null, 'direction', null);
  end if;
  if r.id is null then
    -- A legacy one-way thread with no request row still counts as the original sender's one message.
    if exists (
      select 1 from public.direct_messages m
      where m.sender_id = any(public.vq_my_ids()) and m.recipient_id = any(public.vq_ids_of(p_other))
    ) and not exists (
      select 1 from public.direct_messages m
      where m.sender_id = any(public.vq_ids_of(p_other)) and m.recipient_id = any(public.vq_my_ids())
    ) then
      return jsonb_build_object('state', 'request_sent', 'request_id', null, 'direction', 'outgoing');
    end if;
    if exists (
      select 1 from public.direct_messages m
      where m.sender_id = any(public.vq_ids_of(p_other)) and m.recipient_id = any(public.vq_my_ids())
    ) and not exists (
      select 1 from public.direct_messages m
      where m.sender_id = any(public.vq_my_ids()) and m.recipient_id = any(public.vq_ids_of(p_other))
    ) then
      return jsonb_build_object('state', 'request_received', 'request_id', null, 'direction', 'incoming');
    end if;
    return jsonb_build_object('state', 'open', 'request_id', null, 'direction', null);
  end if;
  if r.status = 'pending' and r.recipient_id = any(public.vq_my_ids()) then
    v_state := 'request_received'; v_direction := 'incoming';
  elsif r.status = 'pending' then
    v_state := 'request_sent'; v_direction := 'outgoing';
  elsif r.status = 'declined' and r.requester_id = any(public.vq_my_ids()) then
    v_state := 'declined_sent'; v_direction := 'outgoing';
  else
    v_state := 'declined_received'; v_direction := 'incoming';
  end if;
  return jsonb_build_object('state', v_state, 'request_id', r.id, 'direction', v_direction);
end $$;

create function public.rpc_incoming_dm_requests()
returns table(id text, requester_id text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.requester_id, r.created_at
  from public.dm_requests r
  where auth.uid() is not null
    and r.status = 'pending'
    and r.recipient_id = any(public.vq_my_ids())
  order by r.created_at desc
  limit 50
$$;

create function public.rpc_count_incoming_dm_requests() returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.dm_requests r
  where auth.uid() is not null
    and r.status = 'pending'
    and r.recipient_id = any(public.vq_my_ids())
$$;

create function public.rpc_respond_dm_request(p_request_id text, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.dm_requests;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  select * into r from public.dm_requests where id = p_request_id for update;
  if not found then raise exception 'This message request was not found.' using errcode = 'P0002'; end if;
  if not (r.recipient_id = any(public.vq_my_ids()) or r.pair_lo = any(public.vq_my_ids()) or r.pair_hi = any(public.vq_my_ids()))
     or r.requester_id = any(public.vq_my_ids()) then
    raise exception 'Only the recipient can answer this message request.' using errcode = '42501';
  end if;
  -- Recipient must be the caller. pair_lo/hi include both people, so also require recipient ids.
  if not (r.recipient_id = any(public.vq_my_ids())) then
    raise exception 'Only the recipient can answer this message request.' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    if (p_accept and r.status = 'accepted') or (not p_accept and r.status = 'declined') then return; end if;
    raise exception 'This message request was already answered.' using errcode = 'P0001';
  end if;
  update public.dm_requests
    set status = case when p_accept then 'accepted' else 'declined' end, updated_at = now()
    where id = r.id;
  insert into public.notifications(id, title, message, type, user_id, action_label, action_url)
  values (
    'dmreq_' || r.id || '_' || case when p_accept then 'accepted' else 'declined' end,
    case when p_accept then 'Message request accepted' else 'Message request declined' end,
    case when p_accept then 'Your message request was accepted. You can keep messaging.'
         else 'Your message request was declined.' end,
    'dm_request',
    r.requester_id,
    'Open messages',
    'requests'
  );
end $$;

create function public.vq_dm_request_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.dm_requests;
  keys record;
  sender_ids text[] := public.vq_my_ids();
  recipient_ids text[] := public.vq_ids_of(new.recipient_id);
begin
  if auth.uid() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  -- Notes to self are always allowed and never create a request.
  if safety.key(new.sender_id) = safety.key(new.recipient_id) then
    return new;
  end if;

  select * into keys from public.vq_dm_pair_keys(new.sender_id, new.recipient_id);
  perform pg_advisory_xact_lock(hashtextextended(keys.pair_lo || '|' || keys.pair_hi, 0));

  if public.vq_dm_skips_request(new.recipient_id) then
    return new;
  end if;

  select * into r from public.dm_requests
    where pair_lo = keys.pair_lo and pair_hi = keys.pair_hi
    for update;

  if not found then
    -- A conversation that already has messages from both people stays open.
    if exists (
      select 1 from public.direct_messages m
      where m.sender_id = any(sender_ids) and m.recipient_id = any(recipient_ids)
    ) and exists (
      select 1 from public.direct_messages m
      where m.sender_id = any(recipient_ids) and m.recipient_id = any(sender_ids)
    ) then
      return new;
    end if;
    -- The other person already wrote: this message is the reply that accepts.
    if exists (
      select 1 from public.direct_messages m
      where m.sender_id = any(recipient_ids) and m.recipient_id = any(sender_ids)
    ) then
      return new;
    end if;
    -- Sender already used their one request message.
    if exists (
      select 1 from public.direct_messages m
      where m.sender_id = any(sender_ids) and m.recipient_id = any(recipient_ids)
    ) then
      raise exception 'Message request sent. You can send more once they accept.' using errcode = '42501', hint = 'dm_request_pending';
    end if;
    return new;
  end if;

  if r.status = 'accepted' then
    return new;
  end if;

  -- Recipient reply accepts a pending request, and can reopen a declined one.
  if r.recipient_id = any(sender_ids) or (r.recipient_id = any(recipient_ids) and new.sender_id = any(recipient_ids)) then
    if new.sender_id = any(public.vq_ids_of(r.recipient_id)) then
      return new;
    end if;
  end if;
  if new.sender_id = any(public.vq_ids_of(r.recipient_id)) then
    return new;
  end if;

  if r.status = 'pending' then
    raise exception 'Message request sent. You can send more once they accept.' using errcode = '42501', hint = 'dm_request_pending';
  end if;
  raise exception 'Your message request was declined.' using errcode = '42501', hint = 'dm_request_declined';
end $$;

create function public.vq_dm_request_after() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.dm_requests;
  keys record;
begin
  if safety.key(new.sender_id) = safety.key(new.recipient_id) then
    return new;
  end if;

  select * into keys from public.vq_dm_pair_keys(new.sender_id, new.recipient_id);
  perform pg_advisory_xact_lock(hashtextextended(keys.pair_lo || '|' || keys.pair_hi, 0));

  -- A message sent while the pair skips requests records the conversation as accepted,
  -- so a later un-ECHO does not lock it. Never downgrade an existing row.
  if public.vq_dm_skips_request(new.recipient_id) then
    insert into public.dm_requests(requester_id, recipient_id, pair_lo, pair_hi, status)
    values (new.sender_id, new.recipient_id, keys.pair_lo, keys.pair_hi, 'accepted')
    on conflict (pair_lo, pair_hi) do update
      set status = 'accepted', updated_at = now()
      where public.dm_requests.status is distinct from 'accepted';
    return new;
  end if;
  select * into r from public.dm_requests where pair_lo = keys.pair_lo and pair_hi = keys.pair_hi for update;

  if not found then
    -- Two-way history stays open and is recorded as accepted.
    if exists (
      select 1 from public.direct_messages m
      where m.sender_id = any(public.vq_ids_of(new.recipient_id))
        and m.recipient_id = any(public.vq_ids_of(new.sender_id))
    ) then
      insert into public.dm_requests(requester_id, recipient_id, pair_lo, pair_hi, status)
      values (new.recipient_id, new.sender_id, keys.pair_lo, keys.pair_hi, 'accepted');
      return new;
    end if;
    insert into public.dm_requests(requester_id, recipient_id, pair_lo, pair_hi, status)
    values (new.sender_id, new.recipient_id, keys.pair_lo, keys.pair_hi, 'pending');
    insert into public.notifications(id, title, message, type, user_id, action_label, action_url)
    values (
      'dmreq_' || new.id,
      'Message request',
      'Someone sent you a message request.',
      'dm_request',
      new.recipient_id,
      'View request',
      'requests'
    );
    return new;
  end if;

  if r.status in ('pending', 'declined') and new.sender_id = any(public.vq_ids_of(r.recipient_id)) then
    update public.dm_requests set status = 'accepted', updated_at = now() where id = r.id;
    insert into public.notifications(id, title, message, type, user_id, action_label, action_url)
    values (
      'dmreq_' || r.id || '_accepted',
      'Message request accepted',
      'Your message request was accepted. You can keep messaging.',
      'dm_request',
      r.requester_id,
      'Open messages',
      'requests'
    );
  end if;
  return new;
end $$;

-- Name sorts after safety_guard so a block, suspension or 18+ refusal is reported first.
create trigger safety_guard_dm_request before insert on public.direct_messages
  for each row execute function public.vq_dm_request_guard();
create trigger safety_guard_dm_request_after after insert on public.direct_messages
  for each row execute function public.vq_dm_request_after();

-- Existing threads: skip self-messages. Two-way history, and any thread whose pair currently
-- skips requests, becomes accepted. Other one-way history becomes the original pending request.
insert into public.dm_requests(requester_id, recipient_id, pair_lo, pair_hi, status)
select distinct on (least(safety.key(m.sender_id), safety.key(m.recipient_id)), greatest(safety.key(m.sender_id), safety.key(m.recipient_id)))
  m.sender_id,
  m.recipient_id,
  least(safety.key(m.sender_id), safety.key(m.recipient_id)),
  greatest(safety.key(m.sender_id), safety.key(m.recipient_id)),
  case when exists (
    select 1 from public.direct_messages back
    where safety.key(back.sender_id) = safety.key(m.recipient_id)
      and safety.key(back.recipient_id) = safety.key(m.sender_id)
  ) or exists (
    select 1 from public.follows a
    join public.follows b on safety.key(a.follower_id) = safety.key(b.following_id)
      and safety.key(a.following_id) = safety.key(b.follower_id)
    where safety.key(a.follower_id) = safety.key(m.sender_id)
      and safety.key(a.following_id) = safety.key(m.recipient_id)
  ) or exists (
    select 1 from public.confirmed_vibes v
    where (safety.key(v.user_1_id) = safety.key(m.sender_id) and safety.key(v.user_2_id) = safety.key(m.recipient_id))
       or (safety.key(v.user_2_id) = safety.key(m.sender_id) and safety.key(v.user_1_id) = safety.key(m.recipient_id))
  ) then 'accepted' else 'pending' end
from public.direct_messages m
where safety.key(m.sender_id) <> safety.key(m.recipient_id)
order by least(safety.key(m.sender_id), safety.key(m.recipient_id)), greatest(safety.key(m.sender_id), safety.key(m.recipient_id)), m.created_at, m.id
on conflict (pair_lo, pair_hi) do nothing;

revoke all on function public.vq_dm_pair_keys(text, text) from public, anon, authenticated;
revoke all on function public.vq_has_confirmed_vibe(text) from public, anon, authenticated;
revoke all on function public.vq_dm_skips_request(text) from public, anon, authenticated;
revoke all on function public.vq_dm_request_for(text) from public, anon, authenticated;
revoke all on function public.vq_dm_request_guard() from public, anon, authenticated;
revoke all on function public.vq_dm_request_after() from public, anon, authenticated;
revoke all on function public.rpc_dm_pair_state(text) from public, anon;
revoke all on function public.rpc_incoming_dm_requests() from public, anon;
revoke all on function public.rpc_count_incoming_dm_requests() from public, anon;
revoke all on function public.rpc_respond_dm_request(text, boolean) from public, anon;
grant execute on function public.rpc_dm_pair_state(text) to authenticated;
grant execute on function public.rpc_incoming_dm_requests() to authenticated;
grant execute on function public.rpc_count_incoming_dm_requests() to authenticated;
grant execute on function public.rpc_respond_dm_request(text, boolean) to authenticated;
grant execute on function public.vq_is_mutual_echo(text) to authenticated;

commit;
