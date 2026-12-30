-- R01 follow-up: revoke legacy public object access without moving/deleting history.
-- Only apply during the approved compatible-client/Edge cutover.
begin;
create function safety.drift_legacy_path(p_url text) returns text
language sql immutable set search_path='' as $$
 select substring(p_url from '^https://[^/]+/storage/v1/object/public/drift_media/(drift_uploads/(?:photo|voice)_[0-9]+_[a-z0-9]*\.(?:jpg|webm))$')
$$;
revoke all on function safety.drift_legacy_path(text) from public,anon,authenticated;
create table safety.drift_legacy_share_refs(post_id text not null references public.vibe_posts(id) on delete cascade,path text not null,primary key(post_id,path));
revoke all on safety.drift_legacy_share_refs from public,anon,authenticated;
-- Reject ambiguous existing ownership rather than silently making anonymous media public.
do $$ begin
 if exists(select 1 from public.vibe_posts p cross join lateral unnest(array[p.image_url,p.selfie_url,p.avatar_url]) u(url)
 where u.url like '%/storage/v1/object/public/drift_media/%' and
 (safety.drift_legacy_path(u.url) is null or not exists(select 1 from storage.objects o where o.bucket_id='drift_media' and o.name=safety.drift_legacy_path(u.url))))
 then raise exception 'Unresolved legacy Share media reference; reconcile before cutover'; end if;
 if exists (
   select 1 from public.vibe_posts p cross join lateral unnest(array[p.image_url,p.selfie_url,p.avatar_url]) u(url)
   join storage.objects o on o.bucket_id='drift_media' and o.name=safety.drift_legacy_path(u.url)
   where o.owner_id is distinct from safety.drift_principal(p.user_id)
      or exists(select 1 from public.drift_messages m where safety.drift_legacy_path(m.media_url)=o.name)
      or exists(select 1 from public.drift_private_messages m where safety.drift_legacy_path(m.media_url)=o.name)
      or exists(select 1 from public.reports r where r.subject_type in ('drift_message','drift_private_message') and safety.drift_legacy_path(r.evidence->>'image')=o.name)
 ) then raise exception 'Ambiguous legacy Drift/Share media ownership; reconcile before cutover'; end if;
end $$;
insert into safety.drift_legacy_share_refs(post_id,path)
select distinct p.id,o.name from public.vibe_posts p cross join lateral unnest(array[p.image_url,p.selfie_url,p.avatar_url]) u(url)
join storage.objects o on o.bucket_id='drift_media' and o.name=safety.drift_legacy_path(u.url)
where o.owner_id=safety.drift_principal(p.user_id);
update storage.buckets set public=false where id='drift_media';
drop policy vq_shared_media_upload on storage.objects;
create policy vq_shared_media_upload on storage.objects for insert to authenticated
 with check(bucket_id='vibe-media' and owner_id=auth.uid()::text);
-- An existing Share reference remains eligible only while that same post still references it.
-- New posts cannot publish a formerly anonymous legacy object by copying its URL.
create function public.rpc_share_legacy_media_paths(p_paths text[]) returns text[]
language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(distinct r.path),'{}') from safety.drift_legacy_share_refs r
 join public.vibe_posts p on p.id=r.post_id
 where r.path in (select distinct x from unnest(p_paths) x limit 200)
 and r.path in (safety.drift_legacy_path(p.image_url),safety.drift_legacy_path(p.selfie_url),safety.drift_legacy_path(p.avatar_url))
 and (auth.uid() is null or p.user_id<>all(safety.hidden_ids()))
$$;
revoke all on function public.rpc_share_legacy_media_paths(text[]) from public;
grant execute on function public.rpc_share_legacy_media_paths(text[]) to anon,authenticated;
create function public.rpc_drift_legacy_media_paths(p_paths text[]) returns text[]
language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(p),'{}') from (select distinct p from unnest(p_paths) p limit 200) x
 where auth.uid() is not null and not exists(select 1 from safety.drift_legacy_share_refs r where r.path=p)
 and (
 exists(select 1 from public.drift_messages m where safety.drift_legacy_path(m.media_url)=p and exists(select 1 from storage.objects o where o.bucket_id='drift_media' and o.name=p and o.owner_id=safety.drift_principal(m.sender_user_id)) and m.expires_at>clock_timestamp() and m.sender_user_id<>all(safety.hidden_ids()))
 or exists(select 1 from public.drift_private_messages m where safety.drift_legacy_path(m.media_url)=p and exists(select 1 from storage.objects o where o.bucket_id='drift_media' and o.name=p and o.owner_id=safety.drift_principal(m.sender_user_id)) and m.expires_at>clock_timestamp() and public.vq_in_drift_thread(m.thread_id) and m.sender_user_id<>all(safety.hidden_ids()))
 or (public.vq_is_platform_admin() and exists(select 1 from public.reports r where r.status='open' and r.subject_type in ('drift_message','drift_private_message') and safety.drift_legacy_path(r.evidence->>'image')=p and exists(select 1 from storage.objects o where o.bucket_id='drift_media' and o.name=p and o.owner_id=r.author_key)))
 )
