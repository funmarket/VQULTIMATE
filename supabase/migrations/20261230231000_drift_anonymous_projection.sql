-- R01 B01: actor-relative opaque references and server-owned read projections.
-- Deliberate fail-closed client cutover; legacy raw reads are no longer authorized.
begin;
create table safety.drift_person_refs (
  viewer uuid not null references auth.users(id) on delete cascade,
  target uuid not null references auth.users(id) on delete cascade,
  token uuid not null default gen_random_uuid() unique,
  primary key(viewer,target)
);
revoke all on safety.drift_person_refs from public,anon,authenticated;
create function safety.drift_ref(p_person text) returns text
language plpgsql security definer set search_path='' as $$
declare target_id text:=safety.drift_principal(p_person); ref uuid;
begin
  if auth.uid() is null or target_id is null then return null; end if;
  if target_id=auth.uid()::text then return coalesce(public.vq_my_profile_id(),auth.uid()::text); end if;
  select token into ref from safety.drift_person_refs where viewer=auth.uid() and target=target_id::uuid;
  if ref is null then
    insert into safety.drift_person_refs(viewer,target) values(auth.uid(),target_id::uuid)
      on conflict(viewer,target) do update set target=excluded.target returning token into ref;
  end if;
  return 'drift:'||ref::text;
end $$;
create function safety.drift_resolve_ref(p_ref text) returns text
language sql stable security definer set search_path='' as $$
  select target::text from safety.drift_person_refs where viewer=auth.uid() and 'drift:'||token::text=p_ref
