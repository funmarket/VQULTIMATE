-- A01: extend the existing D10 meetup owner, not a second Activities store.
begin;
alter table public.place_meetups add column activity_category text,
 add column cancelled_at timestamptz,
 add column gallery_urls text[] not null default '{}',
 add column publication_fingerprint text;
alter table public.place_meetups add constraint a01_activity_category
 check(activity_category is null or activity_category in ('OUTDOORS','CREATIVE','PHOTOGRAPHY','CRAFT','WELLNESS','EXPLORATION','SOCIAL','MUSIC','OTHER'));
alter table public.place_meetups add constraint a01_gallery_size
 check(cardinality(gallery_urls)<=4 and array_position(gallery_urls,null) is null and
 (cardinality(gallery_urls)=0 or gallery_urls[1] is not distinct from photo_url));
grant select(activity_category,cancelled_at,gallery_urls) on public.place_meetups to anon;
-- Old host deletion now goes through owner cancellation to preserve attendance/history.
revoke delete,insert on public.place_meetups from authenticated;
revoke update(title,description,photo_url,starts_at,expires_at,max_capacity) on public.place_meetups from authenticated;
grant insert(id,place_id,place_title,place_address,place_category,lat,lng,host_user_id,host_name,host_avatar,title,description,photo_url,starts_at,expires_at,max_capacity,attendee_ids,verified_arrived_ids) on public.place_meetups to authenticated;
-- Old legitimate creation clients remain compatible; newly introduced state is RPC-only.
create function private.a01_host_identity() returns trigger language plpgsql security definer set search_path='' as $$
declare p public.profiles;
begin
 if auth.uid() is null then return new;end if;
 if new.host_user_id is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 select * into p from public.profiles where id=public.vq_my_profile_id();
 if not found then raise exception 'Profile unavailable' using errcode='42501';end if;
 new.host_name:=p.handle;new.host_avatar:=p.photo_url;return new;
end $$;
revoke all on function private.a01_host_identity() from public,anon,authenticated;
create trigger a01_host_identity before insert on public.place_meetups for each row execute function private.a01_host_identity();
create index a01_active_activities on public.place_meetups(starts_at,expires_at) where cancelled_at is null;

-- D05 authorized venue search works even when GPS is denied. No invented coordinates.
create function public.vq_search_gathering_venues(p_query text default '')
returns table(place_id text,name text,address text,category text,lat double precision,lng double precision)
language sql stable security definer set search_path='' as $$
 select p.id::text,p.name,p.address,p.category,p.lat,p.lng from public.places p
 where p.hidden_at is null and p.lat between -90 and 90 and p.lng between -180 and 180
 and (coalesce(trim(p_query),'')='' or position(lower(left(trim(p_query),120)) in lower(p.name||' '||coalesce(p.address,'')))>0)
 order by p.name,p.id limit 60
$$;
revoke all on function public.vq_search_gathering_venues(text) from public,anon,authenticated;
grant execute on function public.vq_search_gathering_venues(text) to anon,authenticated;

