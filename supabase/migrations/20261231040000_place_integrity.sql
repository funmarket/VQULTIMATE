-- R04: serialize the existing D05 writer without changing deployed promotion/Karma policy.
begin;
alter table public.place_validations add column validation_order bigint;
create sequence private.vq_validation_order_seq;
revoke all on sequence private.vq_validation_order_seq from public,anon,authenticated;
create index place_validations_serial_latest_idx on public.place_validations(place_id,validation_order desc nulls last,created_at desc,id desc);

-- Only new authenticated observations receive a serialization ordinal; legacy history stays intact.
create function private.vq_stamp_validation_order() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null then
   -- The public command already holds this lock. This also protects legitimate alternate server inserts.
   perform 1 from public.places where id::text=new.place_id and hidden_at is null for update;
   if not found then raise exception 'This place is not available.' using errcode='22023';end if;
   new.validation_order:=nextval('private.vq_validation_order_seq'::regclass);
   new.created_at:=clock_timestamp();
 end if;
 return new;
end $$;
create trigger a_vq_stamp_validation_order before insert on public.place_validations for each row execute function private.vq_stamp_validation_order();
create function private.vq_stamp_checkin_time() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null then new.created_at:=clock_timestamp();end if;
 return new;
end $$;
create trigger a_vq_stamp_checkin_time before insert on public.place_checkins for each row execute function private.vq_stamp_checkin_time();
revoke all on function private.vq_stamp_validation_order(),private.vq_stamp_checkin_time() from public,anon,authenticated;

-- Move the currently installed canonical writer behind one guarded public command.
-- Both known variants contain the same confidence read and cooldown. Rewrite only those two exact clauses,
-- leaving the installed payout branch untouched (the hosted schema has no Karma objects).
alter function public.rpc_submit_checkin_and_validation(text,double precision,double precision,text,text[],text,text) set schema private;
revoke all on function private.rpc_submit_checkin_and_validation(text,double precision,double precision,text,text[],text,text) from public,anon,authenticated;
do $migration$
declare body text; next_body text;
begin
 select pg_get_functiondef('private.rpc_submit_checkin_and_validation(text,double precision,double precision,text,text[],text,text)'::regprocedure) into body;
 if strpos(body,'order by created_at desc limit 1;')=0 or strpos(body,'created_at > now() - interval ''12 hours''')=0 then
   raise exception 'Unrecognized validation writer definition';end if;
 next_body:=replace(body,'order by created_at desc limit 1;','order by validation_order desc nulls last, created_at desc, id desc limit 1;');
 next_body:=replace(next_body,'created_at > now() - interval ''12 hours''','created_at > clock_timestamp() - interval ''12 hours''');
 execute next_body;
end $migration$;

