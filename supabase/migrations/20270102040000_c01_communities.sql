-- C01 D16: one real catalog, existing membership relation, explicit scoped commands.
begin;
create table private.c01_communities (
 id text primary key default gen_random_uuid()::text,
 created_by uuid references auth.users(id) on delete set null,
 owner_id uuid references auth.users(id) on delete set null,
 intent_id uuid not null,
 name text not null check(char_length(name) between 3 and 80),
 handle text not null unique check(handle ~ '^[a-z0-9_]{3,30}$'),
 icon text not null check(icon in('users','coffee','mountain','palette','music','heart','camera','bike','book','globe','sparkles')),
 category text not null check(category in('Social','Outdoors','Arts','Music','Sports','Technology','Wellness','Other')),
 theme text not null check(theme in('Pure Heart','Friendly Spark','Shared Moments')),
 city text not null default '' check(char_length(city)<=80),
 mission text not null check(char_length(mission) between 10 and 500),
 privacy text not null check(privacy in('public','private')),
 created_at timestamptz not null default clock_timestamp(),
 closed_at timestamptz,
 unique(created_by,intent_id),
 check(closed_at is not null or owner_id is not null)
);
alter table private.c01_communities enable row level security;
revoke all on private.c01_communities from public,anon,authenticated,service_role;
create index c01_community_discovery on private.c01_communities(handle) where closed_at is null;
create index c01_community_owner on private.c01_communities(owner_id) where closed_at is null;
-- Legacy orphan rows remain in history, cannot acquire authority or appear in the catalog.
-- Existing physical relation is the unique owner of new memberships; no parallel writer/table.
alter table public.community_members add column membership_status text;
alter table public.community_members add constraint c01_membership_status
 check(membership_status is not null and membership_status in('active','pending','invited','left','declined','banned') and role in('member','moderator')) not valid;
alter table public.community_members add constraint c01_membership_catalog
 foreign key(community_id) references private.c01_communities(id) not valid;
create unique index c01_membership_pair on public.community_members(community_id,user_id) where membership_status is not null;
create index c01_membership_actor on public.community_members(user_id,community_id) where membership_status is not null;
create index c01_membership_roster on public.community_members(community_id,membership_status,id) where membership_status is not null;
revoke all on public.community_members from public,anon,authenticated,service_role;
drop policy if exists members_read on public.community_members;
drop policy if exists members_join on public.community_members;
drop policy if exists members_leave on public.community_members;
create trigger c01_membership_guard before update of membership_status,role on public.community_members
 for each row when (new.membership_status in('active','pending','invited')) execute function safety.guard_write();

create function private.c01_scope(p_actor uuid,p_write boolean default false) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 if p_write then
  if p_actor is null or public.vq_my_profile_id() is null then raise exception 'Sign in with a profile' using errcode='42501';end if;
  perform 1 from public.account_safety where auth_user_id=p_actor for share;
  if exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>clock_timestamp())
   then raise exception 'Account suspended' using errcode='42501';end if;
 end if;
