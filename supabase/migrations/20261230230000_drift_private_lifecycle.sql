-- R01 B07/B08: single active unordered canonical pair; authoritative private lifecycle.
-- Draft only. Apply only in an approved coordinated release.
begin;
create function safety.drift_principal(p_id text) returns text
language sql stable security definer set search_path='' as $$
  select case when count(distinct u.id)=1 then min(u.id::text) end
  from auth.users u
  where u.id::text = safety.key(p_id)
     or u.id::text = p_id or 'usr_'||u.id::text = p_id
$$;
create function safety.drift_pair_lock(p_a text,p_b text) returns void
language plpgsql security definer set search_path='' as $$
declare a text := safety.key(p_a); b text := safety.key(p_b);
begin
  if a is null or b is null then raise exception 'Invalid pair' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('drift:'||least(a,b)||':'||greatest(a,b),0));
end $$;
alter table public.drift_private_threads add column pair_low text, add column pair_high text;
-- Old expired threads keep their ids, timestamps, messages and reveal facts.
update public.drift_private_threads set status='closed' where status='active' and expires_at <= clock_timestamp();
update public.drift_private_threads set
  pair_low=least(safety.drift_principal(user_1_id),safety.drift_principal(user_2_id)),
  pair_high=greatest(safety.drift_principal(user_1_id),safety.drift_principal(user_2_id))
where status='active' and safety.drift_principal(user_1_id) is not null and safety.drift_principal(user_2_id) is not null;
-- Refuse unresolved active identities or collisions, rather than discarding history.
alter table public.drift_private_threads add constraint drift_active_pair_valid check
  (status <> 'active' or (pair_low is not null and pair_high is not null and pair_low < pair_high and expires_at is not null));
create unique index drift_active_pair_unique on public.drift_private_threads(pair_low,pair_high) where status='active';
alter table public.drift_private_threads drop constraint uq_drift_private_thread_users;
create function safety.drift_open_pair(p_room text,p_actor text,p_actor_alias text,p_peer text,p_peer_alias text) returns uuid
language plpgsql security definer set search_path='' as $$
declare a text:=safety.drift_principal(p_actor); b text:=safety.drift_principal(p_peer); t uuid; at_time timestamptz;
begin
  if auth.uid() is null or a is distinct from auth.uid()::text or b is null or a=b then
    raise exception 'Invalid private Drift participants' using errcode='42501';
  end if;
  perform safety.drift_pair_lock(a,b);
  at_time:=clock_timestamp();
  if safety.blocked_pair(a,b) then raise exception 'This private Drift is unavailable' using errcode='42501'; end if;
  if exists(select 1 from public.account_safety where auth_user_id=auth.uid() and suspended_until>at_time) then
    raise exception 'Your account is suspended' using errcode='42501';
  end if;
  update public.drift_private_threads set status='closed'
    where pair_low=least(a,b) and pair_high=greatest(a,b) and status='active' and expires_at<=at_time;
  select id into t from public.drift_private_threads where pair_low=least(a,b) and pair_high=greatest(a,b) and status='active';
  if t is null then
    insert into public.drift_private_threads(room_id,user_1_id,alias_1_handle,user_2_id,alias_2_handle,pair_low,pair_high,created_at,expires_at)
    values(p_room,p_actor,p_actor_alias,p_peer,p_peer_alias,least(a,b),greatest(a,b),at_time,at_time+interval '3 hours') returning id into t;
  end if;
  return t;
