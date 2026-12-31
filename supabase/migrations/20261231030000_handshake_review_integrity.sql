-- R03: additive server authority. Existing rows and historical deadlines are unchanged.
begin;
create function safety.r03_principal(p_id text) returns text language sql stable security definer set search_path='' as $$
 select case when count(distinct u.id)=1 then min(u.id::text) end from auth.users u
 where u.id::text=any(public.vq_ids_of(p_id))
$$;
revoke all on function safety.r03_principal(text) from public,anon,authenticated;
-- Compatible old direct clients still use the same table and RLS. The trigger owns new request timestamps.
create function safety.r03_handshake_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare a text; b text; t timestamptz; k bigint;
begin
 if auth.uid() is null then return new; end if;
 a:=safety.r03_principal(new.user_id); b:=safety.r03_principal(new.guardian_id);
 if tg_op='INSERT' then
   if a is null or b is null or a=b then raise exception 'Invalid Handshake participants' using errcode='42501'; end if;
   if a<>auth.uid()::text or new.status is distinct from 'pending' or new.action_type is distinct from 'handshake' then
     raise exception 'Invalid Handshake request' using errcode='42501';
   end if;
   perform safety.drift_pair_lock(a,b);
   if safety.blocked_pair(a,b) then raise exception 'You cannot contact this person.' using errcode='42501'; end if;
   new.user_id:=coalesce(public.vq_my_profile_id(),auth.uid()::text);
   -- Resolve UUID spelling while preserving a valid linked recipient identity.
   if new.guardian_id<>all(public.vq_ids_of(b)) then new.guardian_id:=b; end if;
   t:=clock_timestamp();new.issued_at:=t;new.expires_at:=t+interval '7 days';
 elsif new.status is distinct from old.status then
   if old.status is distinct from 'pending' or new.status not in ('active','declined') then
     raise exception 'Handshake decision is final' using errcode='42501';
   end if;
   if a is null or b is null or a=b then
     if new.status='declined' then return new;end if;
     raise exception 'Invalid Handshake participants' using errcode='42501';
   end if;
   -- Legacy UPDATE already holds a row lock. Never wait behind D21's pair-lock then row-lock order.
   k:=hashtextextended('drift:'||least(a,b)||':'||greatest(a,b),0);
   if not pg_try_advisory_xact_lock(k) then raise exception 'Handshake changed; retry' using errcode='40001'; end if;
   if new.status='active' and (b<>auth.uid()::text or safety.blocked_pair(a,b)
     or exists(select 1 from public.account_safety where auth_user_id=auth.uid() and suspended_until>clock_timestamp())) then
     raise exception 'Handshake unavailable' using errcode='42501';
   end if;
 end if;
 return new;
end $$;
revoke all on function safety.r03_handshake_guard() from public,anon,authenticated;
create trigger a_r03_handshake_guard before insert or update of status on public.handshakes
 for each row execute function safety.r03_handshake_guard();

-- D22 owns eligible accepted proof; no new deadline predicate. Preserve historical active proof.
create or replace function public.vq_accepted_handshake_for_review(p_guardian_id text) returns text
language sql stable security definer set search_path='' as $$
 select h.id from public.handshakes h
 where auth.uid() is not null and safety.r03_principal(p_guardian_id) is not null
 and safety.r03_principal(p_guardian_id)<>auth.uid()::text
 and not safety.blocked_pair(auth.uid()::text,safety.r03_principal(p_guardian_id))
 and h.status in ('active','accepted')
 and ((h.user_id=any(public.vq_my_ids()) and h.guardian_id=any(public.vq_ids_of(p_guardian_id)))
 or (h.guardian_id=any(public.vq_my_ids()) and h.user_id=any(public.vq_ids_of(p_guardian_id))))
 order by h.issued_at desc nulls last,h.id desc limit 1
$$;