-- Immutable publication payload and stable identifier used by both photo and text creation.
create function private.a01_insert_activity(p_actor uuid,p_id uuid,p jsonb,p_gallery text[])
returns public.place_meetups language plpgsql security definer set search_path='' as $$
declare v public.place_meetups; host public.profiles; venue public.places; fingerprint text;
begin
 if auth.uid() is distinct from p_actor or p_actor is null then raise exception 'Account changed' using errcode='42501';end if;
 if p_id is null or jsonb_typeof(p)<>'object' or length(p::text)>24000 then raise exception 'Invalid publication' using errcode='22023';end if;
 fingerprint:=md5(p::text);
 select * into v from public.place_meetups where id=p_id for update;
 if found then
  if v.host_user_id<>p_actor or v.publication_fingerprint is distinct from fingerprint then raise exception 'Publication does not match' using errcode='42501';end if;
  return v;
 end if;
 select * into host from public.profiles where id=public.vq_my_profile_id();
 if not found then raise exception 'Profile unavailable' using errcode='42501';end if;
 select * into venue from public.places where id::text=p->>'place_id' and hidden_at is null for share;
 if not found then raise exception 'Venue unavailable' using errcode='22023';end if;
 if length(trim(coalesce(p->>'title',''))) not between 1 and 120 or length(coalesce(p->>'description',''))>2000
 or coalesce(p->>'activity_category','') not in ('OUTDOORS','CREATIVE','PHOTOGRAPHY','CRAFT','WELLNESS','EXPLORATION','SOCIAL','MUSIC','OTHER')
 or (p->>'max_capacity')::integer not between 1 and 500
 or (p->>'starts_at')::timestamptz is null or (p->>'expires_at')::timestamptz is null then
 raise exception 'Invalid activity details' using errcode='22023';end if;
 insert into public.place_meetups(id,place_id,place_title,place_address,place_category,lat,lng,host_user_id,host_name,host_avatar,title,description,activity_category,starts_at,expires_at,max_capacity,attendee_ids,photo_url,gallery_urls,publication_fingerprint)
 values(p_id,venue.id::text,venue.name,venue.address,venue.category,venue.lat,venue.lng,p_actor,host.handle,host.photo_url,trim(p->>'title'),trim(coalesce(p->>'description','')),p->>'activity_category',(p->>'starts_at')::timestamptz,(p->>'expires_at')::timestamptz,(p->>'max_capacity')::integer,array[p_actor],p_gallery[1],p_gallery,fingerprint)
 on conflict(id) do nothing returning * into v;
 if not found then
  select * into v from public.place_meetups where id=p_id for update;
  if not found or v.host_user_id<>p_actor or v.publication_fingerprint is distinct from fingerprint then raise exception 'Publication does not match' using errcode='42501';end if;
 end if;
 return v;
end $$;
revoke all on function private.a01_insert_activity(uuid,uuid,jsonb,text[]) from public,anon,authenticated;

