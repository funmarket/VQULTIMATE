-- Vibe Karma: anyone can leave VQ at a place; people who show up get some. Optional for everyone.
-- A gift of N (a multiple of 10): 70% waits for visitors, 20% goes to whoever shared the place, 10% is the app fee.
-- VQ only moves, it is never created. Unclaimed VQ returns after 30 days. Not applied to live.
alter table public.place_promotions
  add column kind text not null default 'promotion' check (kind in ('promotion','karma')),
  add column creator_share integer not null default 0 check (creator_share >= 0),
  add column fee integer not null default 0 check (fee >= 0),
  add column returned_vq integer not null default 0 check (returned_vq >= 0),
  add column expires_at timestamptz;
-- Gifts are read only through the functions below, so apps already released never mistake one for a promotion,
-- and nobody can see who sent what.
create policy "Karma pots are private" on public.place_promotions as restrictive for select using (kind = 'promotion');
create index place_promotions_karma_idx on public.place_promotions (place_id, created_at) where kind = 'karma' and status = 'active';
create index place_promotions_sender_idx on public.place_promotions (sponsor_user_id) where kind = 'karma';

create table public.karma_claims (
  pot_id uuid not null references public.place_promotions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  vq integer not null check (vq > 0),
  created_at timestamptz not null default now(),
  primary key (pot_id, user_id)
);
alter table public.karma_claims enable row level security;
revoke all on public.karma_claims from anon, authenticated;

-- Place totals shown as "promotion" must not include gifts.
create or replace function public.vq_place_stats(p_place_ids text[])
returns table(place_id text, reward integer, pool integer, confidence integer, confirmations bigint, checkins bigint)
language sql stable security definer set search_path = '' as $$
  select ids.id, promo.reward_per_checkin, promo.remaining_vq_pool,
    (select v.resulting_confidence from public.place_validations v where v.place_id = ids.id order by v.created_at desc limit 1),
    (select count(*) from public.place_validations v where v.place_id = ids.id),
    (select count(*) from public.place_checkins c where c.place_id = ids.id)
  from (select distinct unnest(p_place_ids[1:200]) as id) ids
  left join lateral (
    select p.reward_per_checkin, p.remaining_vq_pool from public.place_promotions p
    where p.place_id = ids.id and p.kind = 'promotion' and p.status = 'active' and p.remaining_vq_pool >= p.reward_per_checkin
    order by p.created_at desc limit 1) promo on true
$$;

-- Gives unclaimed VQ back to its sender. Safe to call at any time.
create function public.vq_return_expired_karma() returns void
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  for p in select id, sponsor_user_id, remaining_vq_pool, place_title from public.place_promotions
    where kind = 'karma' and status = 'active' and expires_at <= now() order by expires_at limit 50 for update skip locked
  loop
    begin
      update public.place_promotions set status = 'cancelled', returned_vq = remaining_vq_pool, remaining_vq_pool = 0, updated_at = now() where id = p.id;
      -- A sender who deleted the account has nowhere to get it back to.
      if p.remaining_vq_pool > 0 and exists(select 1 from auth.users u where u.id = p.sponsor_user_id) then
        insert into public.vq_accounts (user_id, available_balance) values (p.sponsor_user_id, p.remaining_vq_pool)
          on conflict (user_id) do update set available_balance = public.vq_accounts.available_balance + p.remaining_vq_pool, updated_at = now();
        insert into public.vq_transactions (idempotency_key, to_user_id, amount, type, description)
          values ('karma-return:'||p.id, p.sponsor_user_id, p.remaining_vq_pool, 'reward', 'Unclaimed Vibes returned from '||p.place_title);
      end if;
    exception when insufficient_privilege then null; -- left for the next caller who may write
    end;
  end loop;
end $$;

