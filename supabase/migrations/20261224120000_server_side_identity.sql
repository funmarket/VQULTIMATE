-- Check-in, promotion funding and RSVP: the server decides who you are, how far away you are
-- and what you are paid. Rewards only move VQ a sponsor already paid in; nothing is created.
-- Apply only with Product Owner approval. Old app builds stop working for these calls (most already fail).
begin;

drop function if exists public.rpc_submit_checkin_and_validation(text,text,text,uuid,text,text,text,numeric,text,numeric,boolean,text,text[],text);
drop function if exists public.rpc_fund_place_promotion(text,text,uuid,integer,integer);
drop function if exists public.rpc_toggle_meetup_rsvp(uuid,uuid);
drop function if exists public.rpc_toggle_vibe_flash_rsvp(uuid,uuid,text);
-- The hunt pool was never funded by anyone, so claiming it would create VQ.
drop function if exists public.rpc_claim_vibe_flash_hunt(uuid,uuid,numeric,text);

-- These rows decide payouts, so only the functions below may write them.
do $$ declare p record; begin
  for p in select tablename, policyname from pg_policies where schemaname='public' and cmd<>'SELECT'
    and tablename in ('place_promotions','place_checkins','place_validations')
  loop execute format('drop policy %I on public.%I', p.policyname, p.tablename); end loop;
end $$;

create function public.rpc_submit_checkin_and_validation(
  p_place_id text, p_lat double precision, p_lng double precision, p_verdict text,
  p_vibe_tags text[] default '{}', p_comment text default '', p_receipt_url text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_uid uuid := auth.uid();
  v_place public.places;
  v_dist numeric;
  v_delta int;
  v_conf int;
  v_promo public.place_promotions;
  v_paid int := 0;
  v_checkin uuid;
begin
  if v_uid is null then raise exception 'Sign in to check in' using errcode='42501'; end if;
  if p_verdict not in ('yes','no') or p_lat is null or p_lng is null then
    return jsonb_build_object('success',false,'error','A verdict and your location are required.');
  end if;
  select * into v_place from public.places where id::text = p_place_id;
  if not found then return jsonb_build_object('success',false,'error','This place is not in the catalogue yet.'); end if;
  v_dist := round(st_distance(v_place.location, st_setsrid(st_makepoint(p_lng,p_lat),4326)::geography)::numeric, 1);
  if v_dist is null or v_dist > 33 then
    return jsonb_build_object('success',false,'error','You need to be within 33 metres.','distance_meters',v_dist);
  end if;

  -- One check-in per person, place and 12 hours, also under a double tap.
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text||':'||p_place_id, 0));
  if exists(select 1 from public.place_checkins where user_id=v_uid and place_id=p_place_id
            and created_at > now() - interval '12 hours') then
    return jsonb_build_object('success',false,'error','You already checked in here in the last 12 hours.');
  end if;

  v_delta := case when p_verdict='yes' then 15 else -25 end;
  select resulting_confidence into v_conf from public.place_validations where place_id=p_place_id order by created_at desc limit 1;
  v_conf := greatest(10, least(100, coalesce(v_conf, round(coalesce(v_place.rating,4.0)*20)::int) + v_delta));

  -- shortcut: the phone reports its own position, so GPS can be faked; a sponsor loses at most one reward per account, place and 12h.
  select * into v_promo from public.place_promotions
      where place_id=p_place_id and status='active' and sponsor_user_id<>v_uid
        and reward_per_checkin>0 and remaining_vq_pool>=reward_per_checkin
      order by created_at limit 1 for update;
  if found then
      v_paid := v_promo.reward_per_checkin;
      update public.place_promotions set remaining_vq_pool = remaining_vq_pool - v_paid,
        status = case when remaining_vq_pool - v_paid < reward_per_checkin then 'depleted' else 'active' end,
        updated_at = now() where id = v_promo.id;
      insert into public.vq_accounts (user_id, available_balance) values (v_uid, v_paid)
        on conflict (user_id) do update set available_balance = vq_accounts.available_balance + v_paid, updated_at = now();
      insert into public.vq_transactions (idempotency_key, to_user_id, amount, type, description, metadata)
        values ('checkin:'||gen_random_uuid(), v_uid, v_paid, 'reward', 'Check-in reward at '||v_place.name,
                jsonb_build_object('promotion_id', v_promo.id));
  end if;

  insert into public.place_validations (place_id,user_id,verdict,confidence_delta,resulting_confidence,vibe_tags,comment,distance_meters)
    values (p_place_id,v_uid,p_verdict,v_delta,v_conf,coalesce(p_vibe_tags,'{}'),p_comment,v_dist);
  insert into public.place_checkins (place_id,place_title,place_category,user_id,user_name,distance_meters,has_livecheck_receipt,receipt_photo_url,vq_rewarded)
    values (p_place_id,v_place.name,v_place.category,v_uid,
      (select display_name from public.profiles where id='usr_'||v_uid), v_dist, p_receipt_url is not null, p_receipt_url, v_paid)
    returning id into v_checkin;

  return jsonb_build_object('success',true,'checkin_id',v_checkin,'distance_meters',v_dist,'vq_earned',v_paid,
    'new_confidence',v_conf,'confidence_delta',v_delta,
    'confirmations_count',(select count(*) from public.place_validations where place_id=p_place_id));
