-- R05 / B06: D17 owns one pending unordered pair and one saved mutual Vibe.
-- Additive compatibility: legacy direct create and two-argument answer remain protected.
-- No historical request, decision, direction, reason, timestamp or Vibe is deleted or rewritten.
begin;
create function safety.d17_pair_key(p_a text,p_b text) returns text
language plpgsql stable security definer set search_path='' as $$
declare a text:=coalesce(safety.r03_principal(p_a),safety.key(p_a));
        b text:=coalesce(safety.r03_principal(p_b),safety.key(p_b));
begin
 if a ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then a:=a::uuid::text;end if;
 if b ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then b:=b::uuid::text;end if;
 if a is null or b is null or a='' or b='' or a=b then
   raise exception 'A connection requires two different people' using errcode='23514';
 end if;
 return encode(sha256(convert_to(jsonb_build_array(least(a,b),greatest(a,b))::text,'UTF8')),'hex');
end $$;
revoke all on function safety.d17_pair_key(text,text) from public,anon,authenticated;

-- Only opaque fingerprints are stored; no raw canonical IDs in the new columns.
-- Exclusive DDL locks cover the backfill. A collision aborts the entire migration.
alter table public.connection_pulls add column pending_pair_key text;
alter table public.confirmed_vibes add column pair_key text;
update public.connection_pulls set pending_pair_key=safety.d17_pair_key(sender_id,recipient_id) where status='pending';
update public.confirmed_vibes set pair_key=safety.d17_pair_key(user_1_id,user_2_id);
do $$ begin
 if exists(select 1 from public.connection_pulls where status='pending' group by pending_pair_key having count(*)>1) then
   raise exception 'R05: existing duplicate pending Pull pairs require owner resolution; no history changed';
 end if;
 if exists(select 1 from public.confirmed_vibes group by pair_key having count(*)>1) then
   raise exception 'R05: existing duplicate confirmed Vibe pairs require owner resolution; no history changed';
 end if;
end $$;
alter table public.connection_pulls add constraint d17_pending_pair_required
 check ((status='pending' and pending_pair_key is not null) or (status<>'pending' and pending_pair_key is null));
alter table public.confirmed_vibes alter column pair_key set not null;
create unique index d17_one_pending_pair on public.connection_pulls(pending_pair_key) where status='pending';
create unique index d17_one_confirmed_pair on public.confirmed_vibes(pair_key);
drop index public.connection_pulls_pending_unique;
drop index public.confirmed_vibes_unordered_pair;

-- The shared pair lock is the same one already taken by D21 Block and mutual Drift reveal.
-- Identity forms are resolved at the time of the command, not from a client-issued key.
create function safety.d17_existing_vibe(p_a text,p_b text) returns text
language sql stable security definer set search_path='' as $$
 select id from public.confirmed_vibes
 where (user_1_id=any(public.vq_ids_of(p_a)) and user_2_id=any(public.vq_ids_of(p_b)))
    or (user_2_id=any(public.vq_ids_of(p_a)) and user_1_id=any(public.vq_ids_of(p_b)))
 order by unlocked_at,id limit 1
$$;
create function safety.d17_existing_pull(p_a text,p_b text) returns public.connection_pulls
language sql stable security definer set search_path='' as $$
 select r.* from public.connection_pulls r
 where (sender_id=any(public.vq_ids_of(p_a)) and recipient_id=any(public.vq_ids_of(p_b)))
    or (recipient_id=any(public.vq_ids_of(p_a)) and sender_id=any(public.vq_ids_of(p_b)))
 order by (status='pending') desc,(status='accepted') desc,created_at desc,id desc limit 1
$$;
create function safety.d17_check_actor(p_profile text,p_peer text) returns text
language plpgsql security definer set search_path='' as $$
declare a text:=auth.uid()::text; b text:=safety.r03_principal(p_peer);
begin
 if a is null or not coalesce(p_profile=any(public.vq_my_ids()),false) or b is null or a=b then
   raise exception 'Invalid Pull participants' using errcode='42501';
 end if;
 perform safety.drift_pair_lock(a,b);
 if safety.blocked_pair(a,b) or exists(select 1 from public.account_safety
     where auth_user_id=auth.uid() and suspended_until>clock_timestamp()) then
   raise exception 'This connection is unavailable' using errcode='42501';
 end if;
 return b;
end $$;
revoke all on function safety.d17_existing_vibe(text,text),safety.d17_existing_pull(text,text),
 safety.d17_check_actor(text,text) from public,anon,authenticated;

