-- SV01: D11 owns private suggestions and their moderation receipts, not public listings.
begin;
create table private.sv01_suggestions (
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references auth.users(id) on delete cascade,
 intent_id uuid not null,
 category text not null check(category in('place','event','vibe')),
 title text not null check(char_length(title) between 3 and 120 and title=regexp_replace(title,'^[[:space:]]+|[[:space:]]+$','','g')),
 details text not null check(char_length(details) between 10 and 1000 and details=regexp_replace(details,'^[[:space:]]+|[[:space:]]+$','','g')),
 status text not null default 'pending' check(status in('pending','reviewed','dismissed')),
 created_at timestamptz not null default clock_timestamp(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id) on delete set null,
 unique(actor,intent_id),
 check((status='pending' and reviewed_at is null and reviewed_by is null)
    or (status in('reviewed','dismissed') and reviewed_at is not null))
);
create index sv01_owner_page on private.sv01_suggestions(actor,created_at desc,id desc);
create index sv01_reviewer on private.sv01_suggestions(reviewed_by) where reviewed_by is not null;
create index sv01_review_queue_page on private.sv01_suggestions(created_at,id) where status='pending';
alter table private.sv01_suggestions enable row level security;
revoke all on private.sv01_suggestions from public,anon,authenticated,service_role;
-- Match the account-suspension guard without adding an age gate to private suggestions.
create trigger sv01_suggestion_safety before insert on private.sv01_suggestions
 for each row execute function safety.guard_write('suspension');

create function private.sv01_receipt(s private.sv01_suggestions)
returns jsonb language sql stable strict set search_path='' as $$
 select jsonb_build_object('id',s.id,'intent_id',s.intent_id,'category',s.category,'title',s.title,'details',s.details,
 'status',s.status,'created_at',s.created_at,'reviewed_at',s.reviewed_at)
$$;

-- The same daily budget as the existing D21 reporting RPC (30 accepted new
-- submissions in a rolling day). Serialize one author's writes before checking
-- the canonical timestamp index; identical retries are reads and do not consume
-- new budget. A different payload must never overwrite a committed intent.
create function public.sv01_submit(p_actor uuid,p_intent uuid,p_category text,p_title text,p_details text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s private.sv01_suggestions; v_title text; v_details text; v_now timestamptz;
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 v_title:=regexp_replace(p_title,'^[[:space:]]+|[[:space:]]+$','','g');
 v_details:=regexp_replace(p_details,'^[[:space:]]+|[[:space:]]+$','','g');
 if p_intent is null or p_category is null or p_category not in('place','event','vibe')
    or v_title is null or char_length(v_title) not between 3 and 120
    or v_details is null or char_length(v_details) not between 10 and 1000 then
  raise exception 'Invalid suggestion category, title or details' using errcode='22023';end if;
 perform pg_advisory_xact_lock(hashtextextended('d11:sv01:'||p_actor::text,0));
 select * into s from private.sv01_suggestions where actor=p_actor and intent_id=p_intent;
 if found then
  if s.category is distinct from p_category or s.title is distinct from v_title or s.details is distinct from v_details then
   raise exception 'This suggestion intent has already been submitted with different details' using errcode='22023';end if;
  return private.sv01_receipt(s);
 end if;
 if public.vq_my_profile_id() is null then raise exception 'Profile unavailable' using errcode='42501';end if;
 perform 1 from public.account_safety where auth_user_id=p_actor for share;
 v_now:=clock_timestamp();
 if exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>v_now) then
  raise exception 'Your account is suspended' using errcode='42501';end if;
 if (select count(*) from private.sv01_suggestions where actor=p_actor and created_at>v_now-interval '1 day')>=30 then
  raise exception 'You have sent many suggestions today. Please try again tomorrow.' using errcode='P0001';end if;
 insert into private.sv01_suggestions(actor,intent_id,category,title,details,created_at)
  values(p_actor,p_intent,p_category,v_title,v_details,v_now) returning * into s;
 return private.sv01_receipt(s);
end $$;