$$;
revoke all on function public.rpc_drift_legacy_media_paths(text[]) from public,anon;
grant execute on function public.rpc_drift_legacy_media_paths(text[]) to authenticated;
-- Different room and thread aliases must not be linkable by a stable account token.
alter table safety.drift_person_refs add column scope text not null default 'hidden';
alter table safety.drift_person_refs drop constraint drift_person_refs_pkey;
alter table safety.drift_person_refs add primary key(viewer,target,scope);
create function safety.drift_scoped_ref(p_person text,p_scope text) returns text
language plpgsql security definer set search_path='' as $$
declare target_id text:=safety.drift_principal(p_person); ref uuid;
begin
 if auth.uid() is null or target_id is null then return null; end if;
 if target_id=auth.uid()::text then return 'self'; end if;
 select token into ref from safety.drift_person_refs where viewer=auth.uid() and target=target_id::uuid and scope=p_scope;
 if ref is null then
   insert into safety.drift_person_refs(viewer,target,scope) values(auth.uid(),target_id::uuid,p_scope)
   on conflict(viewer,target,scope) do update set target=excluded.target returning token into ref;
 end if;
 return 'drift:'||ref::text;
end $$;
revoke all on function safety.drift_scoped_ref(text,text) from public,anon,authenticated;
create or replace function safety.drift_ref(p_person text) returns text
language sql security definer set search_path='' as $$
 select safety.drift_scoped_ref(p_person,'hidden')
$$;
create or replace function safety.drift_mask(p_row jsonb,p_fields text[]) returns jsonb
language plpgsql security definer set search_path='' as $$
declare f text; path text; scope_key text;
begin
 scope_key:=case when p_row ? 'user_1_id' then 'thread:'||(p_row->>'id')
  when p_row ? 'thread_id' then 'thread:'||(p_row->>'thread_id')
  when p_row ? 'sender_alias_id' then 'bottles'
  else 'room:'||(p_row->>'room_id') end;
 foreach f in array p_fields loop
   if p_row ? f then p_row:=jsonb_set(p_row,array[f],coalesce(to_jsonb(safety.drift_scoped_ref(p_row->>f,scope_key)),'null'::jsonb)); end if;
 end loop;
 if p_row ? 'media_url' and coalesce(p_row->>'media_url','') not like 'drift-private:%' then
   path:=safety.drift_legacy_path(p_row->>'media_url');
   p_row:=jsonb_set(p_row,'{media_url}',coalesce(to_jsonb('drift-legacy:'||path),'null'::jsonb));
 end if;
 return p_row-'pair_low'-'pair_high';
end $$;
-- Identity-free invalidation. No direct raw record or DELETE payload is published.
create table public.drift_read_signals(scope text primary key,revision bigint not null default 1);
alter table public.drift_read_signals enable row level security;
revoke all on public.drift_read_signals from public,anon,authenticated;
grant select on public.drift_read_signals to authenticated;
create policy drift_signals_read on public.drift_read_signals for select to authenticated using (
 scope='bottles' or scope like 'room:%' or
 (case when scope like 'thread:%' then public.vq_in_drift_thread(substring(scope from 8)::uuid) else false end)
);
alter publication supabase_realtime add table public.drift_read_signals;
create function safety.drift_signal() returns trigger
language plpgsql security definer set search_path='' as $$
declare row_data jsonb; scope_key text; room text;
begin
 if tg_op='DELETE' then row_data:=to_jsonb(old); else row_data:=to_jsonb(new); end if;
 case tg_table_name
 when 'drift_bottles' then scope_key:='bottles';
 when 'drift_messages' then scope_key:='room:'||(row_data->>'room_id');
 when 'drift_message_reactions' then
   select room_id into room from public.drift_messages where id=(row_data->>'message_id')::uuid;
   scope_key:='room:'||room;
 when 'drift_private_threads' then scope_key:='thread:'||(row_data->>'id');
 else scope_key:='thread:'||(row_data->>'thread_id');
 end case;
 if scope_key is not null then
   insert into public.drift_read_signals(scope) values(scope_key)
   on conflict(scope) do update set revision=public.drift_read_signals.revision+1;
 end if;
 return null;