create function safety.d17_stamp_pull() returns trigger
language plpgsql security definer set search_path='' as $$
declare a text; b text; existing public.connection_pulls;
begin
 if tg_op='UPDATE' then
   -- Only the server/D21/account-deletion path can change status. Never restamp a final decision into pending.
   if new.sender_id is distinct from old.sender_id or new.recipient_id is distinct from old.recipient_id then
     raise exception 'Pull participants are immutable' using errcode='42501';
   end if;
   if new.status is distinct from old.status and
      (old.status<>'pending' or new.status not in ('accepted','passed','cancelled')) then
     raise exception 'This Pull was already answered' using errcode='42501';
   end if;
   new.pending_pair_key:=case when new.status='pending' then old.pending_pair_key else null end;
   return new;
 end if;
 if auth.uid() is not null then
   if new.status is distinct from 'pending' then raise exception 'Invalid Pull request' using errcode='42501';end if;
   b:=safety.d17_check_actor(new.sender_id,new.recipient_id);a:=auth.uid()::text;
   -- Preserve a real stored profile ID; resolve an equivalent raw ID only when needed.
   if not exists(select 1 from public.profiles where id=new.sender_id) then
     new.sender_id:=public.vq_my_profile_id();
   end if;
   if not exists(select 1 from public.profiles where id=new.recipient_id) then
     select id into new.recipient_id from public.profiles where id=any(public.vq_ids_of(b)) order by id limit 1;
   end if;
   if new.sender_id is null or new.recipient_id is null then raise exception 'Profile unavailable' using errcode='42501';end if;
   existing:=safety.d17_existing_pull(a,b);
   -- Preserve the existing client rule: previous requests, including Pass, are not silently re-opened.
   if existing.id is not null or safety.d17_existing_vibe(a,b) is not null then
     raise exception 'A connection Pull already exists' using errcode='23505';
   end if;
   new.created_at:=clock_timestamp();new.updated_at:=new.created_at;
 end if;
 new.pending_pair_key:=case when new.status='pending' then safety.d17_pair_key(new.sender_id,new.recipient_id) else null end;
 return new;
end $$;
create trigger a_d17_stamp_pull before insert or update of sender_id,recipient_id,status,pending_pair_key
 on public.connection_pulls for each row execute function safety.d17_stamp_pull();

create function safety.d17_stamp_vibe() returns trigger
language plpgsql security definer set search_path='' as $$
declare a text:=coalesce(safety.r03_principal(new.user_1_id),safety.key(new.user_1_id));
        b text:=coalesce(safety.r03_principal(new.user_2_id),safety.key(new.user_2_id));
begin
 if tg_op='UPDATE' then
   if new.user_1_id is distinct from old.user_1_id or new.user_2_id is distinct from old.user_2_id then
     raise exception 'Vibe participants are immutable' using errcode='42501';end if;
   new.pair_key:=old.pair_key;return new;
 end if;
 new.pair_key:=safety.d17_pair_key(new.user_1_id,new.user_2_id);
 perform safety.drift_pair_lock(a,b);
 if safety.blocked_pair(a,b) then raise exception 'Connection unavailable' using errcode='42501';end if;
 -- D15's released reveal writer uses ON CONFLICT DO NOTHING. The canonical index
 -- defends it as well as Pull acceptance; linked profile variants reuse the saved Vibe.
 if safety.d17_existing_vibe(a,b) is not null then return null;end if;
 return new;
end $$;
create trigger z_d17_stamp_vibe before insert or update of user_1_id,user_2_id,pair_key
 on public.confirmed_vibes for each row execute function safety.d17_stamp_vibe();
revoke all on function safety.d17_stamp_pull(),safety.d17_stamp_vibe() from public,anon,authenticated;