create function public.rpc_send_karma(p_place_id text, p_amount integer, p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid(); v_name text; v_by text; v_creator uuid; v_share int := 0; v_fee int; v_pot int; v_key text;
  v_uuid constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if v_uid is null then raise exception 'Sign in to send Karma' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 10 or p_amount > 100000 or p_amount % 10 <> 0 or coalesce(length(p_key), 0) not between 1 and 100 then
    return jsonb_build_object('success', false, 'error', 'amount'); end if;
  v_key := 'karma:'||v_uid||':'||p_key;
  perform pg_advisory_xact_lock(hashtextextended(v_key, 0));
  if exists(select 1 from public.vq_transactions where idempotency_key = v_key||':fee') then
    return jsonb_build_object('success', true, 'repeated', true); end if;
  select name, created_by into v_name, v_by from public.places where id::text = p_place_id and hidden_at is null;
  if v_name is null then return jsonb_build_object('success', false, 'error', 'gone'); end if;
  perform public.vq_return_expired_karma();

  if regexp_replace(coalesce(v_by,''), '^usr_', '') ~* v_uuid then v_creator := regexp_replace(v_by, '^usr_', '')::uuid;
  else select auth_user_id into v_creator from public.s00_test_identity_links where legacy_profile_id = v_by limit 1;
  end if;
  v_fee := p_amount / 10;
  -- The sharer's part joins the visitors when it is your own place, nobody's, or someone you cannot deal with.
  if v_creator is not null and v_creator <> v_uid and exists(select 1 from auth.users u where u.id = v_creator)
     and not safety.blocked_pair(v_uid::text, v_creator::text) then v_share := p_amount / 5; end if;
  v_pot := p_amount - v_fee - v_share;

  update public.vq_accounts set available_balance = available_balance - p_amount, updated_at = now()
    where user_id = v_uid and available_balance >= p_amount;
  if not found then return jsonb_build_object('success', false, 'error', 'balance'); end if;
  insert into public.vq_transactions (idempotency_key, from_user_id, amount, type, description)
    values (v_key||':fee', v_uid, v_fee, 'spend', 'Vibe Karma app fee'),
           (v_key||':pot', v_uid, v_pot, 'spend', 'Vibe Karma for visitors of '||v_name);
  if v_share > 0 then
    insert into public.vq_accounts (user_id, available_balance) values (v_creator, v_share)
      on conflict (user_id) do update set available_balance = public.vq_accounts.available_balance + v_share, updated_at = now();
    insert into public.vq_transactions (idempotency_key, from_user_id, to_user_id, amount, type, description)
      values (v_key||':share', v_uid, v_creator, v_share, 'tip', 'Vibe Karma for sharing '||v_name);
  end if;
  insert into public.place_promotions (place_id, place_title, sponsor_user_id, total_vq_funded, remaining_vq_pool, reward_per_checkin, kind, creator_share, fee, expires_at)
    values (p_place_id, v_name, v_uid, v_pot, v_pot, 10, 'karma', v_share, v_fee, now() + interval '30 days');
  return jsonb_build_object('success', true, 'to_visitors', v_pot, 'to_sharer', v_share, 'fee', v_fee);
end $$;

-- What is waiting at each place. Totals only.
create function public.vq_place_karma(p_place_ids text[]) returns table(place_id text, waiting integer, given integer)
language sql stable security definer set search_path = '' as $$
  select p.place_id, sum(p.remaining_vq_pool)::int, sum(p.total_vq_funded)::int from public.place_promotions p
  where p.place_id = any(p_place_ids[1:200]) and p.kind = 'karma' and p.status = 'active' and p.expires_at > now()
  group by p.place_id
$$;

-- Your own score: VQ you sent that reached another person. Kept from the gifts themselves, so it
-- survives other accounts being deleted. Not VQ: it cannot be spent, bought or moved.
create function public.rpc_my_karma() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sign in first.' using errcode = '42501'; end if;
  perform public.vq_return_expired_karma();
  return (select jsonb_build_object(
      'score', coalesce(sum(creator_share + total_vq_funded - remaining_vq_pool - returned_vq), 0),
      'waiting', coalesce(sum(remaining_vq_pool), 0))
    from public.place_promotions where sponsor_user_id = v_uid and kind = 'karma');
end $$;

create or replace function public.rpc_submit_checkin_and_validation(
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
  v_karma int := 0;
begin
  if v_uid is null then raise exception 'Sign in to check in' using errcode='42501'; end if;
  if p_verdict not in ('yes','no') or p_lat is null or p_lng is null then
    return jsonb_build_object('success',false,'error','A verdict and your location are required.');
  end if;
  select * into v_place from public.places where id::text = p_place_id and hidden_at is null;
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
      where place_id=p_place_id and kind='promotion' and status='active' and sponsor_user_id<>v_uid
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

  -- Vibe Karma: the oldest waiting gift from someone else, once per person and gift.
  perform public.vq_return_expired_karma();
  select p.* into v_promo from public.place_promotions p
    where p.place_id=p_place_id and p.kind='karma' and p.status='active' and p.expires_at > now() and p.sponsor_user_id<>v_uid
      and not exists(select 1 from public.karma_claims c where c.pot_id=p.id and c.user_id=v_uid)
    order by p.created_at limit 1 for update;
  if found then
    v_karma := least(v_promo.reward_per_checkin, v_promo.remaining_vq_pool);
    update public.place_promotions set remaining_vq_pool = remaining_vq_pool - v_karma,
      status = case when remaining_vq_pool - v_karma <= 0 then 'depleted' else 'active' end, updated_at = now() where id = v_promo.id;
    insert into public.karma_claims (pot_id,user_id,vq) values (v_promo.id, v_uid, v_karma);
    insert into public.vq_accounts (user_id, available_balance) values (v_uid, v_karma)
      on conflict (user_id) do update set available_balance = vq_accounts.available_balance + v_karma, updated_at = now();
    insert into public.vq_transactions (idempotency_key, to_user_id, amount, type, description)
      values ('karma-arrival:'||v_promo.id||':'||v_uid, v_uid, v_karma, 'reward', 'Your Vibes at '||v_place.name);
  end if;

  insert into public.place_validations (place_id,user_id,verdict,confidence_delta,resulting_confidence,vibe_tags,comment,distance_meters)
    values (p_place_id,v_uid,p_verdict,v_delta,v_conf,coalesce(p_vibe_tags,'{}'),p_comment,v_dist);
  insert into public.place_checkins (place_id,place_title,place_category,user_id,user_name,distance_meters,has_livecheck_receipt,receipt_photo_url,vq_rewarded)
    values (p_place_id,v_place.name,v_place.category,v_uid,
      (select display_name from public.profiles where id='usr_'||v_uid), v_dist, p_receipt_url is not null, p_receipt_url, v_paid + v_karma)
    returning id into v_checkin;

  return jsonb_build_object('success',true,'checkin_id',v_checkin,'distance_meters',v_dist,'vq_earned',v_paid + v_karma,'karma_earned',v_karma,
    'new_confidence',v_conf,'confidence_delta',v_delta,
    'confirmations_count',(select count(*) from public.place_validations where place_id=p_place_id));
end $$;

revoke all on function public.vq_return_expired_karma(), public.rpc_send_karma(text,integer,text), public.vq_place_karma(text[]), public.rpc_my_karma()
  from public, anon, authenticated;
grant execute on function public.vq_place_karma(text[]) to anon, authenticated;
grant execute on function public.rpc_send_karma(text,integer,text), public.rpc_my_karma() to authenticated;
do $$ begin
  if exists(select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('vq-return-karma', '17 * * * *', 'select public.vq_return_expired_karma()');
  end if;
end $$;