end $$;
revoke all on function safety.drift_signal() from public,anon,authenticated;
create trigger drift_signal after insert or update or delete on public.drift_messages for each row execute function safety.drift_signal();
create trigger drift_signal after insert or update or delete on public.drift_message_reactions for each row execute function safety.drift_signal();
create trigger drift_signal after insert or update or delete on public.drift_bottles for each row execute function safety.drift_signal();
create trigger drift_signal after insert or update on public.drift_private_threads for each row execute function safety.drift_signal();
create trigger drift_signal after insert or update or delete on public.drift_private_messages for each row execute function safety.drift_signal();
create trigger drift_signal after insert or update or delete on public.drift_reveal_requests for each row execute function safety.drift_signal();
create or replace function public.rpc_drift_write(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me text:=coalesce(public.vq_my_profile_id(),auth.uid()::text); mine text[]:=public.vq_my_ids();
  a public.drift_aliases; m public.drift_messages; pm public.drift_private_messages; b public.drift_bottles;
  room text:=p_data->>'room_id'; reply public.drift_messages; at_time timestamptz:=clock_timestamp(); t uuid; mid uuid; reaction uuid;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if p_data ? 'expected_actor' and not coalesce((p_data->>'expected_actor')=any(mine),false) then
    raise exception 'Account changed' using errcode='42501';
  end if;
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
      select * into a from public.drift_aliases where room_id=m.room_id and user_id=any(mine) and expires_at>clock_timestamp() order by created_at desc limit 1;
      if not found then raise exception 'Drift alias required' using errcode='42501'; end if;
      insert into public.drift_message_reactions(message_id,user_id,alias_handle,emoji) values(mid,me,a.handle,p_data->>'emoji');
      return 'true'::jsonb;
    else raise exception 'Invalid Drift command' using errcode='22023';
  end case;
end $$;
create or replace function public.rpc_pickup_drift_bottle(p_bottle_id uuid, p_handle text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); b public.drift_bottles; v_me text; v_thread uuid; own_alias text;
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

  perform safety.drift_pair_lock(v_me,b.sender_user_id);
  if b.expires_at<=clock_timestamp() or b.sender_user_id=any(safety.hidden_ids()) then
    return jsonb_build_object('success',false,'error','This bottle is gone.');
  end if;
  select handle into own_alias from public.drift_aliases
    where user_id=any(public.vq_my_ids()) and handle=p_handle and expires_at>clock_timestamp()
    order by created_at desc limit 1;
  if own_alias is null then return jsonb_build_object('success',false,'error','Drift alias required.'); end if;
  v_thread := safety.drift_open_pair(b.room_id,v_me,own_alias,b.sender_user_id,b.sender_alias_handle);

  insert into public.drift_private_messages (thread_id, sender_user_id, sender_alias_handle, content)
    select v_thread,b.sender_user_id,case when safety.drift_principal(t.user_1_id)=safety.drift_principal(b.sender_user_id) then t.alias_1_handle else t.alias_2_handle end,
      '🌊 [Bottle Picked Up]: "'||b.content||'"' from public.drift_private_threads t where t.id=v_thread;
  delete from public.drift_bottles where id = b.id;
  return jsonb_build_object('success',true,'thread_id',v_thread);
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
  if p_type='drift_message' and not exists(select 1 from public.drift_messages m where m.id=p_id::uuid and m.expires_at>clock_timestamp() and m.sender_user_id<>all(safety.hidden_ids())) then
    raise exception 'This is no longer available.' using errcode='P0002';
  elsif p_type='drift_private_message' and not exists(select 1 from public.drift_private_messages m where m.id=p_id::uuid and public.vq_in_drift_thread(m.thread_id) and m.expires_at>clock_timestamp() and m.sender_user_id<>all(safety.hidden_ids())) then
    raise exception 'This is no longer available.' using errcode='P0002';
  end if;
  select * into v from safety.subject(p_type, p_id);
  if v.evidence is null then raise exception 'This is no longer available.' using errcode = 'P0002'; end if;
  insert into public.reports (reporter_id, subject_type, subject_id, author_key, reason, details, evidence)
    values (auth.uid(), p_type, p_id, safety.key(v.author), p_reason, left(trim(coalesce(p_details,'')),500), v.evidence)
    on conflict (reporter_id, subject_type, subject_id) where status = 'open' do nothing;
end $$;


create or replace function public.rpc_open_drift_thread(p_room_id text,p_peer_id text,p_my_handle text,p_peer_handle text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t uuid; peer text:=safety.drift_resolve_ref(p_peer_id); peer_profile text; own_alias text; peer_alias text;
begin
  if peer is null or not exists(select 1 from safety.drift_person_refs where viewer=auth.uid() and 'drift:'||token::text=p_peer_id and scope='room:'||p_room_id) then raise exception 'Private Drift unavailable' using errcode='42501'; end if;
  select id into peer_profile from public.profiles where id=any(safety.id_forms(array[peer])) order by id limit 1;
  select handle into own_alias from public.drift_aliases where room_id=p_room_id and user_id=any(public.vq_my_ids()) and expires_at>clock_timestamp() limit 1;
  select handle into peer_alias from public.drift_aliases where room_id=p_room_id and user_id=any(safety.id_forms(array[peer])) and expires_at>clock_timestamp() limit 1;
  if own_alias is null or peer_alias is null then raise exception 'Private Drift unavailable' using errcode='42501'; end if;
  t:=safety.drift_open_pair(p_room_id,coalesce(public.vq_my_profile_id(),auth.uid()::text),own_alias,coalesce(peer_profile,peer),peer_alias);
  return (select safety.drift_mask(to_jsonb(x),array['user_1_id','user_2_id']) from public.drift_private_threads x where x.id=t);
end $$;
create or replace function public.rpc_drift_read(p_kind text,p_room text default null,p_thread uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb; mine text[]:=public.vq_my_ids();
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  case p_kind
    when 'messages' then
      select jsonb_agg(safety.drift_mask(to_jsonb(m),array['sender_user_id']) ||
        (case when not exists(select 1 from public.drift_messages parent where parent.id=m.reply_to_id and parent.expires_at>clock_timestamp() and parent.sender_user_id<>all(safety.hidden_ids()))
         then jsonb_build_object('reply_to_id',null,'reply_to_handle',null,'reply_to_snippet',null) else '{}'::jsonb end) ||
        jsonb_build_object('reactions',coalesce((select jsonb_object_agg(emoji,n) from
          (select r.emoji,count(*) n from public.drift_message_reactions r where r.message_id=m.id and coalesce(r.user_id,'')<>all(safety.hidden_ids()) group by r.emoji) counts),'{}'::jsonb),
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
      select jsonb_agg(safety.drift_mask(to_jsonb(t)||jsonb_build_object('status',case when t.status='active' and t.expires_at<=clock_timestamp() then 'closed' else t.status end),array['user_1_id','user_2_id']) order by t.created_at desc) into result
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
create or replace function public.rpc_request_drift_reveal(p_thread_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.drift_private_threads; v_me text; v_other text; v_mutual boolean; profile_me text; profile_other text;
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
    select t.id, v_me, v_other where not exists(select 1 from public.drift_reveal_requests where thread_id=t.id and safety.drift_principal(requester_user_id)=auth.uid()::text)
    on conflict (thread_id, requester_user_id) do nothing;
  v_mutual := exists(select 1 from public.drift_reveal_requests where thread_id = t.id and safety.drift_principal(requester_user_id) = safety.drift_principal(v_other));
  if v_mutual then
    select id into profile_me from public.profiles where id=any(safety.id_forms(array[safety.drift_principal(v_me)])) order by id limit 1;
    select id into profile_other from public.profiles where id=any(safety.id_forms(array[safety.drift_principal(v_other)])) order by id limit 1;
    update public.drift_reveal_requests set status = 'accepted', updated_at = now() where thread_id = t.id;
    if profile_me is not null and profile_other is not null then
      insert into public.confirmed_vibes (user_1_id, user_2_id) values (profile_me, profile_other) on conflict do nothing;
    end if;
  end if;
  return jsonb_build_object('success',true,'mutual',v_mutual);
end $$;


commit;