$$;
create function safety.drift_mask(p_row jsonb,p_fields text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare f text;
begin
  foreach f in array p_fields loop
    if p_row ? f then p_row:=jsonb_set(p_row,array[f],coalesce(to_jsonb(safety.drift_ref(p_row->>f)),'null'::jsonb)); end if;
  end loop;
  return p_row-'pair_low'-'pair_high';
end $$;
create function public.rpc_drift_read(p_kind text,p_room text default null,p_thread uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; mine text[]:=public.vq_my_ids();
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  case p_kind
    when 'messages' then
      select jsonb_agg(safety.drift_mask(to_jsonb(m),array['sender_user_id']) ||
        jsonb_build_object('reactions',coalesce((select jsonb_object_agg(emoji,n) from
          (select r.emoji,count(*) n from public.drift_message_reactions r where r.message_id=m.id group by r.emoji) counts),'{}'::jsonb),
          'my_reactions',coalesce((select jsonb_agg(distinct r.emoji) from public.drift_message_reactions r where r.message_id=m.id and r.user_id=any(mine)),'[]'::jsonb))
        order by m.created_at,m.id) into result
      from (select * from public.drift_messages where room_id=p_room and expires_at>clock_timestamp()
        and sender_user_id<>all(safety.hidden_ids()) order by created_at desc,id desc limit 100) m;
    when 'presence' then
      select jsonb_agg(safety.drift_mask(to_jsonb(p),array['user_id']) order by p.last_heartbeat desc) into result
      from (select * from public.drift_room_presence where room_id=p_room and last_heartbeat>clock_timestamp()-interval '90 seconds'
        and user_id<>all(safety.blocked_ids()) order by last_heartbeat desc limit 100) p;
    when 'bottles' then
      select jsonb_agg(safety.drift_mask(to_jsonb(b),array['sender_user_id','picked_up_by_user_id']) order by b.created_at desc) into result
      from (select * from public.drift_bottles where picked_up is not true and expires_at>clock_timestamp()
        and sender_user_id<>all(safety.hidden_ids()) order by created_at desc limit 50) b;
    when 'threads' then
      select jsonb_agg(safety.drift_mask(to_jsonb(t),array['user_1_id','user_2_id']) order by t.created_at desc) into result
      from (select * from public.drift_private_threads where (user_1_id=any(mine) or user_2_id=any(mine))
        and (case when p_thread is null then status='active' and expires_at>clock_timestamp() else id=p_thread end)
        order by created_at desc limit 50) t;
    when 'private_messages' then
      if not public.vq_in_drift_thread(p_thread) then return '[]'::jsonb; end if;
      select jsonb_agg(safety.drift_mask(to_jsonb(m),array['sender_user_id']) order by m.created_at,m.id) into result
      from (select * from public.drift_private_messages where thread_id=p_thread and expires_at>clock_timestamp()
        and sender_user_id<>all(safety.hidden_ids()) order by created_at desc,id desc limit 200) m;
    when 'reveals' then
      if not public.vq_in_drift_thread(p_thread) then return '[]'::jsonb; end if;
      select jsonb_agg(safety.drift_mask(to_jsonb(r),array['requester_user_id','target_user_id'])) into result
      from public.drift_reveal_requests r where thread_id=p_thread;
    else raise exception 'Invalid Drift read' using errcode='22023';
  end case;
  return coalesce(result,'[]'::jsonb);
end $$;
-- Single command surface, no ability to request arbitrary columns or identity.
create function public.rpc_drift_write(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me text:=coalesce(public.vq_my_profile_id(),auth.uid()::text); mine text[]:=public.vq_my_ids();
  a public.drift_aliases; m public.drift_messages; pm public.drift_private_messages; b public.drift_bottles;
  room text:=p_data->>'room_id'; reply public.drift_messages; at_time timestamptz:=clock_timestamp(); t uuid; mid uuid; reaction uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if p_action in ('message','presence','bottle') then
    select * into a from public.drift_aliases where room_id=room and user_id=any(mine) and expires_at>at_time order by created_at desc limit 1;
    if not found then raise exception 'Drift alias required' using errcode='42501'; end if;
  end if;
  case p_action
    when 'message' then
      if p_data->>'reply_to_id' is not null then
        select * into reply from public.drift_messages where id=(p_data->>'reply_to_id')::uuid and room_id=room and expires_at>at_time and sender_user_id<>all(safety.hidden_ids());
        if not found then raise exception 'Reply unavailable' using errcode='42501'; end if;
      end if;
      insert into public.drift_messages(room_id,alias_id,alias_handle,avatar_color,sender_user_id,content,media_url,media_type,voice_duration,reply_to_id,reply_to_handle,reply_to_snippet,created_at,expires_at)
      values(room,a.id,a.handle,a.avatar_color,me,p_data->>'content',p_data->>'media_url',p_data->>'media_type',(p_data->>'voice_duration')::integer,
        reply.id,reply.alias_handle,left(reply.content,48),at_time,at_time+interval '3 hours') returning * into m;
      return safety.drift_mask(to_jsonb(m),array['sender_user_id'])||jsonb_build_object('reactions','{}'::jsonb);
    when 'presence' then
      insert into public.drift_room_presence(room_id,user_id,alias_id,alias_handle,avatar_color,last_heartbeat)
      values(room,me,a.id,a.handle,a.avatar_color,at_time)
      on conflict(room_id,user_id) do update set alias_id=excluded.alias_id,alias_handle=excluded.alias_handle,avatar_color=excluded.avatar_color,last_heartbeat=excluded.last_heartbeat;
      return 'true'::jsonb;
    when 'leave' then
      delete from public.drift_room_presence where room_id=room and user_id=any(mine);
      return 'true'::jsonb;
    when 'bottle' then
      if length(btrim(coalesce(p_data->>'content',''))) not between 1 and 240 then raise exception 'Invalid bottle' using errcode='22023'; end if;
      insert into public.drift_bottles(room_id,sender_alias_id,sender_alias_handle,sender_user_id,content,created_at,expires_at)
      values(room,a.id,a.handle,me,btrim(p_data->>'content'),at_time,at_time+interval '12 hours') returning * into b;
      return safety.drift_mask(to_jsonb(b),array['sender_user_id','picked_up_by_user_id']);
    when 'private_message' then
      t:=(p_data->>'thread_id')::uuid;
      if not public.vq_in_drift_thread(t) then raise exception 'Private Drift unavailable' using errcode='42501'; end if;
      insert into public.drift_private_messages(thread_id,sender_user_id,sender_alias_handle,content,media_url,media_type,voice_duration)
      select t,case when x.user_1_id=any(mine) then x.user_1_id else x.user_2_id end,
        case when x.user_1_id=any(mine) then x.alias_1_handle else x.alias_2_handle end,
        p_data->>'content',p_data->>'media_url',p_data->>'media_type',(p_data->>'voice_duration')::integer
      from public.drift_private_threads x where x.id=t returning * into pm;
      return safety.drift_mask(to_jsonb(pm),array['sender_user_id']);
    when 'delete_message' then
      delete from public.drift_messages where id=(p_data->>'id')::uuid and (sender_user_id=any(mine) or public.vq_can_moderate(room_id)) returning id into mid;
      return to_jsonb(mid is not null);
    when 'reaction' then
      mid:=(p_data->>'message_id')::uuid;
      select * into m from public.drift_messages where id=mid and expires_at>at_time and sender_user_id<>all(safety.hidden_ids()) for update;
      if not found then raise exception 'Message unavailable' using errcode='42501'; end if;
      select id into reaction from public.drift_message_reactions where message_id=mid and user_id=any(mine) and emoji=p_data->>'emoji' limit 1;
      if reaction is not null then delete from public.drift_message_reactions where id=reaction; return 'false'::jsonb; end if;
      insert into public.drift_message_reactions(message_id,user_id,alias_handle,emoji) values(mid,me,coalesce(p_data->>'alias_handle','@drift'),p_data->>'emoji');
      return 'true'::jsonb;
    else raise exception 'Invalid Drift command' using errcode='22023';
  end case;
end $$;
create or replace function public.rpc_open_drift_thread(p_room_id text,p_peer_id text,p_my_handle text,p_peer_handle text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t uuid; peer text:=safety.drift_resolve_ref(p_peer_id); peer_profile text; own_alias text; peer_alias text;
begin
  if peer is null then raise exception 'Private Drift unavailable' using errcode='42501'; end if;
  select id into peer_profile from public.profiles where id=any(safety.id_forms(array[peer])) order by id limit 1;
  select handle into own_alias from public.drift_aliases where room_id=p_room_id and user_id=any(public.vq_my_ids()) and expires_at>clock_timestamp() limit 1;
  select handle into peer_alias from public.drift_aliases where room_id=p_room_id and user_id=any(safety.id_forms(array[peer])) and expires_at>clock_timestamp() limit 1;
  if own_alias is null or peer_alias is null then raise exception 'Private Drift unavailable' using errcode='42501'; end if;
  t:=safety.drift_open_pair(p_room_id,coalesce(public.vq_my_profile_id(),auth.uid()::text),own_alias,coalesce(peer_profile,peer),peer_alias);
  return (select safety.drift_mask(to_jsonb(x),array['user_1_id','user_2_id']) from public.drift_private_threads x where x.id=t);
end $$;
create or replace function public.rpc_set_block(p_person text, p_kind text, p_label text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v_key text := case when p_person like 'drift:%' then safety.drift_resolve_ref(p_person) else safety.key(p_person) end; v_me text[]; v_them text[];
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



create or replace function public.rpc_report(p_type text, p_id text, p_reason text, p_details text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare v record;
begin
  if auth.uid() is null then raise exception 'Sign in to report.' using errcode = '42501'; end if;
  if (select count(*) from public.reports where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 30 then
    raise exception 'You have sent many reports today. Please try again tomorrow.' using errcode = 'P0001'; end if;
  if p_type='drift_person' then
    p_id:=safety.drift_resolve_ref(p_id);
    if p_id is null then raise exception 'This is no longer available.' using errcode='P0002'; end if;
    p_id:=coalesce((select id from public.profiles where id=any(safety.id_forms(array[p_id])) limit 1),p_id);
  end if;
  select * into v from safety.subject(p_type, p_id);
  if v.evidence is null then raise exception 'This is no longer available.' using errcode = 'P0002'; end if;
  insert into public.reports (reporter_id, subject_type, subject_id, author_key, reason, details, evidence)
    values (auth.uid(), p_type, p_id, safety.key(v.author), p_reason, left(trim(coalesce(p_details,'')),500), v.evidence)
    on conflict (reporter_id, subject_type, subject_id) where status = 'open' do nothing;
end $$;


create function public.rpc_hidden_people() returns table(blocked_key text,label text,kind text)
language sql security definer set search_path='' as $$
  select safety.drift_ref(b.blocked_key),b.label,b.kind from public.user_blocks b where b.blocker_id=auth.uid() order by b.created_at desc limit 500
$$;
revoke all on public.user_blocks from authenticated,anon;
revoke all on public.drift_messages,public.drift_room_presence,public.drift_message_reactions,public.drift_bottles,
 public.drift_private_threads,public.drift_private_messages,public.drift_reveal_requests from authenticated,anon;
-- Revoke any residual column-level grant as well.
revoke update(is_pinned) on public.drift_messages from authenticated,anon;
alter publication supabase_realtime drop table public.drift_messages, public.drift_room_presence, public.drift_message_reactions,
  public.drift_bottles,public.drift_private_messages,public.drift_reveal_requests;
revoke all on function safety.drift_ref(text),safety.drift_resolve_ref(text),safety.drift_mask(jsonb,text[]) from public,anon,authenticated;
revoke all on function public.rpc_drift_read(text,text,uuid),public.rpc_drift_write(text,jsonb),public.rpc_hidden_people() from public,anon;
grant execute on function public.rpc_drift_read(text,text,uuid),public.rpc_drift_write(text,jsonb),public.rpc_hidden_people() to authenticated;
commit;