create function public.rpc_handshake_pair(p_actor uuid,p_profile text,p_other text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r public.handshakes; p public.handshakes; me text[]; them text[]; s text; proof text;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() or not coalesce(p_profile=any(public.vq_my_ids()),false) then
   raise exception 'Account changed' using errcode='42501'; end if;
 me:=public.vq_my_ids(); them:=public.vq_ids_of(p_other);
 if safety.r03_principal(p_other) is null or safety.r03_principal(p_other)=auth.uid()::text then
   return jsonb_build_object('status','none','eligible',false); end if;
 select * into r from public.handshakes h
 where ((h.user_id=any(me) and h.guardian_id=any(them)) or (h.guardian_id=any(me) and h.user_id=any(them)))
 order by (h.status in ('active','accepted')) desc nulls last,(h.status='pending') desc nulls last,h.issued_at desc nulls last,h.id desc limit 1;
 select * into p from public.handshakes h where h.status='pending'
 and ((h.user_id=any(me) and h.guardian_id=any(them)) or (h.guardian_id=any(me) and h.user_id=any(them)))
 order by h.issued_at desc nulls last,h.id desc limit 1;
 s:=case when r.status in ('active','accepted') then 'accepted'
 when r.status='pending' then case when r.user_id=any(me) then 'pending_sent' else 'pending_received' end
 when r.status='declined' then 'declined' else 'none' end;
 proof:=public.vq_accepted_handshake_for_review(p_other);
 return jsonb_build_object('status',s,'eligible',proof is not null,'handshake',
 case when r.id is not null then to_jsonb(r)-'pending_pair_key' end,'pending',
 case when p.id is not null then to_jsonb(p)-'pending_pair_key' end);
end $$;

create function public.rpc_handshake_request(p_actor uuid,p_profile text,p_other text,p_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.handshakes; me text[]; them text[]; other text;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() or not coalesce(p_profile=any(public.vq_my_ids()),false) then
 raise exception 'Account changed' using errcode='42501'; end if;
 other:=safety.r03_principal(p_other);
 if other is null or other=auth.uid()::text or p_id is null or length(p_id)>128 then raise exception 'Invalid Handshake request' using errcode='42501'; end if;
 perform safety.drift_pair_lock(auth.uid()::text,other);
 if safety.blocked_pair(auth.uid()::text,other) then raise exception 'Handshake unavailable' using errcode='42501'; end if;
 me:=public.vq_my_ids();them:=public.vq_ids_of(other);
 select * into r from public.handshakes h where h.id=p_id;
 if found then
   if r.user_id=any(me) and r.guardian_id=any(them) then return to_jsonb(r)-'pending_pair_key';end if;
   raise exception 'Handshake request unavailable' using errcode='42501';
 end if;
 -- A retry after a lost response returns the same existing proof/request, never a second pending row.
 select * into r from public.handshakes h
 where h.status in ('pending','active','accepted') and
 ((h.user_id=any(me) and h.guardian_id=any(them)) or (h.guardian_id=any(me) and h.user_id=any(them)))
 order by (h.status in ('active','accepted')) desc,h.issued_at desc nulls last,h.id desc limit 1;
 if not found then
   insert into public.handshakes(id,user_id,guardian_id,action_type,status)
   values(p_id,p_profile,p_other,'handshake','pending') returning * into r;
 end if;
 return to_jsonb(r)-'pending_pair_key';
end $$;

create function public.rpc_handshake_decide(p_actor uuid,p_recipient text,p_id text,p_accept boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.handshakes; target text;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() or p_accept is null
 or not coalesce(p_recipient=any(public.vq_my_ids()),false) then raise exception 'Account changed' using errcode='42501';end if;
 select * into r from public.handshakes where id=p_id and guardian_id=p_recipient;
 if not found then return null; end if;
 perform safety.drift_pair_lock(safety.r03_principal(r.user_id),auth.uid()::text);
 select * into r from public.handshakes where id=p_id and guardian_id=p_recipient for update;
 if not found then return null;end if;
 target:=case when p_accept then 'active' else 'declined' end;
 if r.status=target or (p_accept and r.status='accepted') then return to_jsonb(r)-'pending_pair_key';end if;
 if r.status is distinct from 'pending' or safety.blocked_pair(r.user_id,r.guardian_id) then return null;end if;
 update public.handshakes set status=target where id=r.id returning * into r;
 return to_jsonb(r)-'pending_pair_key';
end $$;

create or replace function public.vq_stamp_guardian_review() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v public.profiles;
  v_handshake text;
  v_name text;
begin
  -- App roles must be signed in. Table owners and service jobs may keep or repair older rows.
  if auth.uid() is null then
    if current_user in ('anon', 'authenticated') then
      raise exception 'Sign in before submitting a review.' using errcode = '42501';
    end if;
    return new;
  end if;

  select * into v from public.profiles where id = public.vq_my_profile_id();
  if v.id is null then
    raise exception 'Create your profile first' using errcode = '42501';
  end if;

  if new.guardian_id is null or new.guardian_id = any(public.vq_my_ids()) then
    raise exception 'Guardians cannot review themselves.' using errcode = '42501';
  end if;

  -- Shared pair lock serializes review uniqueness and D21 blocking before lookup.
  if safety.r03_principal(new.guardian_id) is null then
    raise exception 'Guardian unavailable.' using errcode='42501';
  end if;
  perform safety.drift_pair_lock(auth.uid()::text,safety.r03_principal(new.guardian_id));
  -- Canonical block helper: either direction, resolved from the session, not NEW.user_id.
  if safety.blocked_pair(auth.uid()::text, new.guardian_id) then
    raise exception 'You cannot contact this person.' using errcode = '42501', hint = 'blocked';
  end if;

  v_handshake := public.vq_accepted_handshake_for_review(new.guardian_id);
  if v_handshake is null then
    raise exception 'Handshake required before reviews can be posted.' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.guardian_reviews r
    where (r.user_id = any(public.vq_my_ids()) or safety.r03_principal(r.user_id)=auth.uid()::text)
      and (
        r.handshake_id = v_handshake
        or r.guardian_id = any(public.vq_ids_of(new.guardian_id))
        or safety.r03_principal(r.guardian_id)=safety.r03_principal(new.guardian_id)
      )
  ) then
    raise exception 'You already reviewed this Guardian.' using errcode = '42501';
  end if;

  v_name := left(coalesce(nullif(trim(v.display_name), ''), nullif(trim(v.handle), ''), 'Explorer'), 80);
  new.user_id := v.id;
  new.user_name := v_name;
  new.user_avatar_url := v.photo_url;
  new.handshake_id := v_handshake;
  new.rating := greatest(1, least(5, coalesce(new.rating, 5)));
  new.comment := left(trim(coalesce(new.comment, '')), 111);
  if new.comment = '' then
    raise exception 'Review text cannot be empty.' using errcode = '42501';
  end if;
  if new.id is null or trim(new.id) = '' then
    new.id := 'rev_' || gen_random_uuid()::text;
  end if;
  return new;
end $$;


-- D19 owns the canonical review duplicate query; both direct legacy writes and new RPCs use the same stamp.
create function public.rpc_guardian_reviewed(p_actor uuid,p_profile text,p_guardian text) returns boolean
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() or not coalesce(p_profile=any(public.vq_my_ids()),false)
 then raise exception 'Account changed' using errcode='42501';end if;
 return exists(select 1 from public.guardian_reviews r where (r.user_id=any(public.vq_my_ids()) or safety.r03_principal(r.user_id)=auth.uid()::text)
 and (r.guardian_id=any(public.vq_ids_of(p_guardian)) or safety.r03_principal(r.guardian_id)=safety.r03_principal(p_guardian)));
end $$;
create function public.rpc_guardian_review_submit(p_actor uuid,p_profile text,p_guardian text,p_id text,p_rating integer,p_comment text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare r public.guardian_reviews;
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() or not coalesce(p_profile=any(public.vq_my_ids()),false)
 then raise exception 'Account changed' using errcode='42501';end if;
 insert into public.guardian_reviews(id,user_id,guardian_id,user_name,rating,comment)
 values(p_id,p_profile,p_guardian,'Explorer',p_rating,p_comment) returning * into r;
 return to_jsonb(r);
end $$;
revoke execute on function public.rpc_handshake_pair(uuid,text,text),public.rpc_handshake_request(uuid,text,text,text),
 public.rpc_handshake_decide(uuid,text,text,boolean),public.rpc_guardian_reviewed(uuid,text,text),public.rpc_guardian_review_submit(uuid,text,text,text,integer,text) from public,anon;
grant execute on function public.rpc_handshake_pair(uuid,text,text),public.rpc_handshake_request(uuid,text,text,text),
 public.rpc_handshake_decide(uuid,text,text,boolean),public.rpc_guardian_reviewed(uuid,text,text),public.rpc_guardian_review_submit(uuid,text,text,text,integer,text) to authenticated;
commit;