end $$;

create function public.rpc_fund_place_promotion(p_place_id text, p_vq_amount integer, p_reward_per_checkin integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v_name text; v_promo public.place_promotions;
begin
  if v_uid is null then raise exception 'Sign in to promote a place' using errcode='42501'; end if;
  if p_vq_amount is null or p_reward_per_checkin is null or p_reward_per_checkin <= 0 or p_vq_amount < p_reward_per_checkin then
    return jsonb_build_object('success',false,'error','Invalid promotion amount.');
  end if;
  select name into v_name from public.places where id::text = p_place_id;
  if v_name is null then return jsonb_build_object('success',false,'error','This place is not in the catalogue yet.'); end if;
  update public.vq_accounts set available_balance = available_balance - p_vq_amount, updated_at = now()
    where user_id = v_uid and available_balance >= p_vq_amount;
  if not found then return jsonb_build_object('success',false,'error','Not enough VQ in your Purse.'); end if;
  insert into public.vq_transactions (idempotency_key, from_user_id, amount, type, description)
    values ('promo:'||gen_random_uuid(), v_uid, p_vq_amount, 'spend', 'Promotion for '||v_name);
  insert into public.place_promotions (place_id,place_title,sponsor_user_id,total_vq_funded,remaining_vq_pool,reward_per_checkin)
    values (p_place_id,v_name,v_uid,p_vq_amount,p_vq_amount,p_reward_per_checkin) returning * into v_promo;
  return jsonb_build_object('success',true,'promotion',to_jsonb(v_promo));
end $$;

create function public.rpc_toggle_meetup_rsvp(p_meetup_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v public.place_meetups; v_ids uuid[]; v_in boolean;
begin
  if v_uid is null then raise exception 'Sign in to join' using errcode='42501'; end if;
  select * into v from public.place_meetups where id=p_meetup_id for update;
  if not found then return jsonb_build_object('success',false,'error','Meetup not found'); end if;
  v_in := v_uid = any(v.attendee_ids);
  if v_in then v_ids := array_remove(v.attendee_ids, v_uid);
  elsif cardinality(v.attendee_ids) >= v.max_capacity then
    return jsonb_build_object('success',false,'error','Meetup is at full capacity');
  else v_ids := array_append(v.attendee_ids, v_uid);
  end if;
  update public.place_meetups set attendee_ids=v_ids where id=p_meetup_id;
  return jsonb_build_object('success',true,'is_attending',not v_in,'attendee_count',cardinality(v_ids));
end $$;

create function public.rpc_toggle_vibe_flash_rsvp(p_flash_id uuid, p_mode text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_uid uuid := auth.uid(); v public.vibe_flash_events; v_int uuid[]; v_go uuid[]; v_status text := 'none';
begin
  if v_uid is null then raise exception 'Sign in to join' using errcode='42501'; end if;
  if p_mode not in ('going','interested') then return jsonb_build_object('success',false,'error','Unknown choice'); end if;
  select * into v from public.vibe_flash_events where id=p_flash_id for update;
  if not found then return jsonb_build_object('success',false,'error','Vibe flash not found'); end if;
  v_int := array_remove(v.interested_ids, v_uid);
  v_go := array_remove(v.going_ids, v_uid);
  if p_mode='going' and not v_uid = any(v.going_ids) then
    if cardinality(v_go) >= v.max_capacity then return jsonb_build_object('success',false,'error','Vibe flash is at full capacity'); end if;
    v_go := array_append(v_go, v_uid); v_status := 'going';
  elsif p_mode='interested' and not v_uid = any(v.interested_ids) then
    v_int := array_append(v_int, v_uid); v_status := 'interested';
  end if;
  update public.vibe_flash_events set interested_ids=v_int, going_ids=v_go where id=p_flash_id;
  return jsonb_build_object('success',true,'status',v_status,'going_count',cardinality(v_go),'interested_count',cardinality(v_int));
end $$;

revoke execute on function public.rpc_submit_checkin_and_validation(text,double precision,double precision,text,text[],text,text),
  public.rpc_fund_place_promotion(text,integer,integer), public.rpc_toggle_meetup_rsvp(uuid),
  public.rpc_toggle_vibe_flash_rsvp(uuid,text) from public, anon;
grant execute on function public.rpc_submit_checkin_and_validation(text,double precision,double precision,text,text[],text,text),
  public.rpc_fund_place_promotion(text,integer,integer), public.rpc_toggle_meetup_rsvp(uuid),
  public.rpc_toggle_vibe_flash_rsvp(uuid,text) to authenticated;

commit;