-- Author receipt history sorted newest-first; stable keyset pagination, no offset,
-- count or cross-account projection.
create function public.sv01_list_own(p_actor uuid,p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 if (p_before is null)<>(p_before_id is null) then raise exception 'Invalid suggestion cursor' using errcode='22023';end if;
 return coalesce((select jsonb_agg(private.sv01_receipt(q.receipt_row) order by q.created_at desc,q.id desc)
   from (select s as receipt_row,s.created_at,s.id from private.sv01_suggestions s where actor=p_actor and
     (p_before is null or (s.created_at,s.id)<(p_before,p_before_id))
     order by s.created_at desc,s.id desc limit 50) q),'[]'::jsonb);
end $$;
create function public.sv01_get_own(p_actor uuid,p_intent uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s private.sv01_suggestions;
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 if p_intent is null then raise exception 'Invalid suggestion intent' using errcode='22023';end if;
 select * into s from private.sv01_suggestions where actor=p_actor and intent_id=p_intent;
 if not found then return null;end if;
 return private.sv01_receipt(s);
end $$;

create function private.sv01_review_authorize(p_actor uuid,p_lock boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 perform safety.require_moderator();
 if p_lock then
  perform 1 from public.vq_admin_assignments where auth_user_id=p_actor and role='platform_admin' and active for share;
  if not found then raise exception 'Only the administrator can do this' using errcode='42501';end if;
  perform 1 from public.account_safety where auth_user_id=p_actor for share;
 end if;
 if exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>clock_timestamp()) then
  raise exception 'Your account is suspended' using errcode='42501';end if;
end $$;

-- Only authorized admins can read the private pending queue. Oldest-first to
-- avoid starvation; cursor names match client RPCs but this is an ascending
-- continuation. Receipt contains no actor UUID or contact information.
create function public.sv01_review_queue(p_actor uuid,p_before timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform private.sv01_review_authorize(p_actor,false);
 if (p_before is null)<>(p_before_id is null) then raise exception 'Invalid suggestion cursor' using errcode='22023';end if;
 return coalesce((select jsonb_agg(private.sv01_receipt(q.receipt_row) order by q.created_at,q.id)
   from (select s as receipt_row,s.created_at,s.id from private.sv01_suggestions s where status='pending' and
     (p_before is null or (s.created_at,s.id)>(p_before,p_before_id))
     order by s.created_at,s.id limit 50) q),'[]'::jsonb);
end $$;
create function public.sv01_review(p_actor uuid,p_id uuid,p_decision text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s private.sv01_suggestions;
begin
 perform private.sv01_review_authorize(p_actor,true);
 if p_id is null or p_decision is null or p_decision not in('reviewed','dismissed') then
  raise exception 'Invalid suggestion decision' using errcode='22023';end if;
 select * into s from private.sv01_suggestions where id=p_id for update;
 if not found then raise exception 'Suggestion unavailable' using errcode='P0002';end if;
 -- Authority and suspension are checked after waiting for the actual receipt.
 perform private.sv01_review_authorize(p_actor,false);
 if s.status<> 'pending' then
  if s.status=p_decision then return private.sv01_receipt(s);end if;
  raise exception 'This suggestion has already been reviewed' using errcode='22023';
 end if;
 update private.sv01_suggestions set status=p_decision,reviewed_at=clock_timestamp(),reviewed_by=p_actor where id=p_id returning * into s;
 return private.sv01_receipt(s);
end $$;

revoke all on function private.sv01_receipt(private.sv01_suggestions),private.sv01_review_authorize(uuid,boolean)
 from public,anon,authenticated,service_role;
revoke all on function public.sv01_submit(uuid,uuid,text,text,text),public.sv01_list_own(uuid,timestamptz,uuid),public.sv01_get_own(uuid,uuid),
 public.sv01_review_queue(uuid,timestamptz,uuid),public.sv01_review(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.sv01_submit(uuid,uuid,text,text,text),public.sv01_list_own(uuid,timestamptz,uuid),public.sv01_get_own(uuid,uuid),
 public.sv01_review_queue(uuid,timestamptz,uuid),public.sv01_review(uuid,uuid,text) to authenticated;
-- Extend the existing account-erasure transaction at its sole canonical entry.
-- Use exactly the same actor lock as submission so an in-flight request either
-- commits before deletion or observes the missing profile after deletion.
create function private.sv01_erase_account(p_actor uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('d11:sv01:'||p_actor::text,0));
 delete from private.sv01_suggestions where actor=p_actor;
 update private.sv01_suggestions set reviewed_by=null where reviewed_by=p_actor;
end $$;
revoke all on function private.sv01_erase_account(uuid) from public,anon,authenticated,service_role;

-- CREATE OR REPLACE retains the already restricted service-role-only ACL.
-- Body is the exact current account-erasure implementation with one D11 call.
create or replace function public.vq_erase_account(p_account_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_key text := p_account_id::text; ids text[]; v_balance numeric; v_trails text[]; nobody constant uuid := '00000000-0000-0000-0000-000000000000';
begin
  if exists(select 1 from public.vq_admin_assignments a where a.auth_user_id = p_account_id and a.active) then
    raise exception 'An administrator account cannot be deleted here.' using errcode = '22023'; end if;
  ids := safety.id_forms(array[v_key]);
  -- D11 owns private suggestions and detached reviewer identity.
  perform private.sv01_erase_account(p_account_id);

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
commit;