create function public.a01_publish_activity(p_actor uuid,p_id uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if p_payload ? 'gallery_ids' then raise exception 'Gallery must be uploaded first' using errcode='22023';end if;
 return to_jsonb(private.a01_insert_activity(p_actor,p_id,p_payload,'{}'));
end $$;

-- The same R10 state machine covers every photo in a gallery. Single-photo old requests
-- continue through the old finalizer. A batch may only finalize all its exact IDs together.
create or replace function public.r10_finalize_media(p_actor uuid,p_id uuid,p_public_url text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; o storage.objects; p jsonb; saved jsonb; issuer text; canonical_url text; m public.place_meetups; f public.vibe_flash_events; g public.guardian_profiles; t public.trail_media;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 select * into i from private.r10_media_intents where id=p_id and actor=p_actor for update;
 if not found then raise exception 'Unknown media intent' using errcode='42501';end if;
 if i.state='attached' then return i.receipt;end if;
 if i.payload ? 'gallery_ids' then raise exception 'Finalize the complete gallery together' using errcode='22023';end if;
 if i.state<>'staged' then raise exception 'Media no longer attachable' using errcode='22023';end if;
 select * into o from storage.objects where bucket_id=i.bucket and name=i.path and owner_id=p_actor::text;
 if not found or o.metadata->>'mimetype' is distinct from i.mime or o.metadata->>'size' is distinct from i.bytes::text then
   raise exception 'Owned image upload not confirmed' using errcode='22023';end if;
 if i.bucket='vibe-media' then
   -- Supabase Auth signs the issuer claim. Never let a client choose the
   -- server hosting an otherwise verified public Storage object.
   issuer:=auth.jwt()->>'iss';
   if issuer is null or issuer !~ '^(https://[^/?#]+|http://(127[.]0[.]0[.]1|localhost)(:[0-9]+)?)/auth/v1/?$' then
     raise exception 'Storage origin unavailable' using errcode='22023';
   end if;
   canonical_url:=regexp_replace(issuer,'/auth/v1/?$','')||'/storage/v1/object/public/vibe-media/'||i.path;
   if p_public_url is distinct from canonical_url then
     raise exception 'Invalid public image origin or path' using errcode='22023';
   end if;
 end if;
 p:=i.payload;
 update private.r10_media_intents set state='committing' where id=p_id;
 case i.domain
 when 'guardian' then
  select * into g from public.vq_register_guardian(p->>'profile_id',p->>'guardian_type',p->>'city',p->>'bio',p->>'pricing_mode',
   (p->>'rate')::numeric,array(select jsonb_array_elements_text(coalesce(p->'linked_trail_ids','[]'::jsonb))),i.path);
  saved:=to_jsonb(g);
 when 'trail' then
  insert into public.trail_media(trail_id,object_path,sort_order,is_cover)
  values(p->>'trail_id',i.path,(p->>'sort_order')::integer,(p->>'is_cover')::boolean) returning * into t;
  saved:=to_jsonb(t);
 when 'meetup' then
  insert into public.place_meetups(id,place_id,place_title,place_address,place_category,lat,lng,host_user_id,host_name,host_avatar,title,description,starts_at,expires_at,max_capacity,attendee_ids,photo_url)
  values(i.id,p->>'place_id',p->>'place_title',p->>'place_address',p->>'place_category',(p->>'lat')::double precision,(p->>'lng')::double precision,p_actor,p->>'host_name',p->>'host_avatar',p->>'title',p->>'description',(p->>'starts_at')::timestamptz,(p->>'expires_at')::timestamptz,(p->>'max_capacity')::integer,array[p_actor],canonical_url) returning * into m;
  saved:=to_jsonb(m);
 when 'flash' then
  insert into public.vibe_flash_events(id,place_id,venue_name,address,title,description,vibe_type,creator_id,creator_name,creator_avatar,lat,lng,starts_at,expires_at,entry_type,entry_price_tnd,entry_rules,parking_transport_notes,max_capacity,vq_hunt_pool,vq_reward_per_hunter,going_ids,photo_url)
  values(i.id,p->>'place_id',p->>'venue_name',p->>'address',p->>'title',p->>'description',p->>'vibe_type',p_actor,p->>'creator_name',p->>'creator_avatar',(p->>'lat')::double precision,(p->>'lng')::double precision,(p->>'starts_at')::timestamptz,(p->>'expires_at')::timestamptz,p->>'entry_type',p->>'entry_price_tnd',p->>'entry_rules',p->>'parking_transport_notes',(p->>'max_capacity')::integer,0,0,array[p_actor],canonical_url) returning * into f;
  saved:=to_jsonb(f);
 end case;
 update private.r10_media_intents set state='attached', receipt=saved where id=p_id;
 return saved;
end $$;


create or replace function private.r10_referenced(p_bucket text,p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.guardian_selfie_proofs where private_storage_path=p_path)
 or exists(select 1 from public.trail_media where object_path=p_path)
 or exists(select 1 from public.place_meetups where split_part(photo_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.place_meetups m cross join lateral unnest(m.gallery_urls) url where split_part(url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.vibe_flash_events where split_part(photo_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or (p_bucket='vibe-media' and (exists(select 1 from public.vibe_posts where split_part(image_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.vibe_trails where split_part(image_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.places where split_part(image_url,'/storage/v1/object/public/vibe-media/',2)=p_path)))
$$;

create function private.a01_gallery_gate() returns trigger language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; u text; v_path text;
begin
 if auth.uid() is null then return new;end if;
 if tg_op='UPDATE' and new.gallery_urls is not distinct from old.gallery_urls then return new;end if;
 if cardinality(new.gallery_urls)=0 then return new;end if;
 foreach u in array new.gallery_urls loop
  v_path:=split_part(u,'/storage/v1/object/public/vibe-media/',2);
  select * into i from private.r10_media_intents m where m.path=v_path and m.actor=auth.uid();
  if not found or i.domain<>'meetup' or i.state<>'committing' or (i.payload->'gallery_ids'->>0) is distinct from new.id::text then
    raise exception 'Gallery is not attachable' using errcode='42501';
  end if;
 end loop;
 return new;
end $$;
revoke all on function private.a01_gallery_gate() from public,anon,authenticated;
create trigger a01_gallery_attachment before insert or update of gallery_urls on public.place_meetups for each row execute function private.a01_gallery_gate();

create function public.a01_finalize_activity_gallery(p_actor uuid,p_ids uuid[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; first_intent private.r10_media_intents; o storage.objects; saved public.place_meetups; issuer text; urls text[]:='{}'; item uuid; p jsonb; n integer;
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 n:=cardinality(p_ids);
 if n is null or n not between 1 and 4 or array_position(p_ids,null) is not null or n<>(select count(distinct v) from unnest(p_ids) v) then raise exception 'Invalid gallery' using errcode='22023';end if;
 -- All batch locks in deterministic order; claim/cleanup locks the same rows.
 perform 1 from private.r10_media_intents where id=any(p_ids) and actor=p_actor order by id for update;
 select * into first_intent from private.r10_media_intents where id=p_ids[1] and actor=p_actor and domain='meetup';
 if not found or first_intent.payload->'gallery_ids' is distinct from to_jsonb(p_ids) then raise exception 'Invalid gallery intent' using errcode='42501';end if;
 p:=first_intent.payload;
 if first_intent.state='attached' then return first_intent.receipt;end if;
 issuer:=auth.jwt()->>'iss';
 if issuer is null or issuer !~ '^(https://[^/?#]+|http://(127[.]0[.]0[.]1|localhost)(:[0-9]+)?)/auth/v1/?$' then raise exception 'Storage origin unavailable' using errcode='22023';end if;
 foreach item in array p_ids loop
  select * into i from private.r10_media_intents where id=item and actor=p_actor;
  if not found or i.domain<>'meetup' or i.state<>'staged' or i.payload is distinct from p or i.bucket<>'vibe-media' then raise exception 'Gallery no longer attachable' using errcode='22023';end if;
  select * into o from storage.objects where bucket_id=i.bucket and name=i.path and owner_id=p_actor::text;
  if not found or o.metadata->>'mimetype' is distinct from i.mime or o.metadata->>'size' is distinct from i.bytes::text then raise exception 'Owned upload not confirmed' using errcode='22023';end if;
  urls:=array_append(urls,regexp_replace(issuer,'/auth/v1/?$','')||'/storage/v1/object/public/vibe-media/'||i.path);
 end loop;
 update private.r10_media_intents set state='committing' where id=any(p_ids);
 saved:=private.a01_insert_activity(p_actor,p_ids[1],p,urls);
 update private.r10_media_intents set state='attached',receipt=to_jsonb(saved) where id=any(p_ids);
 return to_jsonb(saved);
end $$;

-- One host command for edit/cancel. Cancellation is a durable state, not deletion.
create function public.a01_manage_activity(p_actor uuid,p_id uuid,p_cancel boolean,p_title text default null,p_description text default null,p_category text default null,p_start timestamptz default null,p_end timestamptz default null,p_capacity integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.place_meetups;
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 select * into v from public.place_meetups where id=p_id and host_user_id=p_actor for update;
 if not found then raise exception 'Activity unavailable' using errcode='42501';end if;
 if p_cancel then
  if v.cancelled_at is null then update public.place_meetups set cancelled_at=clock_timestamp() where id=p_id returning * into v;end if;
 else
  if exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>clock_timestamp()) then raise exception 'Account suspended' using errcode='42501';end if;
  if v.cancelled_at is not null or v.expires_at<=clock_timestamp() then raise exception 'Activity is closed' using errcode='22023';end if;
  if length(trim(coalesce(p_title,''))) not between 1 and 120 or length(coalesce(p_description,''))>2000 or p_category is null or p_start is null or p_end is null or p_end<=clock_timestamp() or p_capacity is null or p_capacity not between 1 and 500 then raise exception 'Invalid activity details' using errcode='22023';end if;
  update public.place_meetups set title=trim(p_title),description=trim(coalesce(p_description,'')),activity_category=p_category,starts_at=p_start,expires_at=p_end,max_capacity=p_capacity where id=p_id returning * into v;
 end if;
 return to_jsonb(v);
end $$;
create or replace function private.r06_meetup_rsvp(p_id uuid,p_actor uuid,p_desired boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.place_meetups; host uuid; attending boolean; desired boolean; ids uuid[];
begin
 if auth.uid() is null or p_actor is distinct from auth.uid() then raise exception 'Account changed' using errcode='42501';end if;
 select host_user_id into host from public.place_meetups where id=p_id;
 if not found then return jsonb_build_object('success',false,'error','Meetup unavailable');end if;
 if host<>p_actor then perform safety.drift_pair_lock(host::text,p_actor::text);end if;
 select * into v from public.place_meetups where id=p_id for update;
 if not found then return jsonb_build_object('success',false,'error','Meetup unavailable');end if;
 attending:=p_actor=any(v.attendee_ids); desired:=p_desired;
 if desired is null then raise exception 'Explicit attendance required' using errcode='22023';end if;
 if desired and (safety.blocked_pair(p_actor::text,v.host_user_id::text) or not private.r06_gathering_place_visible(v.place_id)) then
   return jsonb_build_object('success',false,'error','Meetup unavailable');
 end if;
 if desired and not attending then
   if v.cancelled_at is not null then return jsonb_build_object('success',false,'error','Activity cancelled');end if;
   if not private.r06_new_rsvp_allowed(v.host_user_id,v.place_id,v.expires_at) then
     return jsonb_build_object('success',false,'error','Meetup is unavailable or expired');end if;
   if cardinality(v.attendee_ids)>=v.max_capacity then return jsonb_build_object('success',false,'error','Meetup is at full capacity');end if;
 elsif not attending and not desired and (safety.blocked_pair(p_actor::text,v.host_user_id::text) or not private.r06_gathering_place_visible(v.place_id)) then
   return jsonb_build_object('success',false,'error','Meetup unavailable');
 end if;
 if attending is distinct from desired then
   ids:=case when desired then array_append(v.attendee_ids,p_actor) else array_remove(v.attendee_ids,p_actor) end;
   update public.place_meetups set attendee_ids=ids where id=p_id returning * into v;
 end if;
 return jsonb_build_object('success',true,'is_attending',p_actor=any(v.attendee_ids),'attendee_count',cardinality(v.attendee_ids));
end $$;

-- Saved activities are private membership-independent records.
create table public.activity_saves (
 actor uuid not null references auth.users(id) on delete cascade,
 activity_id uuid not null references public.place_meetups(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),primary key(actor,activity_id)
);
alter table public.activity_saves enable row level security;
revoke all on public.activity_saves from public,anon,authenticated;
grant select on public.activity_saves to authenticated;
create policy a01_own_activity_saves on public.activity_saves for select to authenticated using(actor=auth.uid());
create function public.a01_set_activity_saved(p_actor uuid,p_id uuid,p_saved boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare v public.place_meetups;
begin
 if p_actor is null or auth.uid() is distinct from p_actor or p_saved is null then raise exception 'Account changed' using errcode='42501';end if;
 if p_saved then
  if exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>clock_timestamp()) then raise exception 'Account suspended' using errcode='42501';end if;
  select * into v from public.place_meetups where id=p_id for share;
  if not found or v.cancelled_at is not null or not private.r06_gathering_place_visible(v.place_id) or safety.blocked_pair(p_actor::text,v.host_user_id::text) then raise exception 'Activity unavailable' using errcode='42501';end if;
  insert into public.activity_saves(actor,activity_id) values(p_actor,p_id) on conflict do nothing;
 else delete from public.activity_saves where actor=p_actor and activity_id=p_id;end if;
 return exists(select 1 from public.activity_saves where actor=p_actor and activity_id=p_id);
end $$;
revoke all on function public.a01_publish_activity(uuid,uuid,jsonb),public.a01_finalize_activity_gallery(uuid,uuid[]),public.a01_manage_activity(uuid,uuid,boolean,text,text,text,timestamptz,timestamptz,integer),public.a01_set_activity_saved(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.a01_publish_activity(uuid,uuid,jsonb),public.a01_finalize_activity_gallery(uuid,uuid[]),public.a01_manage_activity(uuid,uuid,boolean,text,text,text,timestamptz,timestamptz,integer),public.a01_set_activity_saved(uuid,uuid,boolean) to authenticated;
commit;