end $$;
create function public.rpc_open_drift_thread(p_room_id text,p_peer_id text,p_my_handle text,p_peer_handle text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t uuid;
begin
  t:=safety.drift_open_pair(p_room_id,coalesce(public.vq_my_profile_id(),auth.uid()::text),p_my_handle,p_peer_id,p_peer_handle);
  return (select to_jsonb(x)-'pair_low'-'pair_high' from public.drift_private_threads x where x.id=t);
end $$;
-- Every private-message insertion, including bottle pickup, shares pair serialization.
create function safety.drift_private_message_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare t public.drift_private_threads; at_time timestamptz;
begin
  select * into t from public.drift_private_threads where id=new.thread_id;
  if not found then raise exception 'Private Drift unavailable' using errcode='42501'; end if;
  perform safety.drift_pair_lock(t.user_1_id,t.user_2_id);
  select * into t from public.drift_private_threads where id=new.thread_id for update;
  at_time:=clock_timestamp();
  if not found or t.status<>'active' or t.expires_at is null or t.expires_at<=at_time
     or safety.blocked_pair(t.user_1_id,t.user_2_id)
     or not (safety.drift_principal(new.sender_user_id) in (t.pair_low,t.pair_high)) then
    raise exception 'Private Drift unavailable' using errcode='42501';
  end if;
  new.created_at:=at_time; new.expires_at:=at_time+interval '3 hours';
  return new;
end $$;
create trigger drift_private_lifecycle before insert on public.drift_private_messages
for each row execute function safety.drift_private_message_guard();
create function public.rpc_close_drift_thread(p_thread_id uuid) returns void
language plpgsql security definer set search_path='' as $$
declare t public.drift_private_threads;
begin
  select * into t from public.drift_private_threads where id=p_thread_id;
  if not found or not public.vq_in_drift_thread(p_thread_id) then raise exception 'Private Drift unavailable' using errcode='42501'; end if;
  perform safety.drift_pair_lock(t.user_1_id,t.user_2_id);
  update public.drift_private_threads set status='closed' where id=p_thread_id and status='active';
end $$;
revoke insert, update on public.drift_private_threads from authenticated,anon;
revoke update(status) on public.drift_private_threads from authenticated,anon;
create or replace function public.rpc_set_block(p_person text, p_kind text, p_label text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_key text := safety.key(p_person); v_me text[]; v_them text[];
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  if v_key is null or v_key = '' or v_key = auth.uid()::text then raise exception 'You cannot block yourself.' using errcode = '22023'; end if;
  perform safety.drift_pair_lock(auth.uid()::text, v_key);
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


create or replace function public.rpc_pickup_drift_bottle(p_bottle_id uuid, p_handle text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); b public.drift_bottles; v_me text; v_thread uuid;
begin
  if v_uid is null then raise exception 'Sign in to pick up a bottle' using errcode = '42501'; end if;
  select * into b from public.drift_bottles where id = p_bottle_id for update;
  if not found or b.picked_up or b.expires_at <= clock_timestamp() then
    return jsonb_build_object('success',false,'error','This bottle is gone.');
  end if;
  if b.sender_user_id = any((select public.vq_my_ids())::text[]) then
    return jsonb_build_object('success',false,'error','You cannot pick up your own bottle.');
  end if;
  v_me := coalesce(public.vq_my_profile_id(), v_uid::text);

  v_thread := safety.drift_open_pair(b.room_id,v_me,left(coalesce(nullif(trim(p_handle),''),'@voyager'),40),b.sender_user_id,b.sender_alias_handle);
  insert into public.drift_private_messages (thread_id, sender_user_id, sender_alias_handle, content)
    values (v_thread, b.sender_user_id, b.sender_alias_handle, '🌊 [Bottle Picked Up]: "'||b.content||'"');
  delete from public.drift_bottles where id = b.id;
  return jsonb_build_object('success',true,'thread_id',v_thread);
end $$;

create or replace function public.rpc_request_drift_reveal(p_thread_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.drift_private_threads; v_me text; v_other text; v_mutual boolean;
begin
  if auth.uid() is null then raise exception 'Sign in to reveal' using errcode = '42501'; end if;
  select * into t from public.drift_private_threads where id = p_thread_id;
  if not found or not public.vq_in_drift_thread(p_thread_id) then return jsonb_build_object('success',false,'error','This private Drift is not available.'); end if;
  perform safety.drift_pair_lock(t.user_1_id,t.user_2_id);
  select * into t from public.drift_private_threads where id = p_thread_id for update;
  if not found or not (t.user_1_id = any((select public.vq_my_ids())::text[]) or t.user_2_id = any((select public.vq_my_ids())::text[]))
     or t.status <> 'active' or t.expires_at <= clock_timestamp() or safety.blocked_pair(t.user_1_id,t.user_2_id) then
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


revoke all on function safety.drift_principal(text), safety.drift_pair_lock(text,text), safety.drift_open_pair(text,text,text,text,text), safety.drift_private_message_guard() from public,anon,authenticated;
revoke all on function public.rpc_open_drift_thread(text,text,text,text),public.rpc_close_drift_thread(uuid) from public,anon;
grant execute on function public.rpc_open_drift_thread(text,text,text,text),public.rpc_close_drift_thread(uuid) to authenticated;
commit;