-- A repeat outgoing request returns its actual existing row; a reciprocal send is not consent.
create function public.rpc_send_connection_pull(p_sender text,p_recipient text,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a text:=auth.uid()::text; b text; r public.connection_pulls;
begin
 b:=safety.d17_check_actor(p_sender,p_recipient);
 if safety.d17_existing_vibe(a,b) is not null then
   return jsonb_build_object('success',false,'error','You already have a confirmed Vibe.');
 end if;
 r:=safety.d17_existing_pull(a,b);
 if r.id is not null then
   if r.status='pending' and r.sender_id=any(public.vq_my_ids()) then
     return jsonb_build_object('success',true,'pull',to_jsonb(r)-'pending_pair_key');
   end if;
   return jsonb_build_object('success',false,'error',case when r.status='pending' then
     'This person has already sent you a Pull. Review it in Pulls.' else 'This connection Pull has already been answered.' end);
 end if;
 insert into public.connection_pulls(sender_id,recipient_id,reason)
 values(p_sender,p_recipient,p_reason) returning * into r;
 return jsonb_build_object('success',true,'pull',to_jsonb(r)-'pending_pair_key');
end $$;

-- The recipient is resolved before acquiring pair then row lock (Block uses the same order).
-- The old void RPC delegates to this same writer, so a previous web build stays safe.
create function safety.d17_decide(p_pull_id text,p_accept boolean,p_recipient text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.connection_pulls; a text:=auth.uid()::text; b text; decision text; v_id text;
begin
 if a is null or p_accept is null or not coalesce(p_recipient=any(public.vq_my_ids()),false) then
   raise exception 'Invalid Pull decision' using errcode='42501';end if;
 select * into r from public.connection_pulls where id=p_pull_id and recipient_id=any(public.vq_my_ids());
 if not found then raise exception 'This Pull was not found.' using errcode='P0002';end if;
 b:=safety.d17_check_actor(p_recipient,r.sender_id);
 select * into r from public.connection_pulls where id=p_pull_id and recipient_id=any(public.vq_my_ids()) for update;
 if not found then raise exception 'This Pull was not found.' using errcode='P0002';end if;
 decision:=case when p_accept then 'accepted' else 'passed' end;
 if r.status<>decision and r.status<>'pending' then raise exception 'This Pull was already answered.' using errcode='P0001';end if;
 if p_accept then
   v_id:=safety.d17_existing_vibe(a,b);
   if v_id is null and r.status='pending' then
     insert into public.confirmed_vibes(user_1_id,user_2_id,origin_pull_id)
     values(r.sender_id,r.recipient_id,r.id) on conflict do nothing;
     v_id:=safety.d17_existing_vibe(a,b);
   end if;
   if v_id is null then raise exception 'Confirmed Vibe unavailable' using errcode='P0001';end if;
 end if;
 if r.status='pending' then
   update public.connection_pulls set status=decision,updated_at=clock_timestamp() where id=r.id returning * into r;
 end if;
 return jsonb_build_object('success',true,'pull',to_jsonb(r)-'pending_pair_key','vibeId',v_id);
end $$;
revoke all on function safety.d17_decide(text,boolean,text) from public,anon,authenticated;
create or replace function public.rpc_respond_connection_pull(p_pull_id text,p_accept boolean)
returns void language plpgsql security definer set search_path='' as $$
begin perform safety.d17_decide(p_pull_id,p_accept,coalesce(public.vq_my_profile_id(),auth.uid()::text));end $$;
create function public.rpc_respond_connection_pull(p_pull_id text,p_accept boolean,p_recipient text)
returns jsonb language sql security definer set search_path='' as $$
 select safety.d17_decide(p_pull_id,p_accept,p_recipient)
$$;

create function public.rpc_matching_pair(p_profile text,p_other text) returns text
language plpgsql stable security definer set search_path='' as $$
declare a text:=auth.uid()::text; b text:=safety.r03_principal(p_other); r public.connection_pulls;
begin
 if a is null or not coalesce(p_profile=any(public.vq_my_ids()),false) then raise exception 'Account changed' using errcode='42501';end if;
 if b is null or a=b or safety.blocked_pair(a,b) then return 'unavailable';end if;
 if safety.d17_existing_vibe(a,b) is not null then return 'confirmed';end if;
 r:=safety.d17_existing_pull(a,b);
 if r.id is null then return 'none';end if;
 if r.status='pending' then return case when r.sender_id=any(public.vq_my_ids()) then 'pending_sent' else 'pending_received' end;end if;
 return r.status;
end $$;

-- Server-owned linked-identity readback with only public profile details and no pair keys.
create function public.rpc_matching_snapshot(p_profile text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare mine text[]:=public.vq_my_ids(); pending jsonb; vibes jsonb;
begin
 if auth.uid() is null or not coalesce(p_profile=any(mine),false) then raise exception 'Account changed' using errcode='42501';end if;
 select coalesce(jsonb_agg((to_jsonb(r)-'pending_pair_key')||jsonb_build_object('sender_profile',
   jsonb_build_object('username',p.handle,'full_name',p.display_name,'avatar_url',p.photo_url)) order by r.created_at desc,r.id desc),'[]'::jsonb)
 into pending from (select * from public.connection_pulls where recipient_id=any(mine) and status='pending'
   and not safety.blocked_pair(sender_id,recipient_id) order by created_at desc,id desc limit 50) r
 join public.profiles p on p.id=r.sender_id;
 select coalesce(jsonb_agg((to_jsonb(r)-'pair_key'-'partner_id')||jsonb_build_object('partner_id',r.partner_id,'partner_profile',
   jsonb_build_object('id',p.id,'username',p.handle,'full_name',p.display_name,'avatar_url',p.photo_url)) order by r.unlocked_at desc,r.id desc),'[]'::jsonb)
 into vibes from (select *,case when user_1_id=any(mine) then user_2_id else user_1_id end partner_id
   from public.confirmed_vibes where (user_1_id=any(mine) or user_2_id=any(mine))
   and not safety.blocked_pair(user_1_id,user_2_id) order by unlocked_at desc,id desc limit 200) r
 join public.profiles p on p.id=r.partner_id;
 return jsonb_build_object('pending',pending,'vibes',vibes);
end $$;
revoke all on function public.rpc_send_connection_pull(text,text,text),public.rpc_respond_connection_pull(text,boolean,text),
 public.rpc_matching_pair(text,text),public.rpc_matching_snapshot(text) from public,anon,authenticated;
grant execute on function public.rpc_send_connection_pull(text,text,text),public.rpc_respond_connection_pull(text,boolean,text),
 public.rpc_matching_pair(text,text),public.rpc_matching_snapshot(text) to authenticated;
commit;