end $$;
create function private.c01_visible(c private.c01_communities,p_actor uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select c.closed_at is null and c.owner_id is not null
 and not exists(select 1 from public.account_safety where auth_user_id=c.owner_id and suspended_until>now())
 and (p_actor is null or not safety.blocked_pair(p_actor::text,c.owner_id::text))
$$;
create function private.c01_projection(c private.c01_communities,p_actor uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'name',c.name,'handle',c.handle,'icon',c.icon,
  'category',c.category,'theme',c.theme,'city',c.city,'mission',c.mission,'privacy',c.privacy,
  'created_at',c.created_at,'closed_at',c.closed_at,
  'membership',coalesce(m.membership_status,'none'),
  'role',case when m.membership_status='active' then case when c.owner_id=p_actor then 'owner' else m.role end else null end,
  'member_count',(select count(*) from public.community_members t where t.community_id=c.id and t.membership_status='active'),
  'founder', (select jsonb_build_object('handle',p.handle,'name',coalesce(p.display_name,p.handle),'avatar',p.photo_url)
   from public.profiles p where p.id=any(safety.id_forms(array[c.owner_id::text])) order by (p.id='usr_'||c.owner_id::text),p.id limit 1))
 from (select 1) base left join public.community_members m on m.community_id=c.id and m.user_id=p_actor::text and m.membership_status is not null
$$;

create function public.c01_list(p_actor uuid,p_mine boolean,p_query text,p_city text,p_category text,p_theme text,p_after text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform private.c01_scope(p_actor,false);
 if length(coalesce(p_query,''))>100 or length(coalesce(p_city,''))>80 or length(coalesce(p_category,''))>30 or length(coalesce(p_theme,''))>30 then
 raise exception 'Invalid filters' using errcode='22023';end if;
 if p_mine and p_actor is null then raise exception 'Sign in' using errcode='42501';end if;
 return coalesce((select jsonb_agg(private.c01_projection(q.community,p_actor) order by q.handle) from
 (select c as community,c.handle from private.c01_communities c where private.c01_visible(c,p_actor)
 and (not p_mine or exists(select 1 from public.community_members m where m.community_id=c.id and m.user_id=p_actor::text and m.membership_status in('active','pending','invited')))
 and (coalesce(p_query,'')='' or position(lower(p_query) in lower(c.name||' '||c.handle||' '||c.mission))>0)
 and (coalesce(p_city,'')='' or lower(c.city)=lower(p_city))
 and (coalesce(p_category,'')='' or c.category=p_category)
 and (coalesce(p_theme,'')='' or c.theme=p_theme)
 and (p_after is null or c.handle>p_after) order by c.handle limit 30) q),'[]'::jsonb);
end $$;
create function public.c01_detail(p_actor uuid,p_id text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c private.c01_communities;
begin
 perform private.c01_scope(p_actor,false);
 select * into c from private.c01_communities where id=p_id;
 if not found or not private.c01_visible(c,p_actor) then return null;end if;
 return private.c01_projection(c,p_actor);
end $$;
-- Stable normalized creation intent, retained under creator even after transfer.
create function public.c01_create(p_actor uuid,p_intent uuid,p_payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c private.c01_communities;
 n text:=trim(p_payload->>'name'); h text:=lower(trim(p_payload->>'handle')); ic text:=p_payload->>'icon'; cat text:=p_payload->>'category';
 th text:=p_payload->>'theme'; loc text:=trim(coalesce(p_payload->>'city','')); mission text:=trim(p_payload->>'mission'); pr text:=p_payload->>'privacy';
begin
 perform private.c01_scope(p_actor,false);
 if p_actor is null or p_intent is null or n is null or char_length(n) not between 3 and 80 or h is null or h !~ '^[a-z0-9_]{3,30}$'
 or ic is null or ic not in('users','coffee','mountain','palette','music','heart','camera','bike','book','globe','sparkles')
 or cat is null or cat not in('Social','Outdoors','Arts','Music','Sports','Technology','Wellness','Other')
 or th is null or th not in('Pure Heart','Friendly Spark','Shared Moments') or char_length(loc)>80
 or mission is null or char_length(mission) not between 10 and 500 or pr is null or pr not in('public','private')
 then raise exception 'Invalid community details' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('d16:actor:'||p_actor::text,0));
 select * into c from private.c01_communities where created_by=p_actor and intent_id=p_intent;
 if found then
  if (c.name,c.handle,c.icon,c.category,c.theme,c.city,c.mission,c.privacy) is distinct from (n,h,ic,cat,th,loc,mission,pr)
  then raise exception 'Intent used with different details' using errcode='22023';end if;
  return private.c01_projection(c,p_actor);
 end if;
 perform private.c01_scope(p_actor,true);
 insert into private.c01_communities(created_by,owner_id,intent_id,name,handle,icon,category,theme,city,mission,privacy)
 values(p_actor,p_actor,p_intent,n,h,ic,cat,th,loc,mission,pr) returning * into c;
 insert into public.community_members(id,community_id,user_id,role,membership_status)
 values(gen_random_uuid()::text,c.id,p_actor::text,'member','active');
 return private.c01_projection(c,p_actor);
end $$;
-- Group lock serializes all role and membership transitions. Pair lock is the same
-- D21 lock used by blocked-pair writers; acquire before the group, then re-read owner.
create function private.c01_lock(p_actor uuid,p_id text) returns private.c01_communities
language plpgsql security definer set search_path='' as $$
declare c private.c01_communities; v_owner uuid;
begin
 if p_actor is null then raise exception 'Sign in' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('d16:actor:'||p_actor::text,0));
 perform private.c01_scope(p_actor,true);
 select owner_id into v_owner from private.c01_communities where id=p_id;
 if not found or v_owner is null then raise exception 'Community unavailable' using errcode='42501';end if;
 if v_owner<>p_actor then perform safety.drift_pair_lock(v_owner::text,p_actor::text);end if;
 select * into c from private.c01_communities where id=p_id for update;
 if not found or c.owner_id is distinct from v_owner or not private.c01_visible(c,p_actor)
 then raise exception 'Community unavailable or changed; refresh' using errcode='42501';end if;
 return c;
end $$;
create function public.c01_member(p_actor uuid,p_id text,p_action text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c private.c01_communities; m public.community_members; prev text; next text;
begin
 c:=private.c01_lock(p_actor,p_id);
 select * into m from public.community_members where community_id=p_id and user_id=p_actor::text and membership_status is not null;
 prev:=coalesce(m.membership_status,'none');
 if prev='banned' then raise exception 'Membership unavailable' using errcode='42501';end if;
 if p_action='join' and c.privacy='public' and prev in('none','left','declined','active') then next:='active';
 elsif p_action='request' and c.privacy='private' and prev in('none','left','declined','pending') then next:='pending';
 elsif p_action='accept' and prev in('invited','active') then next:='active';
 elsif p_action='decline' and prev in('invited','declined') then next:='declined';
 elsif p_action='withdraw' and prev in('pending','left') then next:='left';
 elsif p_action='leave' and prev in('active','left') and c.owner_id<>p_actor then next:='left';
 else raise exception 'Membership state changed or action unavailable' using errcode='22023';end if;
 if prev=next then return private.c01_projection(c,p_actor);end if;
 if m.id is null then
  insert into public.community_members(id,community_id,user_id,role,membership_status)
   values(gen_random_uuid()::text,p_id,p_actor::text,'member',next);
 else update public.community_members set membership_status=next,role='member',joined_at=case when next='active' then clock_timestamp() else joined_at end where id=m.id;end if;
 return private.c01_projection(c,p_actor);
end $$;
-- Membership roster is never a public table or an invitation grant. Only managers
-- see outstanding requests/invitations/bans; even active roster identity obeys blocks.
create function public.c01_roster(p_actor uuid,p_id text,p_status text,p_after text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c private.c01_communities; r public.community_members; manager boolean;
begin
 perform private.c01_scope(p_actor,false);
 select * into c from private.c01_communities where id=p_id;
 select * into r from public.community_members where community_id=p_id and user_id=p_actor::text and membership_status='active';
 if p_actor is null or c.id is null or not private.c01_visible(c,p_actor) or r.id is null
 or exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>now())
 then raise exception 'Roster unavailable' using errcode='42501';end if;
 manager:=c.owner_id=p_actor or r.role='moderator';
 if coalesce(p_status,'')='' then p_status:='active';end if;
 if p_status not in('active','pending','invited','banned') or (p_status<>'active' and not manager)
 then raise exception 'Roster unavailable' using errcode='42501';end if;
 return coalesce((select jsonb_agg(jsonb_build_object('ref',q.id,
 'handle',q.handle,'name',q.name,'avatar',q.photo_url,'self',q.user_id=p_actor::text,
 'role',case when q.user_id=c.owner_id::text then 'owner' else q.role end,'status',q.membership_status) order by q.id)
 from (select m.id,m.user_id,m.role,m.membership_status,p.handle,coalesce(p.display_name,p.handle) as name,p.photo_url
  from public.community_members m join lateral(select pr.handle,pr.display_name,pr.photo_url from public.profiles pr
    where pr.id=any(safety.id_forms(array[m.user_id])) order by (pr.id='usr_'||m.user_id),pr.id limit 1) p on true
  where m.community_id=p_id and m.membership_status=p_status and (p_after is null or m.id>p_after)
  and not safety.blocked_pair(p_actor::text,m.user_id)
  and not exists(select 1 from public.account_safety ss where ss.auth_user_id::text=m.user_id and ss.suspended_until>now())
  order by m.id limit 50) q),'[]'::jsonb);
end $$;
-- One owner/manager command writer. Invite uses an exact existing handle; all
-- other commands target an opaque membership ref from the authorized roster.
create function public.c01_manage(p_actor uuid,p_id text,p_action text,p_target text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c private.c01_communities; me public.community_members; m public.community_members; target_key text; initial_owner uuid; is_owner boolean; next text; k text; pair record;
begin
 if p_actor is null then raise exception 'Sign in' using errcode='42501';end if;
 perform private.c01_scope(p_actor,false);
 select owner_id into initial_owner from private.c01_communities where id=p_id;
 if initial_owner is null then raise exception 'Community unavailable' using errcode='42501';end if;
 if p_action='invite' then
  select min(safety.key(p.id)) into target_key from public.profiles p
   where lower(p.handle)=lower(trim(p_target)) and exists(select 1 from auth.users u where u.id::text=safety.key(p.id))
   having count(distinct safety.key(p.id))=1;
 elsif p_action<>'close' then
  select user_id into target_key from public.community_members where id=p_target and community_id=p_id and membership_status is not null;
 end if;
 -- Serialize account erasure and all relevant D21 pair changes before the group.
 for k in select distinct x from unnest(array[p_actor::text,target_key]) x where x is not null order by x loop
  perform pg_advisory_xact_lock(hashtextextended('d16:actor:'||k,0));
 end loop;
 for pair in select distinct least(x.a,x.b) a,greatest(x.a,x.b) b
  from (values (p_actor::text,initial_owner::text),(p_actor::text,target_key),(initial_owner::text,target_key)) x(a,b)
  where x.a is not null and x.b is not null and x.a<>x.b order by 1,2 loop
   perform safety.drift_pair_lock(pair.a,pair.b);
 end loop;
 c:=private.c01_lock(p_actor,p_id);
 if c.owner_id is distinct from initial_owner then raise exception 'Community owner changed; refresh' using errcode='42501';end if;
 if target_key is not null then perform 1 from public.account_safety where auth_user_id::text=target_key for share;end if;
 select * into me from public.community_members where community_id=p_id and user_id=p_actor::text and membership_status='active';
 is_owner:=c.owner_id=p_actor;
 if me.id is null or (not is_owner and me.role<>'moderator') then raise exception 'Manager required' using errcode='42501';end if;
 if p_action='close' then
  if not is_owner then raise exception 'Owner required' using errcode='42501';end if;
  update private.c01_communities set closed_at=clock_timestamp() where id=p_id returning * into c;
  return private.c01_projection(c,p_actor);
 end if;
 if target_key is null or not exists(select 1 from auth.users u join public.profiles p on safety.key(p.id)=u.id::text where u.id::text=target_key) or target_key=p_actor::text or target_key=c.owner_id::text or safety.blocked_pair(p_actor::text,target_key)
  or safety.blocked_pair(c.owner_id::text,target_key) or exists(select 1 from public.account_safety where auth_user_id::text=target_key and suspended_until>clock_timestamp())
 then raise exception 'Member unavailable' using errcode='42501';end if;
 select * into m from public.community_members where community_id=p_id and user_id=target_key and membership_status is not null;
 if m.role='moderator' and not is_owner then raise exception 'Owner required' using errcode='42501';end if;
 if p_action='invite' then
  if m.membership_status in('invited','active') then return private.c01_projection(c,p_actor);end if;
  if m.membership_status in('banned','pending') then raise exception 'Resolve existing membership first' using errcode='22023';end if;
  next:='invited';
 elsif p_action='approve' and m.membership_status in('pending','active') then next:='active';
 elsif p_action='decline' and m.membership_status in('pending','declined') then next:='declined';
 elsif p_action='cancel_invite' and m.membership_status in('invited','declined') then next:='declined';
 elsif p_action='remove' and m.membership_status in('active','left') then next:='left';
 elsif p_action='ban' and m.id is not null then next:='banned';
 elsif p_action='unban' and m.membership_status in('banned','left') then next:='left';
 elsif p_action in('promote','demote','transfer') and is_owner and m.membership_status='active' then
  if p_action='transfer' then
   update public.community_members set role='member' where id in(me.id,m.id);
   update private.c01_communities set owner_id=target_key::uuid where id=p_id returning * into c;
  else update public.community_members set role=case when p_action='promote' then 'moderator' else 'member' end where id=m.id;end if;
  return private.c01_projection(c,p_actor);
 else raise exception 'Membership state changed or action unavailable' using errcode='22023';end if;
 if m.id is null then
  insert into public.community_members(id,community_id,user_id,role,membership_status)
    values(gen_random_uuid()::text,p_id,target_key,'member',next);
 elsif m.membership_status<>next then
  update public.community_members set membership_status=next,role='member',joined_at=case when next='active' then clock_timestamp() else joined_at end where id=m.id;
 end if;
 return private.c01_projection(c,p_actor);
end $$;
-- Keep the canonical account-erasure transaction as the only erasure entry.
create function private.c01_erase(p_actor uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('d16:actor:'||p_actor::text,0));
 perform 1 from private.c01_communities where owner_id=p_actor or created_by=p_actor or id in(select community_id from public.community_members where user_id=p_actor::text and membership_status is not null) order by id for update;
 -- No automatic succession: explicit founder transfer keeps a Circle active.
 update private.c01_communities set closed_at=coalesce(closed_at,clock_timestamp()),owner_id=null where owner_id=p_actor;
 update private.c01_communities set created_by=null where created_by=p_actor;
end $$;
revoke all on function private.c01_scope(uuid,boolean),private.c01_visible(private.c01_communities,uuid),
 private.c01_projection(private.c01_communities,uuid),private.c01_lock(uuid,text),private.c01_erase(uuid)
 from public,anon,authenticated,service_role;
revoke all on function public.c01_list(uuid,boolean,text,text,text,text,text),public.c01_detail(uuid,text),public.c01_create(uuid,uuid,jsonb),
 public.c01_member(uuid,text,text),public.c01_roster(uuid,text,text,text),public.c01_manage(uuid,text,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.c01_list(uuid,boolean,text,text,text,text,text),public.c01_detail(uuid,text) to anon,authenticated;
grant execute on function public.c01_create(uuid,uuid,jsonb), public.c01_member(uuid,text,text),public.c01_roster(uuid,text,text,text),public.c01_manage(uuid,text,text,text) to authenticated;
create or replace function public.vq_erase_account(p_account_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_key text := p_account_id::text; ids text[]; v_balance numeric; v_trails text[]; nobody constant uuid := '00000000-0000-0000-0000-000000000000';
begin
  if exists(select 1 from public.vq_admin_assignments a where a.auth_user_id = p_account_id and a.active) then
    raise exception 'An administrator account cannot be deleted here.' using errcode = '22023'; end if;
  ids := safety.id_forms(array[v_key]);
  -- D11 owns private suggestions and detached reviewer identity.
  perform private.sv01_erase_account(p_account_id);
  perform private.c01_erase(p_account_id);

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
-- D21 reports retain their existing author/case and moderation transport.
-- D16 owns public catalog evidence and the authoritative closure.
create function private.c01_report_subject(p_id text) returns table(author text,evidence jsonb)
language sql stable security definer set search_path='' as $$
 select c.created_by::text,jsonb_build_object('text',c.name||E'\n'||c.mission)
 from private.c01_communities c where c.id=p_id and private.c01_visible(c,auth.uid())
$$;
create function private.c01_hide_reported(p_id text) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform safety.require_moderator();
 update private.c01_communities set closed_at=coalesce(closed_at,clock_timestamp()) where id=p_id;
end $$;
revoke all on function private.c01_report_subject(text),private.c01_hide_reported(text) from public,anon,authenticated,service_role;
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
    when 'community' then select d.author,d.evidence into author,evidence from private.c01_report_subject(p_id) d;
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
      when 'community' then perform private.c01_hide_reported(p_id);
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
