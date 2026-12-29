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

-- Pair state for the caller and one other person. Never returns ids.
create function public.rpc_dm_pair_state(p_other text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare r public.dm_requests;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if p_other is null or p_other = any(public.vq_my_ids()) then return 'open'; end if;
  if public.vq_dm_skips_request(p_other) then return 'open'; end if;
  r := public.vq_dm_request_for(p_other);
  if r.id is null then return 'open'; end if;
  if r.status = 'accepted' then return 'open'; end if;
  if r.status = 'pending' and r.recipient_id = any(public.vq_ids_of(p_other)) is not true
     and r.requester_id = any(public.vq_my_ids()) then
    return 'request_sent';
  end if;
  if r.status = 'pending' and r.recipient_id = any(public.vq_my_ids()) then
    return 'request_received';
  end if;
  if r.status = 'pending' then return 'request_sent'; end if;
  if r.status = 'declined' and r.requester_id = any(public.vq_my_ids()) then
    return 'declined_sent';
  end if;
  return 'declined_received';
end $$;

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
  insert into public.notifications(id, title, message, type, user_id)
  values (
    'dmreq_' || r.id || '_' || case when p_accept then 'accepted' else 'declined' end,
    case when p_accept then 'Message request accepted' else 'Message request declined' end,
    case when p_accept then 'Your message request was accepted. You can keep messaging.'
         else 'Your message request was declined.' end,
    'dm_request',
    r.requester_id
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
  if new.recipient_id = any(sender_ids) then
    raise exception 'Cannot message yourself.' using errcode = '42501';
  end if;
  if public.vq_dm_skips_request(new.recipient_id) then
    return new;
  end if;

  select * into keys from public.vq_dm_pair_keys(new.sender_id, new.recipient_id);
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
  if public.vq_dm_skips_request(new.recipient_id) then
    return new;
  end if;
  select * into keys from public.vq_dm_pair_keys(new.sender_id, new.recipient_id);
  select * into r from public.dm_requests where pair_lo = keys.pair_lo and pair_hi = keys.pair_hi for update;

  if not found then
    insert into public.dm_requests(requester_id, recipient_id, pair_lo, pair_hi, status)
    values (new.sender_id, new.recipient_id, keys.pair_lo, keys.pair_hi, 'pending');
    insert into public.notifications(id, title, message, type, user_id)
    values (
      'dmreq_' || new.id,
      'Message request',
      'Someone sent you a message request.',
      'dm_request',
      new.recipient_id
    );
    return new;
  end if;

  if r.status in ('pending', 'declined') and new.sender_id = any(public.vq_ids_of(r.recipient_id)) then
    update public.dm_requests set status = 'accepted', updated_at = now() where id = r.id;
    insert into public.notifications(id, title, message, type, user_id)
    values (
      'dmreq_' || r.id || '_accepted',
      'Message request accepted',
      'Your message request was accepted. You can keep messaging.',
      'dm_request',
      r.requester_id
    );
  end if;
  return new;
end $$;

create trigger dm_request_guard before insert on public.direct_messages
  for each row execute function public.vq_dm_request_guard();
create trigger dm_request_after after insert on public.direct_messages
  for each row execute function public.vq_dm_request_after();

revoke all on function public.vq_dm_pair_keys(text, text) from public, anon, authenticated;
revoke all on function public.vq_has_confirmed_vibe(text) from public, anon, authenticated;
revoke all on function public.vq_dm_skips_request(text) from public, anon, authenticated;
revoke all on function public.vq_dm_request_for(text) from public, anon, authenticated;
revoke all on function public.vq_dm_request_guard() from public, anon, authenticated;
revoke all on function public.vq_dm_request_after() from public, anon, authenticated;
revoke all on function public.rpc_dm_pair_state(text) from public, anon;
revoke all on function public.rpc_respond_dm_request(text, boolean) from public, anon;
grant execute on function public.rpc_dm_pair_state(text) to authenticated;
grant execute on function public.rpc_respond_dm_request(text, boolean) to authenticated;
grant execute on function public.vq_is_mutual_echo(text) to authenticated;

commit;
