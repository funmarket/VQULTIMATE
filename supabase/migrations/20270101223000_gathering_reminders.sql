-- G02: D23 owns opt-ins and in-app reminders; D10/D11 continue to own schedules and attendance.
begin;
create table private.g02_reminders(
 id uuid primary key default gen_random_uuid(),
 actor uuid not null references auth.users(id) on delete cascade,
 activity_id uuid references public.place_meetups(id) on delete cascade,
 event_id uuid references public.flash_events(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 check((activity_id is null) <> (event_id is null))
);
create unique index g02_activity_opt_in on private.g02_reminders(activity_id,actor) where activity_id is not null;
create unique index g02_event_opt_in on private.g02_reminders(event_id,actor) where event_id is not null;
create index g02_reminder_actor on private.g02_reminders(actor);
alter table private.g02_reminders enable row level security;
revoke all on private.g02_reminders from public,anon,authenticated,service_role;

-- Narrow schedule ports for D10 and D11. Never depend on auth.uid() when a cron
-- job is the caller. Interactive D23 entry points bind actor to auth.uid().
-- Pair -> gathering -> venue -> safety rows; final time is actual wall-clock time.
create function private.g02_recipient_available(p_actor uuid,p_owner uuid,p_lock boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_lock then
  perform 1 from public.account_safety where auth_user_id in(p_actor,p_owner) order by auth_user_id for share;
 end if;
 return not safety.blocked_pair(p_actor::text,p_owner::text)
 and not exists(select 1 from public.account_safety where auth_user_id in(p_actor,p_owner) and suspended_until>clock_timestamp())
 and exists(select 1 from public.profiles where id=any(public.vq_ids_of(p_actor::text)));
end $$;
create function private.d10_reminder_start(p_actor uuid,p_id uuid,p_lock boolean)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare m public.place_meetups; host uuid;
begin
 if p_actor is null then return null;end if;
 if p_lock then
  select host_user_id into host from public.place_meetups where id=p_id;
  if not found then return null;end if;
  if host<>p_actor then perform safety.drift_pair_lock(host::text,p_actor::text);end if;
  select * into m from public.place_meetups where id=p_id for share;
 else select * into m from public.place_meetups where id=p_id;end if;
 if not found or m.cancelled_at is not null or not coalesce(p_actor=any(m.attendee_ids),false) then return null;end if;
 if p_lock then perform 1 from public.places where id::text=m.place_id and hidden_at is null for share;
 else perform 1 from public.places where id::text=m.place_id and hidden_at is null;end if;
 if not found or not private.g02_recipient_available(p_actor,m.host_user_id,p_lock) or m.starts_at<=clock_timestamp() then return null;end if;
 return m.starts_at;
end $$;
create function private.d11_reminder_start(p_actor uuid,p_id uuid,p_lock boolean)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare e public.flash_events; creator uuid;
begin
 if p_actor is null then return null;end if;
 if p_lock then
  select created_by into creator from public.flash_events where id=p_id and kind='official';
  if not found then return null;end if;
  if creator<>p_actor then perform safety.drift_pair_lock(creator::text,p_actor::text);end if;
  select * into e from public.flash_events where id=p_id and kind='official' for share;
 else select * into e from public.flash_events where id=p_id and kind='official';end if;
 if not found or e.cancelled_at is not null or e.hidden_at is not null or
  not exists(select 1 from public.flash_event_rsvps where event_id=p_id and user_id=p_actor) then return null;end if;
 if p_lock then perform 1 from public.places where id::text=e.place_id and hidden_at is null for share;
 else perform 1 from public.places where id::text=e.place_id and hidden_at is null;end if;
 if not found or not private.g02_recipient_available(p_actor,e.created_by,p_lock) or e.starts_at<=clock_timestamp() then return null;end if;
 return e.starts_at;
end $$;
create function private.g02_start(p_actor uuid,p_kind text,p_id uuid,p_lock boolean)
returns timestamptz language plpgsql security definer set search_path='' as $$
begin
 if p_kind='activity' then return private.d10_reminder_start(p_actor,p_id,p_lock);
 elsif p_kind='event' then return private.d11_reminder_start(p_actor,p_id,p_lock);
 else raise exception 'Unknown gathering' using errcode='22023';end if;
end $$;

create function public.g02_get_reminder(p_actor uuid,p_kind text,p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare enabled boolean; eligible boolean;
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 if p_kind is null or p_kind not in('activity','event') or p_id is null then raise exception 'Unknown gathering' using errcode='22023';end if;
 eligible:=private.g02_start(p_actor,p_kind,p_id,false) is not null;
 select exists(select 1 from private.g02_reminders r where actor=p_actor and (case when p_kind='activity' then activity_id=p_id else event_id=p_id end)) into enabled;
 return jsonb_build_object('enabled',enabled,'eligible',eligible);
end $$;
create function public.g02_set_reminder(p_actor uuid,p_kind text,p_id uuid,p_enabled boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 if p_kind is null or p_kind not in('activity','event') or p_id is null or p_enabled is null then raise exception 'Invalid reminder preference' using errcode='22023';end if;
 if p_enabled then
  if private.g02_start(p_actor,p_kind,p_id,true) is null then raise exception 'Join an upcoming gathering before setting a reminder' using errcode='42501';end if;
  insert into private.g02_reminders(actor,activity_id,event_id)
   values(p_actor,case when p_kind='activity' then p_id end,case when p_kind='event' then p_id end) on conflict do nothing;
 else
  -- Withdrawal is permitted even after a leave, block or cancellation.
  delete from private.g02_reminders where actor=p_actor and (case when p_kind='activity' then activity_id=p_id else event_id=p_id end);
 end if;
 return public.g02_get_reminder(p_actor,p_kind,p_id);
end $$;
revoke all on function public.g02_get_reminder(uuid,text,uuid),public.g02_set_reminder(uuid,text,uuid,boolean) from public,anon,authenticated;
grant execute on function public.g02_get_reminder(uuid,text,uuid),public.g02_set_reminder(uuid,text,uuid,boolean) to authenticated;

-- Remove opt-ins when the canonical attendance or cancellation state is changed.
-- Rejoining deliberately does not restore the old preference.
create function private.g02_activity_departure() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from private.g02_reminders where activity_id=new.id and
  (new.cancelled_at is not null or actor<>all(new.attendee_ids));
 return null;
end $$;
create trigger g02_activity_departure after update of attendee_ids,cancelled_at on public.place_meetups
 for each row execute function private.g02_activity_departure();
create function private.g02_event_departure() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from private.g02_reminders where event_id=old.event_id and actor=old.user_id;
 return null;
end $$;
create trigger g02_event_departure after delete on public.flash_event_rsvps for each row execute function private.g02_event_departure();
create function private.g02_event_closed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.cancelled_at is not null or new.hidden_at is not null then delete from private.g02_reminders where event_id=new.id;end if;
 return null;
end $$;
create trigger g02_event_closed after update of cancelled_at,hidden_at on public.flash_events for each row execute function private.g02_event_closed();

-- Stable ID keyed by actual scheduled occurrence. The D23 notification PK is the
-- deduplication record; no second delivered-history table or copied schedule.
create function private.g02_notification_id(p_actor uuid,p_kind text,p_id uuid,p_start timestamptz)
returns text language sql immutable strict set search_path='' as $$
 select 'g02:'||p_actor||':'||p_kind||':'||p_id||':'||extract(epoch from p_start)::text
$$;
-- Only one runner per transaction. Bounded canonical indexed due ranges
-- (a01_active_activities and e01_official_schedule); preference index by gathering.
-- Contended owner/pair/preference rows retry later, not after the saved start.
create function private.g02_deliver_reminders() returns integer
language plpgsql security definer set search_path='' set lock_timeout='100ms' as $$
declare candidate record; v_now timestamptz:=clock_timestamp(); v_start timestamptz; v_id text; sent integer:=0; changed integer;
begin
 if not pg_try_advisory_xact_lock(hashtextextended('d23:g02:delivery',0)) then return 0;end if;
 for candidate in
  select * from (
   select r.id as pref,r.actor,'activity'::text as kind,m.id as target,m.starts_at
   from public.place_meetups m join private.g02_reminders r on r.activity_id=m.id
   where m.cancelled_at is null and m.starts_at>v_now and m.starts_at<=v_now+interval '60 minutes'
   and not exists(select 1 from public.notifications n where n.id=private.g02_notification_id(r.actor,'activity',m.id,m.starts_at))
   union all
   select r.id,r.actor,'event'::text,e.id,e.starts_at
   from public.flash_events e join private.g02_reminders r on r.event_id=e.id
   where e.kind='official' and e.cancelled_at is null and e.hidden_at is null and e.starts_at>v_now and e.starts_at<=v_now+interval '60 minutes'
   and not exists(select 1 from public.notifications n where n.id=private.g02_notification_id(r.actor,'event',e.id,e.starts_at))
  ) due order by starts_at,kind,target,actor limit 100
 loop
  begin
   v_start:=private.g02_start(candidate.actor,candidate.kind,candidate.target,true);
   -- Owner ports may wait for the pair/rows. Confirm the opt-in still exists;
   -- no locks on prefs before the owner locks, including during opt-in.
   perform 1 from private.g02_reminders where id=candidate.pref for update;
   if not found then continue;end if;
   if v_start is null then
    -- An ineligible candidate cannot starve later eligible notifications.
    delete from private.g02_reminders where id=candidate.pref;
    continue;
   end if;
   v_now:=clock_timestamp();
   if v_start<=v_now or v_start>v_now+interval '60 minutes' then continue;end if;
   v_id:=private.g02_notification_id(candidate.actor,candidate.kind,candidate.target,v_start);
   insert into public.notifications(id,user_id,title,message,type,read,action_label,action_url)
   values(v_id,candidate.actor::text,
    case when candidate.kind='activity' then 'Activity starts soon' else 'Event starts soon' end,
    'Your gathering starts within 60 minutes. Open its details for the latest information.',
    'system',false,case when candidate.kind='activity' then 'View activity' else 'View event' end,
    candidate.kind||':'||candidate.target)
   on conflict(id) do nothing;
   get diagnostics changed=row_count;
   sent:=sent+changed;
  exception when lock_not_available then
   -- Subtransaction releases its attempted locks; the next run retries if still due.
   null;
  end;
 end loop;
 return sent;
end $$;
-- Avoid leaving a reminder notification if account erasure and a due runner
-- overlapped before the auth record was removed. Preference FK handles opt-ins.
create function private.g02_remove_account_notifications() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from private.g02_reminders where actor=old.id;
 delete from public.notifications where user_id=old.id::text and id like 'g02:%';
 return old;
end $$;
create trigger g02_account_cleanup before delete on auth.users for each row execute function private.g02_remove_account_notifications();
revoke all on function private.g02_recipient_available(uuid,uuid,boolean),private.d10_reminder_start(uuid,uuid,boolean),private.d11_reminder_start(uuid,uuid,boolean),
 private.g02_start(uuid,text,uuid,boolean),private.g02_activity_departure(),private.g02_event_departure(),private.g02_event_closed(),
 private.g02_notification_id(uuid,text,uuid,timestamptz),private.g02_deliver_reminders(),private.g02_remove_account_notifications()
 from public,anon,authenticated,service_role;
commit;
