-- H4: one authorized, atomic announcement writer; saved-room refresh; alias validation.
-- Apply only with Product Owner approval. No room, alias or message content is rewritten.
begin;

create function public.rpc_drift_set_announcement(p_room_id text, p_scope text, p_announcement text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_moderator text;
  v_count integer;
  v_saved text;
begin
  if auth.uid() is null then raise exception 'Sign in first.' using errcode='42501'; end if;
  if p_scope is null or p_scope not in ('room','all') then
    raise exception 'Invalid announcement scope.' using errcode='22023';
  end if;
  if p_room_id is null or not exists(select 1 from public.drift_rooms where id=p_room_id) then
    raise exception 'Drift room not found.' using errcode='22023';
  end if;
  if (p_scope='all' and not public.vq_is_platform_admin())
     or (p_scope='room' and not public.vq_can_moderate(p_room_id)) then
    raise exception 'You cannot change this announcement.' using errcode='42501';
  end if;
  if p_announcement is not null and btrim(p_announcement)='' then
    raise exception 'Announcement text cannot be empty.' using errcode='22023';
  end if;

  v_moderator := coalesce(public.vq_my_profile_id(),auth.uid()::text);
  -- Lock in consistent order for simultaneous room/all-room changes.
  perform 1 from public.drift_rooms r
    where p_scope='all' or r.id=p_room_id order by r.id for update;
  if not exists(select 1 from public.drift_rooms where id=p_room_id) then
    raise exception 'Drift room not found.' using errcode='22023';
  end if;
  -- A single statement saves and audits every affected real room. 'all' is not
  -- a room id; the existing audit foreign key requires one row per real room.
  with saved as (
    update public.drift_rooms r set pinned_announcement=p_announcement
      where p_scope='all' or r.id=p_room_id
      returning r.id,r.pinned_announcement
  )
  insert into public.drift_moderation_actions(room_id,action_type,target_id,reason,moderator_user_id)
  select id,case when pinned_announcement is null then 'unpin' else 'pin' end,
    coalesce(pinned_announcement,'cleared'),
    case when p_scope='all' then 'Global announcement' else 'Room announcement' end,
    v_moderator from saved;
  get diagnostics v_count = row_count;
  if v_count=0 then raise exception 'No room announcement was saved.' using errcode='22023'; end if;

  select pinned_announcement into v_saved from public.drift_rooms where id=p_room_id;
  return jsonb_build_object('updated_count',v_count,'announcement',v_saved);
end $$;
revoke all on function public.rpc_drift_set_announcement(text,text,text) from public, anon;
grant execute on function public.rpc_drift_set_announcement(text,text,text) to authenticated;

-- Close the legacy direct writer and client-forged pin audit path only.
revoke update(pinned_announcement) on public.drift_rooms from authenticated;
alter policy moderation_add on public.drift_moderation_actions
  with check (moderator_user_id = any((select public.vq_my_ids())::text[])
    and action_type not in ('pin','unpin')
    and (action_type='report' or public.vq_can_moderate(room_id)));

-- Subscribe to authoritative row updates as invalidations, not client broadcasts.
alter publication supabase_realtime add table public.drift_rooms;

-- The existing input accepts 24 characters plus the optional normalized @.
-- Keep historic aliases unchanged; validate inserts and actual handle edits.
create function safety.validate_drift_alias_handle() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op='UPDATE' and new.handle is not distinct from old.handle then return new; end if;
  if new.handle is null or new.handle collate "C" !~ '^@[A-Za-z0-9_]{1,24}$' then
    raise exception 'Use @ followed by 1–24 letters, numbers or underscores.' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function safety.validate_drift_alias_handle() from public, anon, authenticated;
create trigger validate_drift_alias_handle before insert or update of handle on public.drift_aliases
  for each row execute function safety.validate_drift_alias_handle();

commit;