create function public.rpc_submit_checkin_and_validation(
 p_place_id text,p_lat double precision,p_lng double precision,p_verdict text,
 p_vibe_tags text[] default '{}',p_comment text default '',p_receipt_url text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.places; previous integer; saved jsonb;
begin
 if auth.uid() is null then raise exception 'Sign in to check in' using errcode='42501';end if;
 if p_verdict is null or p_verdict not in ('yes','no') or p_lat is null or p_lng is null
 or not (p_lat between -90 and 90) or not (p_lng between -180 and 180) then
 return jsonb_build_object('success',false,'error','A verdict and your location are required.');end if;
 -- Place -> person/place cooldown -> existing promotion pot -> wallet. Moderation and ratings use this place row.
 select * into v from public.places where id::text=p_place_id and hidden_at is null for update;
 if not found then return jsonb_build_object('success',false,'error','This place is not available.');end if;
 select resulting_confidence into previous from public.place_validations where place_id=p_place_id
 order by validation_order desc nulls last,created_at desc,id desc limit 1;
 previous:=coalesce(previous,round(coalesce(v.rating,4.0)*20)::integer);
 saved:=private.rpc_submit_checkin_and_validation(p_place_id,p_lat,p_lng,p_verdict,p_vibe_tags,p_comment,p_receipt_url);
 if (saved->>'success')::boolean then
   saved:=saved||jsonb_build_object('applied_confidence_delta',(saved->>'new_confidence')::integer-previous);
 end if;
 return saved;
end $$;

-- The new client must bind consent and GPS acquisition to the same authenticated actor.
-- Existing clients retain the seven-argument entry point, which delegates to the identical writer.
create function public.rpc_submit_checkin_and_validation(
 p_actor uuid,p_place_id text,p_lat double precision,p_lng double precision,p_verdict text,
 p_vibe_tags text[] default '{}',p_comment text default '',p_receipt_url text default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 return public.rpc_submit_checkin_and_validation(p_place_id,p_lat,p_lng,p_verdict,p_vibe_tags,p_comment,p_receipt_url);
end $$;
revoke all on function public.rpc_submit_checkin_and_validation(text,double precision,double precision,text,text[],text,text),
 public.rpc_submit_checkin_and_validation(uuid,text,double precision,double precision,text,text[],text,text) from public,anon,authenticated;
grant execute on function public.rpc_submit_checkin_and_validation(text,double precision,double precision,text,text[],text,text),
 public.rpc_submit_checkin_and_validation(uuid,text,double precision,double precision,text,text[],text,text) to authenticated;

-- Same result contract for both schema profiles; no row for hidden or unknown IDs.
create or replace function public.vq_place_stats(p_place_ids text[])
returns table(place_id text,reward integer,pool integer,confidence integer,confirmations bigint,checkins bigint)
language sql stable security definer set search_path='' as $$
 select ids.id,promo.reward_per_checkin,promo.remaining_vq_pool,
  (select v.resulting_confidence from public.place_validations v where v.place_id=ids.id
   order by v.validation_order desc nulls last,v.created_at desc,v.id desc limit 1),
  (select count(*) from public.place_validations v where v.place_id=ids.id),
  (select count(*) from public.place_checkins c where c.place_id=ids.id)
 from (select distinct unnest(p_place_ids[1:200]) as id) ids
 join public.places pl on pl.id::text=ids.id and pl.hidden_at is null
 left join lateral(
  select p.reward_per_checkin,p.remaining_vq_pool from public.place_promotions p
  where p.place_id=ids.id and coalesce(to_jsonb(p)->>'kind','promotion')='promotion'
  and p.status='active' and p.remaining_vq_pool>=p.reward_per_checkin
  order by p.created_at desc,p.id desc limit 1
 ) promo on true
$$;
revoke all on function public.vq_place_stats(text[]) from public,anon,authenticated;
grant execute on function public.vq_place_stats(text[]) to anon,authenticated;

create policy "Only visible place promotions" on public.place_promotions as restrictive for select to anon,authenticated
 using (exists(select 1 from public.places p where p.id::text=place_promotions.place_id and p.hidden_at is null));

-- Prevent funding a hidden place, keeping the original accounting implementation.
alter function public.rpc_fund_place_promotion(text,integer,integer) set schema private;
revoke all on function private.rpc_fund_place_promotion(text,integer,integer) from public,anon,authenticated;
create function public.rpc_fund_place_promotion(p_place_id text,p_vq_amount integer,p_reward_per_checkin integer) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in to promote a place' using errcode='42501';end if;
 perform 1 from public.places where id::text=p_place_id and hidden_at is null for update;
 if not found then return jsonb_build_object('success',false,'error','This place is not available.');end if;
 return private.rpc_fund_place_promotion(p_place_id,p_vq_amount,p_reward_per_checkin);
end $$;
revoke all on function public.rpc_fund_place_promotion(text,integer,integer) from public,anon,authenticated;
grant execute on function public.rpc_fund_place_promotion(text,integer,integer) to authenticated;

-- Preserve the existing mayor privacy projection after the public visibility check.
create or replace function public.rpc_get_venue_mayor_and_badges(p_place_id text,p_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v jsonb; v_mayor text;
begin
 if not exists(select 1 from public.places p where p.id::text=p_place_id and p.hidden_at is null) then return null;end if;
 v:=safety.rpc_get_venue_mayor_and_badges(p_place_id,auth.uid());v_mayor:=v->'mayor'->>'user_id';
 if v_mayor is not null and v_mayor is distinct from auth.uid()::text and (
 exists(select 1 from public.account_safety where auth_user_id::text=v_mayor and hide_checkins) or v_mayor=any(safety.hidden_ids())) then
 v:=jsonb_set(v,'{mayor}',jsonb_build_object('user_id',null,'name','','avatar',null,'points',v->'mayor'->'points'));
 end if;
 return v;
end $$;

-- Only in the already Karma-compatible schema, restrict its existing public totals.
do $migration$
begin
 if to_regprocedure('public.vq_place_karma(text[])') is not null then
 execute $ddl$create or replace function public.vq_place_karma(p_place_ids text[])
 returns table(place_id text,waiting integer,given integer) language sql stable security definer set search_path='' as $function$
 select p.place_id,sum(p.remaining_vq_pool)::int,sum(p.total_vq_funded)::int
 from public.place_promotions p join public.places pl on pl.id::text=p.place_id and pl.hidden_at is null
 where p.place_id=any(p_place_ids[1:200]) and p.kind='karma' and p.status='active' and p.expires_at>now()
 group by p.place_id
 $function$$ddl$;
 end if;
end $migration$;
commit;
