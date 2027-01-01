-- G01: D10/D11 access ports; D14 one text-message owner; D21 moderation.
begin;
create function private.d10_discussion_access(p_actor uuid,p_id uuid,p_lock boolean,p_write boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare m public.place_meetups; host uuid;
begin
 if p_actor is null or p_actor is distinct from auth.uid() then return null;end if;
 if p_lock then
  select host_user_id into host from public.place_meetups where id=p_id;
  if host is not null and host<>p_actor then perform safety.drift_pair_lock(host::text,p_actor::text);end if;
  if p_write then select * into m from public.place_meetups where id=p_id for update;
  else select * into m from public.place_meetups where id=p_id for share;end if;
 else select * into m from public.place_meetups where id=p_id;end if;
 if not found or not coalesce(m.host_user_id=p_actor or p_actor=any(m.attendee_ids),false) or
    safety.blocked_pair(p_actor::text,m.host_user_id::text) or
    exists(select 1 from public.account_safety where auth_user_id in(p_actor,m.host_user_id) and suspended_until>clock_timestamp())
 then return null;end if;
 if p_lock then perform 1 from public.places where id::text=m.place_id and hidden_at is null for share;
 else perform 1 from public.places where id::text=m.place_id and hidden_at is null;end if;
 if not found then return null;end if;
 return jsonb_build_object('can_post',m.cancelled_at is null and m.expires_at>clock_timestamp(),'ends_at',m.expires_at);
end $$;
create function private.d11_announcement_access(p_actor uuid,p_id uuid,p_lock boolean,p_write boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.flash_events; creator uuid; organizer boolean; attending boolean;
begin
 if p_actor is null or p_actor is distinct from auth.uid() then return null;end if;
 if p_lock then
  select created_by into creator from public.flash_events where id=p_id and kind='official';
  if creator is not null and creator<>p_actor then perform safety.drift_pair_lock(creator::text,p_actor::text);end if;
  if p_write then select * into e from public.flash_events where id=p_id and kind='official' for update;
  else select * into e from public.flash_events where id=p_id and kind='official' for share;end if;
 else select * into e from public.flash_events where id=p_id and kind='official';end if;
 if not found or e.hidden_at is not null or not private.e01_visible(e.place_id,e.created_by)
 or exists(select 1 from public.account_safety where auth_user_id in(p_actor,e.created_by) and suspended_until>clock_timestamp()) then return null;end if;
 if p_lock then perform 1 from public.places where id::text=e.place_id and hidden_at is null for share;
  if not found then return null;end if;
 end if;
 organizer:=coalesce((e.created_by=p_actor or e.business_id is not null) and private.d09_can_publish(p_actor,e.business_id,e.place_id,p_lock),false);
 attending:=exists(select 1 from public.flash_event_rsvps where event_id=p_id and user_id=p_actor);
 if not organizer and not attending then return null;end if;
 return jsonb_build_object('can_post',organizer and e.cancelled_at is null and e.ends_at>clock_timestamp(),'ends_at',e.ends_at,'organizer_label',e.organizer_name);
end $$;
create function private.d14_gathering_access(p_actor uuid,p_kind text,p_id uuid,p_lock boolean,p_write boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_kind='activity' then return private.d10_discussion_access(p_actor,p_id,p_lock,p_write);
 elsif p_kind='event' then return private.d11_announcement_access(p_actor,p_id,p_lock,p_write);
 else return null;end if;
end $$;
revoke all on function private.d10_discussion_access(uuid,uuid,boolean,boolean),private.d11_announcement_access(uuid,uuid,boolean,boolean),private.d14_gathering_access(uuid,text,uuid,boolean,boolean) from public,anon,authenticated;

-- No copied audience or threads table. The source ID and type identify each context.
create table private.d14_gathering_messages(
 id uuid primary key, activity_id uuid references public.place_meetups(id) on delete cascade,
 event_id uuid references public.flash_events(id) on delete cascade,
 sender uuid not null references auth.users(id) on delete cascade,
 sender_label text not null, sender_profile_id text,
 content text not null check(length(trim(content)) between 1 and 2000),
 created_at timestamptz not null default clock_timestamp(), hidden_at timestamptz,
 check((activity_id is null) <> (event_id is null))
);
create index d14_activity_messages on private.d14_gathering_messages(activity_id,created_at desc,id desc) where activity_id is not null;
create index d14_event_messages on private.d14_gathering_messages(event_id,created_at desc,id desc) where event_id is not null;
create index d14_gathering_sender on private.d14_gathering_messages(sender);
alter table private.d14_gathering_messages enable row level security;
revoke all on private.d14_gathering_messages from public,anon,authenticated;
create trigger d14_gathering_safety before insert on private.d14_gathering_messages for each row execute function safety.guard_write();

-- Realtime is a private actor-scoped invalidation, never a message/roster payload.
create table public.d14_gathering_signals(actor uuid primary key references auth.users(id) on delete cascade,revision bigint not null default 1);
alter table public.d14_gathering_signals enable row level security;
revoke all on public.d14_gathering_signals from public,anon,authenticated;
grant select on public.d14_gathering_signals to authenticated;
create policy d14_own_signal on public.d14_gathering_signals for select to authenticated using(actor=auth.uid());
alter publication supabase_realtime add table public.d14_gathering_signals;
create function private.d10_discussion_audience(p_id uuid) returns uuid[] language sql stable security definer set search_path='' as $$
 select coalesce((select array_append(attendee_ids,host_user_id) from public.place_meetups where id=p_id),'{}'::uuid[])
$$;
create function private.d11_announcement_audience(p_id uuid) returns uuid[] language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(distinct actor),'{}'::uuid[]) from (
  select r.user_id as actor from public.flash_event_rsvps r join public.flash_events e on e.id=r.event_id where r.event_id=p_id and e.kind='official'
  union select e.created_by from public.flash_events e where e.id=p_id and e.kind='official'
  union select o.actor from private.d09_business_operators o join public.flash_events e on e.business_id=o.business_id where e.id=p_id and e.kind='official' and o.active
 ) actors where actor is not null
$$;
create function private.d14_invalidate(p_actors uuid[]) returns void language plpgsql security definer set search_path='' as $$
begin
 -- Same sorted lock order for all signals; rows exist only for actors who opened a context.
 perform 1 from public.d14_gathering_signals where actor=any(p_actors) order by actor for update;
 update public.d14_gathering_signals set revision=revision+1 where actor=any(p_actors);
end $$;
create function private.d14_message_signal() returns trigger language plpgsql security definer set search_path='' as $$
declare a uuid; e uuid;
begin
 if tg_op='DELETE' then a:=old.activity_id;e:=old.event_id;else a:=new.activity_id;e:=new.event_id;end if;
 perform private.d14_invalidate(case when a is not null then private.d10_discussion_audience(a) else private.d11_announcement_audience(e) end);
 return null;
end $$;
create trigger d14_message_signal after insert or update or delete on private.d14_gathering_messages for each row execute function private.d14_message_signal();
-- Source-owner invalidations preserve old attendees on departure; no membership copy.
create function private.d10_discussion_signal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then perform private.d14_invalidate(array_append(old.attendee_ids,old.host_user_id));
 else perform private.d14_invalidate(array_append(old.attendee_ids||new.attendee_ids, new.host_user_id));end if;
 return null;
end $$;
create trigger d10_discussion_signal after update of attendee_ids,cancelled_at,expires_at,place_id or delete on public.place_meetups for each row execute function private.d10_discussion_signal();
create function private.d11_rsvp_signal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then perform private.d14_invalidate(array[old.user_id]);else perform private.d14_invalidate(array[new.user_id]);end if;return null;
end $$;
create trigger d11_rsvp_signal after insert or delete on public.flash_event_rsvps for each row execute function private.d11_rsvp_signal();
create function private.d11_announcement_signal() returns trigger language plpgsql security definer set search_path='' as $$
begin perform private.d14_invalidate(private.d11_announcement_audience(new.id));return null;end $$;
create trigger d11_announcement_signal after update of cancelled_at,hidden_at,ends_at,place_id on public.flash_events for each row when(new.kind='official') execute function private.d11_announcement_signal();
create function private.d09_discussion_operator_signal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='DELETE' then perform private.d14_invalidate(array[old.actor]);else perform private.d14_invalidate(array[new.actor]);end if;return null;
end $$;
create trigger d09_discussion_operator_signal after update of active or delete on private.d09_business_operators for each row execute function private.d09_discussion_operator_signal();
create function private.d09_discussion_business_signal() returns trigger language plpgsql security definer set search_path='' as $$
begin perform private.d14_invalidate(array(select actor from private.d09_business_operators where business_id=new.id));return null;end $$;
create trigger d09_discussion_business_signal after update of active,place_id on private.d09_businesses for each row execute function private.d09_discussion_business_signal();
create function private.d21_discussion_block_signal() returns trigger language plpgsql security definer set search_path='' as $$
declare b public.user_blocks;
begin if tg_op='DELETE' then b:=old;else b:=new;end if;
 perform private.d14_invalidate(array(select id from auth.users where id::text in(b.blocker_id::text,b.blocked_key)));return null;end $$;
create trigger d21_discussion_block_signal after insert or update or delete on public.user_blocks for each row execute function private.d21_discussion_block_signal();
create function private.d21_discussion_suspension_signal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform private.d14_invalidate(array(
  select new.auth_user_id
  union select distinct unnest(private.d10_discussion_audience(m.id)) from public.place_meetups m where m.host_user_id=new.auth_user_id and m.expires_at>clock_timestamp()
  union select distinct unnest(private.d11_announcement_audience(e.id)) from public.flash_events e where e.created_by=new.auth_user_id and e.kind='official' and e.ends_at>clock_timestamp()));
 return null;
end $$;
create trigger d21_discussion_suspension_signal after insert or update of suspended_until on public.account_safety for each row execute function private.d21_discussion_suspension_signal();
revoke all on function private.d10_discussion_audience(uuid),private.d11_announcement_audience(uuid),private.d14_invalidate(uuid[]),private.d14_message_signal(),private.d10_discussion_signal(),private.d11_rsvp_signal(),private.d11_announcement_signal(),private.d09_discussion_operator_signal(),private.d09_discussion_business_signal(),private.d21_discussion_block_signal(),private.d21_discussion_suspension_signal() from public,anon,authenticated;

-- Invalidate only subscribers affected by a venue visibility or Pro-authority change.
create function private.d05_discussion_venue_signal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform private.d14_invalidate(array(
  select distinct unnest(private.d10_discussion_audience(m.id)) from public.place_meetups m where m.place_id=new.id::text
  union select distinct unnest(private.d11_announcement_audience(e.id)) from public.flash_events e where e.place_id=new.id::text and e.kind='official'));
 return null;
end $$;
create trigger d05_discussion_venue_signal after update of hidden_at on public.places for each row when(old.hidden_at is distinct from new.hidden_at) execute function private.d05_discussion_venue_signal();
create function private.d09_discussion_pro_signal() returns trigger language plpgsql security definer set search_path='' as $$
begin perform private.d14_invalidate(array(select id from auth.users where id::text=safety.key(new.id)));return null;end $$;
create trigger d09_discussion_pro_signal after update of account_type on public.profiles for each row when(old.account_type is distinct from new.account_type) execute function private.d09_discussion_pro_signal();
revoke all on function private.d05_discussion_venue_signal(),private.d09_discussion_pro_signal() from public,anon,authenticated;

create function private.d14_gathering_projection(m private.d14_gathering_messages) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',m.id,'content',m.content,'created_at',m.created_at,'sender_label',m.sender_label,
  'sender_profile_id',m.sender_profile_id,'is_mine',m.sender=auth.uid())
$$;
create function public.d14_read_gathering(p_actor uuid,p_kind text,p_id uuid,p_before_time timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare access jsonb; msgs jsonb;
begin
 access:=private.d14_gathering_access(p_actor,p_kind,p_id,true);
 if access is null then raise exception 'Gathering discussion unavailable' using errcode='42501';end if;
 if (p_before_time is null)<>(p_before_id is null) then raise exception 'Invalid cursor' using errcode='22023';end if;
 insert into public.d14_gathering_signals(actor) values(p_actor) on conflict do nothing;
 select coalesce(jsonb_agg(private.d14_gathering_projection(m.msg) order by m.created_at,m.id),'[]') into msgs from (
  select g as msg,g.created_at,g.id from private.d14_gathering_messages g
  where ((p_kind='activity' and g.activity_id=p_id) or (p_kind='event' and g.event_id=p_id))
  and g.hidden_at is null and g.sender::text<>all(safety.hidden_ids())
  and (p_before_time is null or (g.created_at,g.id)<(p_before_time,p_before_id))
  order by g.created_at desc,g.id desc limit 50
 ) m;
 return jsonb_build_object('can_post',(access->>'can_post')::boolean,'ends_at',access->>'ends_at','messages',msgs);
end $$;
create function public.d14_send_gathering(p_actor uuid,p_kind text,p_id uuid,p_message_id uuid,p_content text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare access jsonb; m private.d14_gathering_messages; label text; profile_id text; body text:=trim(coalesce(p_content,''));
begin
 access:=private.d14_gathering_access(p_actor,p_kind,p_id,true,true);
 if access is null then raise exception 'Gathering discussion unavailable' using errcode='42501';end if;
 if p_message_id is null or length(body) not between 1 and 2000 then raise exception 'Invalid message' using errcode='22023';end if;
 -- Stable exact replay, serialized independently of the UI and before phase rejection.
 perform pg_advisory_xact_lock(hashtextextended('d14-message:'||p_message_id::text,0));
 select * into m from private.d14_gathering_messages where id=p_message_id;
 if found then
  if m.sender<>p_actor or m.content<>body or m.hidden_at is not null or
     (p_kind='activity' and m.activity_id is distinct from p_id) or (p_kind='event' and m.event_id is distinct from p_id)
  then raise exception 'Message unavailable or retry mismatch' using errcode='42501';end if;
  return private.d14_gathering_projection(m);
 end if;
 access:=private.d14_gathering_access(p_actor,p_kind,p_id,true,true);
 if access is null or not coalesce((access->>'can_post')::boolean,false) then raise exception 'Posting is not authorized' using errcode='42501';end if;
 if (access->>'ends_at')::timestamptz<=clock_timestamp() then raise exception 'Gathering ended' using errcode='42501';end if;
 if p_kind='event' then label:=access->>'organizer_label';
 else
  profile_id:=public.vq_my_profile_id();
  select coalesce(nullif(display_name,''),handle) into label from public.profiles where id=profile_id;
 end if;
 if label is null then raise exception 'Profile unavailable' using errcode='42501';end if;
 insert into private.d14_gathering_messages(id,activity_id,event_id,sender,sender_label,sender_profile_id,content)
 values(p_message_id,case when p_kind='activity' then p_id end,case when p_kind='event' then p_id end,p_actor,label,profile_id,body) returning * into m;
 return private.d14_gathering_projection(m);
end $$;
revoke all on function private.d14_gathering_projection(private.d14_gathering_messages),public.d14_read_gathering(uuid,text,uuid,timestamptz,uuid),public.d14_send_gathering(uuid,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.d14_read_gathering(uuid,text,uuid,timestamptz,uuid),public.d14_send_gathering(uuid,text,uuid,uuid,text) to authenticated;
-- D21 invokes D14's own hide operation; no foreign table writer.
create function private.d14_hide_message(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin perform safety.require_moderator();update private.d14_gathering_messages set hidden_at=coalesce(hidden_at,clock_timestamp()) where id=p_id;end $$;
revoke all on function private.d14_hide_message(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION safety.subject(p_type text, p_id text, OUT author text, OUT evidence jsonb)
 RETURNS record
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    when 'gathering_message' then select m.sender::text,jsonb_build_object('text',m.content) into author,evidence
      from private.d14_gathering_messages m where m.id=p_id::uuid and m.hidden_at is null and m.sender::text<>all(safety.hidden_ids())
      and private.d14_gathering_access(auth.uid(),case when m.activity_id is not null then 'activity' else 'event' end,coalesce(m.activity_id,m.event_id),false) is not null;
    when 'event' then select e.created_by::text,jsonb_build_object('text',e.title||E'\n'||coalesce(e.description,''),'image',e.photo_url) into author,evidence from public.flash_events e where e.id=p_id::uuid and e.kind='official' and e.hidden_at is null and private.e01_visible(e.place_id,e.created_by);
    when 'trail' then select t.author_id, jsonb_build_object('text', t.name||E'\n'||coalesce(t.story,'')) into author, evidence from public.vibe_trails t where t.id = p_id;
    when 'place' then -- No author: a wrong listing is corrected, nobody is suspended for it.
      select null, jsonb_build_object('text', p.name||E'\n'||coalesce(p.address,''), 'image', p.image_url) into author, evidence
      from public.places p where p.id = p_id::uuid and p.hidden_at is null;
    else raise exception 'This cannot be reported.' using errcode = '22023';
  end case;
end $function$
;

CREATE OR REPLACE FUNCTION public.rpc_moderate(p_type text, p_id text, p_remove boolean, p_suspend_days integer DEFAULT NULL::integer, p_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      when 'gathering_message' then perform private.d14_hide_message(p_id::uuid);
      when 'event' then perform private.e01_hide_event(p_id::uuid);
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
end $function$
;


commit;
