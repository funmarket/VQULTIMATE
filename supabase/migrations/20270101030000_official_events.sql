-- E01 / D09 + D11: official Events, existing event/RSVP tables and R10 media.
begin;
-- Minimal verified organization and operator authority. No commercial or billing subsystem.
create table private.d09_businesses(
 id uuid primary key, name text not null check(length(trim(name)) between 1 and 120),
 kind text not null check(kind in('business','venue')),
 place_id uuid references public.places(id) on delete set null,
 active boolean not null default true, verified_at timestamptz not null default clock_timestamp(),
 verified_by uuid references auth.users(id) on delete set null
);
create unique index d09_unique_business on private.d09_businesses(lower(name),kind,coalesce(place_id,'00000000-0000-0000-0000-000000000000'::uuid));
create table private.d09_business_operators(
 business_id uuid not null references private.d09_businesses(id) on delete cascade,
 actor uuid not null references auth.users(id) on delete cascade,
 active boolean not null default true, assigned_by uuid references auth.users(id) on delete set null,
 assigned_at timestamptz not null default clock_timestamp(), primary key(business_id,actor)
);
alter table private.d09_businesses enable row level security;
alter table private.d09_business_operators enable row level security;
revoke all on private.d09_businesses,private.d09_business_operators from public,anon,authenticated;
create function private.d09_resolve_operator(p_handle text) returns uuid language plpgsql stable security definer set search_path='' as $$
declare n int; a uuid;
begin
 select count(distinct u.id),min(u.id::text)::uuid into n,a from public.profiles p join auth.users u on u.id::text=safety.key(p.id)
 where lower(p.handle)=lower(trim(leading '@' from trim(p_handle)));
 if n<>1 then raise exception 'Operator account not found or ambiguous' using errcode='22023';end if;
 return a;
end $$;
create function private.d09_can_publish(p_actor uuid,p_business uuid,p_place text,p_lock boolean default false)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare b private.d09_businesses; op private.d09_business_operators; p public.profiles;
begin
 if p_actor is null or auth.uid() is distinct from p_actor or exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>clock_timestamp()) then return false;end if;
 if p_business is null then
  if p_lock then select * into p from public.profiles where id=public.vq_my_profile_id() for share;
  else select * into p from public.profiles where id=public.vq_my_profile_id();end if;
  return coalesce(found and p.account_type='pro',false);
 end if;
 if p_lock then
  select * into b from private.d09_businesses where id=p_business and active for share;
  if not found then return false;end if;
  select * into op from private.d09_business_operators where business_id=p_business and actor=p_actor and active for share;
 else
  select * into b from private.d09_businesses where id=p_business and active;
  if not found then return false;end if;
  select * into op from private.d09_business_operators where business_id=p_business and actor=p_actor and active;
 end if;
 if not found then return false;end if;
 if b.kind='venue' and b.place_id is null then return false;end if;
 return p_place is null or b.place_id is null or b.place_id::text=p_place;
end $$;
revoke all on function private.d09_resolve_operator(text),private.d09_can_publish(uuid,uuid,text,boolean) from public,anon,authenticated;
create function public.d09_event_authority() returns jsonb language sql volatile security definer set search_path='' as $$
 select jsonb_build_object('pro',private.d09_can_publish(auth.uid(),null,null,false),'businesses',coalesce((
 select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'kind',b.kind,'place_id',b.place_id) order by b.name)
 from private.d09_businesses b join private.d09_business_operators op on op.business_id=b.id
 where op.actor=auth.uid() and private.d09_can_publish(auth.uid(),b.id,null,false)),'[]'::jsonb))
$$;
create function public.d09_admin_register_business(p_id uuid,p_name text,p_kind text,p_place uuid,p_handle text)
returns uuid language plpgsql security definer set search_path='' as $$
declare a uuid; b private.d09_businesses;
begin
 perform safety.require_moderator();
 if p_id is null or length(trim(coalesce(p_name,''))) not between 1 and 120 or p_kind not in('business','venue') or (p_kind='venue' and p_place is null) then raise exception 'Invalid organization' using errcode='22023';end if;
 if p_place is not null and not exists(select 1 from public.places where id=p_place and hidden_at is null) then raise exception 'Venue unavailable' using errcode='22023';end if;
 a:=private.d09_resolve_operator(p_handle);
 insert into private.d09_businesses(id,name,kind,place_id,verified_by) values(p_id,trim(p_name),p_kind,p_place,auth.uid()) on conflict(id) do nothing;
 select * into b from private.d09_businesses where id=p_id for update;
 if b.name is distinct from trim(p_name) or b.kind is distinct from p_kind or b.place_id is distinct from p_place then raise exception 'Organization intent does not match' using errcode='22023';end if;
 insert into private.d09_business_operators(business_id,actor,assigned_by) values(p_id,a,auth.uid()) on conflict(business_id,actor) do nothing;
 return p_id;
end $$;
create function public.d09_admin_set_operator(p_business uuid,p_handle text,p_active boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare a uuid; state boolean;
begin
 perform safety.require_moderator();
 if p_active is null then raise exception 'Choose operator status' using errcode='22023';end if;
 perform 1 from private.d09_businesses where id=p_business for update;
 if not found then raise exception 'Organization unavailable' using errcode='22023';end if;
 a:=private.d09_resolve_operator(p_handle);
 insert into private.d09_business_operators(business_id,actor,active,assigned_by) values(p_business,a,p_active,auth.uid()) on conflict(business_id,actor) do update set active=excluded.active,assigned_by=excluded.assigned_by,assigned_at=clock_timestamp() returning active into state;
 return state;
end $$;
create function public.d09_admin_list_businesses() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform safety.require_moderator();
 return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'kind',b.kind,'place_id',b.place_id,'active',b.active,'operators',coalesce((select jsonb_agg(jsonb_build_object('handle',coalesce((select p.handle from public.profiles p where safety.key(p.id)=op.actor::text order by p.id limit 1),'Unavailable'),'active',op.active)) from private.d09_business_operators op where op.business_id=b.id),'[]'::jsonb))) from (select * from private.d09_businesses order by name,id limit 200)b),'[]'::jsonb);
end $$;
create function public.d09_admin_set_business(p_id uuid,p_active boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare v boolean;
begin perform safety.require_moderator();if p_active is null then raise exception 'Choose status' using errcode='22023';end if;
 update private.d09_businesses set active=p_active where id=p_id returning active into v;
 if not found then raise exception 'Organization unavailable' using errcode='22023';end if;return v;
end $$;
revoke all on function public.d09_event_authority(),public.d09_admin_register_business(uuid,text,text,uuid,text),public.d09_admin_set_operator(uuid,text,boolean),public.d09_admin_list_businesses(),public.d09_admin_set_business(uuid,boolean) from public,anon,authenticated;
grant execute on function public.d09_event_authority() to anon,authenticated;
grant execute on function public.d09_admin_register_business(uuid,text,text,uuid,text),public.d09_admin_set_operator(uuid,text,boolean),public.d09_admin_list_businesses(),public.d09_admin_set_business(uuid,boolean) to authenticated;

-- Existing legacy flash_event tables keep their identity, official kind is distinct.
alter table public.flash_events add column category text, add column business_id uuid references private.d09_businesses(id),
 add column organizer_name text, add column organizer_profile_id text, add column admission_kind text,
 add column admission_amount numeric(12,2), add column admission_currency text, add column admission_details text,
 add column photo_url text, add column gallery_urls text[] not null default '{}',
 add column featured_alert boolean not null default false, add column cancelled_at timestamptz,
 add column hidden_at timestamptz, add column publication_fingerprint text;
alter table public.flash_events add constraint e01_official_event check(kind<>'official' or (
 created_by is not null and place_id is not null and organizer_name is not null and category is not null
 and admission_kind is not null and admission_kind in('free','paid','required_charges','unknown')
 and starts_at<ends_at and max_capacity between 1 and 100000
 and ((admission_amount is null and admission_currency is null) or (admission_amount is not null and admission_amount>0 and admission_currency is not null and admission_currency ~ '^[A-Z]{3}$'))
 and (admission_kind<>'paid' or admission_amount is not null)
 and (admission_kind not in('free','unknown') or admission_amount is null)
 and cardinality(gallery_urls)<=4 and array_position(gallery_urls,null) is null
 and (cardinality(gallery_urls)=0 or gallery_urls[1] is not distinct from photo_url)));
create trigger e01_event_safety before insert on public.flash_events for each row execute function safety.guard_write();
create trigger e01_rsvp_safety before insert on public.flash_event_rsvps for each row execute function safety.guard_write();
create index e01_official_schedule on public.flash_events(starts_at,ends_at) where kind='official' and cancelled_at is null and hidden_at is null;
-- Legacy read contract remains for legacy kinds; official data is only through authorized projection.
drop policy if exists "Public read active flash_events" on public.flash_events;
create policy e01_legacy_event_read on public.flash_events for select to anon,authenticated using(kind<>'official' and ends_at>now());
revoke insert,update,delete on public.flash_events,public.flash_event_rsvps from public,anon,authenticated;
create table public.event_saves(
 actor uuid not null references auth.users(id) on delete cascade,
 event_id uuid not null references public.flash_events(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),primary key(actor,event_id)
);
alter table public.event_saves enable row level security;
revoke all on public.event_saves from public,anon,authenticated;
grant select on public.event_saves to authenticated;
create policy e01_own_saves on public.event_saves for select to authenticated using(actor=auth.uid());

create function private.e01_visible(p_place text,p_creator uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.places where id::text=p_place and hidden_at is null)
 and (auth.uid() is null or not safety.blocked_pair(auth.uid()::text,p_creator::text))
$$;
create function private.e01_event_projection(p_id uuid) returns jsonb language sql volatile security definer set search_path='' as $$
 select jsonb_build_object('id',e.id,'title',e.title,'description',e.description,'category',e.category,'place_id',e.place_id,
 'organizer_name',e.organizer_name,'organizer_profile_id',e.organizer_profile_id,'business_id',e.business_id,
 'venue_name',p.name,'venue_address',p.address,'lat',p.lat,'lng',p.lng,
 'starts_at',e.starts_at,'ends_at',e.ends_at,'max_capacity',e.max_capacity,
 'admission_kind',e.admission_kind,'admission_amount',e.admission_amount,'admission_currency',e.admission_currency,'admission_details',e.admission_details,
 'featured_alert',e.featured_alert,'photo_url',e.photo_url,'gallery_urls',e.gallery_urls,'cancelled_at',e.cancelled_at,'hidden_at',e.hidden_at,
 'attendee_count',(select count(*) from public.flash_event_rsvps r where r.event_id=e.id),
 'is_attending',exists(select 1 from public.flash_event_rsvps r where r.event_id=e.id and r.user_id=auth.uid()),
 'is_saved',exists(select 1 from public.event_saves s where s.event_id=e.id and s.actor=auth.uid()),
 'can_manage',auth.uid() is not null and (e.created_by=auth.uid() or (e.business_id is not null and private.d09_can_publish(auth.uid(),e.business_id,e.place_id,false))),
 'can_edit',e.cancelled_at is null and e.hidden_at is null and e.ends_at>clock_timestamp() and (e.created_by=auth.uid() or e.business_id is not null) and private.d09_can_publish(auth.uid(),e.business_id,e.place_id,false))
 from public.flash_events e left join public.places p on p.id::text=e.place_id and p.hidden_at is null where e.id=p_id and e.kind='official'
$$;
revoke all on function private.e01_visible(text,uuid),private.e01_event_projection(uuid) from public,anon,authenticated;
create function public.e01_list_events(p_place_id text default null,p_event_id uuid default null) returns jsonb language sql volatile security definer set search_path='' as $$
 select coalesce(jsonb_agg(private.e01_event_projection(x.id) order by x.starts_at,x.id),'[]'::jsonb)
 from (select e.id,e.starts_at from public.flash_events e where e.kind='official' and e.hidden_at is null
 and private.e01_visible(e.place_id,e.created_by)
 and (p_place_id is null or e.place_id=p_place_id) and (p_event_id is null or e.id=p_event_id)
 and ((e.cancelled_at is null and e.ends_at>clock_timestamp()) or (p_event_id is not null and auth.uid() is not null and (e.created_by=auth.uid() or exists(select 1 from public.flash_event_rsvps r where r.event_id=e.id and r.user_id=auth.uid()))))
 order by e.starts_at,e.id limit 200) x
$$;

-- Both no-photo and gallery publication call this sole D11 writer.
create function private.e01_insert_event(p_actor uuid,p_id uuid,p jsonb,p_gallery text[])
returns public.flash_events language plpgsql security definer set search_path='' as $$
declare e public.flash_events; profile public.profiles; b private.d09_businesses; venue public.places; fingerprint text; org uuid; n text; profile_ref text; start_at timestamptz; end_at timestamptz; amount numeric; cap integer;
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 if p_id is null or p is null or jsonb_typeof(p)<>'object' or length(p::text)>24000 then raise exception 'Invalid event intent' using errcode='22023';end if;
 fingerprint:=md5(p::text);
 select * into e from public.flash_events where id=p_id for update;
 if found then
  if e.kind<>'official' or e.created_by is distinct from p_actor or e.publication_fingerprint is distinct from fingerprint then raise exception 'Event intent does not match' using errcode='42501';end if;
  return e;
 end if;
 org:=nullif(p->>'business_id','')::uuid;
 if not private.d09_can_publish(p_actor,org,p->>'place_id',true) then raise exception 'Verified organizer required' using errcode='42501';end if;
 select * into venue from public.places where id::text=p->>'place_id' and hidden_at is null for share;
 if not found then raise exception 'Venue unavailable' using errcode='22023';end if;
 if org is null then
  select * into profile from public.profiles where id=public.vq_my_profile_id();
  n:=coalesce(nullif(profile.display_name,''),profile.handle);profile_ref:=profile.id;
 else select * into b from private.d09_businesses where id=org;n:=b.name;profile_ref:=null;end if;
 start_at:=(p->>'starts_at')::timestamptz;end_at:=(p->>'ends_at')::timestamptz;cap:=(p->>'max_capacity')::integer;amount:=nullif(p->>'admission_amount','')::numeric;
 if length(trim(coalesce(p->>'title',''))) not between 1 and 150 or length(coalesce(p->>'description',''))>4000 or
 coalesce(p->>'category','') not in('MUSIC','ART & CULTURE','ELECTRONIC','ACOUSTIC','NIGHTLIFE','COMMUNITY','FESTIVAL','OTHER')
 or start_at is null or end_at is null or end_at<=start_at or end_at<=clock_timestamp() or cap is null or cap not between 1 and 100000
 or coalesce(p->>'admission_kind','') not in('free','paid','required_charges','unknown') or length(coalesce(p->>'admission_details',''))>500 then
 raise exception 'Invalid event details' using errcode='22023';end if;
 insert into public.flash_events(id,kind,title,description,place_id,starts_at,ends_at,max_capacity,created_by,category,business_id,organizer_name,organizer_profile_id,admission_kind,admission_amount,admission_currency,admission_details,featured_alert,photo_url,gallery_urls,publication_fingerprint)
 values(p_id,'official',trim(p->>'title'),trim(coalesce(p->>'description','')),venue.id::text,start_at,end_at,cap,p_actor,p->>'category',org,n,profile_ref,p->>'admission_kind',amount,nullif(p->>'admission_currency',''),trim(coalesce(p->>'admission_details','')),coalesce((p->>'featured_alert')::boolean,false),p_gallery[1],p_gallery,fingerprint) on conflict(id) do nothing returning * into e;
 if not found then
  select * into e from public.flash_events where id=p_id for update;
  if not found or e.kind<>'official' or e.created_by is distinct from p_actor or e.publication_fingerprint is distinct from fingerprint then raise exception 'Event intent does not match' using errcode='42501';end if;
 end if;
 return e;
end $$;
revoke all on function private.e01_insert_event(uuid,uuid,jsonb,text[]) from public,anon,authenticated;
create function public.e01_publish_event(p_actor uuid,p_id uuid,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.flash_events;
begin if p_payload ? 'gallery_ids' then raise exception 'Gallery must be uploaded' using errcode='22023';end if;
 e:=private.e01_insert_event(p_actor,p_id,p_payload,'{}');return private.e01_event_projection(e.id);
end $$;

-- Extend the existing R10 intents; one shared multi-image attach transaction.
alter table private.r10_media_intents drop constraint r10_media_intents_domain_check;
alter table private.r10_media_intents add constraint r10_media_intents_domain_check check(domain in('guardian','meetup','flash','trail','event'));
create or replace function public.r10_begin_media(p_actor uuid,p_id uuid,p_domain text,p_payload jsonb,p_mime text,p_bytes bigint,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; ext text; b text; object_path text;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501'; end if;
 if p_id is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or length(p_payload::text)>24000 or
    p_bytes is null or p_bytes not between 1 and 5242880 or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
  raise exception 'Invalid media intent' using errcode='22023';
 end if;
 if p_domain='event' and not private.d09_can_publish(p_actor,nullif(p_payload->>'business_id','')::uuid,p_payload->>'place_id',false) then raise exception 'Verified organizer required' using errcode='42501';end if;
 ext:=case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
 if ext is null or (p_domain='guardian' and ext<>'jpg') then raise exception 'Unsupported image type' using errcode='22023';end if;
 b:=case when p_domain in ('guardian','trail') then 'media' else 'vibe-media' end;
 object_path:=case p_domain
 when 'guardian' then p_actor::text||'/guardians/r10-'||p_id||'.'||ext
 when 'trail' then p_actor::text||'/trails/'||(p_payload->>'trail_id')||'/r10-'||p_id||'.'||ext
 when 'meetup' then 'meetups/r10/'||p_actor||'/'||p_id||'.'||ext
 when 'flash' then 'vibe_flashes/r10/'||p_actor||'/'||p_id||'.'||ext
 when 'event' then 'events/r10/'||p_actor||'/'||p_id||'.'||ext end;
 if object_path is null or (p_domain='trail' and (p_payload->>'trail_id' is null or p_payload->>'trail_id' !~ '^[A-Za-z0-9_-]+$')) then raise exception 'Invalid destination' using errcode='22023';end if;
 insert into private.r10_media_intents(id,actor,domain,payload,bucket,path,mime,bytes,digest)
 values(p_id,p_actor,p_domain,p_payload,b,object_path,p_mime,p_bytes,p_digest) on conflict(id) do nothing;
 select * into i from private.r10_media_intents where id=p_id for update;
 if i.actor<>p_actor or i.domain<>p_domain or i.payload<>p_payload or i.mime<>p_mime or i.bytes<>p_bytes or i.digest<>p_digest then
 raise exception 'Intent does not match confirmed content' using errcode='42501';end if;
 return jsonb_build_object('id',i.id,'bucket',i.bucket,'path',i.path,'state',i.state,'receipt',i.receipt);
end $$;


create or replace function private.r10_upload_allowed(p_bucket text,p_path text) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare i private.r10_media_intents;
begin
 if not ((p_bucket='media' and split_part(p_path,'/',2) in ('guardians','trails')) or
         (p_bucket='vibe-media' and split_part(p_path,'/',1) in ('meetups','vibe_flashes','events'))) then return true;end if;
 select * into i from private.r10_media_intents where bucket=p_bucket and path=p_path and actor=auth.uid() for update;
 return found and i.state='staged';
end $$;

create or replace function private.r10_referenced(p_bucket text,p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.guardian_selfie_proofs where private_storage_path=p_path)
 or exists(select 1 from public.trail_media where object_path=p_path)
 or exists(select 1 from public.place_meetups where split_part(photo_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.place_meetups m cross join lateral unnest(m.gallery_urls) url where split_part(url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.flash_events e cross join lateral unnest(e.gallery_urls) url where split_part(url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.vibe_flash_events where split_part(photo_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or (p_bucket='vibe-media' and (exists(select 1 from public.vibe_posts where split_part(image_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.vibe_trails where split_part(image_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.places where split_part(image_url,'/storage/v1/object/public/vibe-media/',2)=p_path)))
$$;


create or replace function public.r10_finalize_media(p_actor uuid,p_id uuid,p_public_url text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; o storage.objects; p jsonb; saved jsonb; issuer text; canonical_url text; m public.place_meetups; f public.vibe_flash_events; g public.guardian_profiles; t public.trail_media;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 select * into i from private.r10_media_intents where id=p_id and actor=p_actor for update;
 if not found then raise exception 'Unknown media intent' using errcode='42501';end if;
 if i.state='attached' then return i.receipt;end if;
 if i.domain='event' or i.payload ? 'gallery_ids' then raise exception 'Finalize the complete gallery together' using errcode='22023';end if;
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



create function private.r10_lock_gallery(p_actor uuid,p_ids uuid[],p_domain text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; first_intent private.r10_media_intents; o storage.objects; issuer text; urls text[]:='{}'; item uuid; p jsonb; n integer;
begin
 if p_actor is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 n:=cardinality(p_ids);
 if n is null or n not between 1 and 4 or array_position(p_ids,null) is not null or n<>(select count(distinct v) from unnest(p_ids) v) then raise exception 'Invalid gallery' using errcode='22023';end if;
 -- All batch locks in deterministic order; claim/cleanup locks the same rows.
 perform 1 from private.r10_media_intents where id=any(p_ids) and actor=p_actor order by id for update;
 select * into first_intent from private.r10_media_intents where id=p_ids[1] and actor=p_actor and domain=p_domain;
 if not found or first_intent.payload->'gallery_ids' is distinct from to_jsonb(p_ids) then raise exception 'Invalid gallery intent' using errcode='42501';end if;
 p:=first_intent.payload;
 if first_intent.state='attached' then return jsonb_build_object('receipt',first_intent.receipt);end if;
 issuer:=auth.jwt()->>'iss';
 if issuer is null or issuer !~ '^(https://[^/?#]+|http://(127[.]0[.]0[.]1|localhost)(:[0-9]+)?)/auth/v1/?$' then raise exception 'Storage origin unavailable' using errcode='22023';end if;
 foreach item in array p_ids loop
  select * into i from private.r10_media_intents where id=item and actor=p_actor;
  if not found or i.domain<>p_domain or i.state<>'staged' or i.payload is distinct from p or i.bucket<>'vibe-media' then raise exception 'Gallery no longer attachable' using errcode='22023';end if;
  select * into o from storage.objects where bucket_id=i.bucket and name=i.path and owner_id=p_actor::text;
  if not found or o.metadata->>'mimetype' is distinct from i.mime or o.metadata->>'size' is distinct from i.bytes::text then raise exception 'Owned upload not confirmed' using errcode='22023';end if;
  urls:=array_append(urls,regexp_replace(issuer,'/auth/v1/?$','')||'/storage/v1/object/public/vibe-media/'||i.path);
 end loop;
 update private.r10_media_intents set state='committing' where id=any(p_ids);
 return jsonb_build_object('payload',p,'urls',to_jsonb(urls));
end $$;


revoke all on function private.r10_lock_gallery(uuid,uuid[],text) from public,anon,authenticated;
create or replace function public.a01_finalize_activity_gallery(p_actor uuid,p_ids uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare g jsonb; saved public.place_meetups; urls text[];
begin
 g:=private.r10_lock_gallery(p_actor,p_ids,'meetup');
 if g ? 'receipt' then return g->'receipt';end if;
 urls:=array(select jsonb_array_elements_text(g->'urls'));
 saved:=private.a01_insert_activity(p_actor,p_ids[1],g->'payload',urls);
 update private.r10_media_intents set state='attached',receipt=to_jsonb(saved) where id=any(p_ids);
 return to_jsonb(saved);
end $$;
create function private.e01_event_media_gate() returns trigger language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; u text; v_path text;
begin
 if auth.uid() is null then return new;end if;
 if tg_op='UPDATE' and new.gallery_urls is not distinct from old.gallery_urls and new.photo_url is not distinct from old.photo_url then return new;end if;
 if cardinality(new.gallery_urls)=0 then
  if new.photo_url is not null then raise exception 'Managed event media required' using errcode='42501';end if;return new;
 end if;
 foreach u in array new.gallery_urls loop
  v_path:=split_part(u,'/storage/v1/object/public/vibe-media/',2);
  select * into i from private.r10_media_intents m where m.path=v_path and m.actor=auth.uid();
  if not found or i.domain<>'event' or i.state<>'committing' or (i.payload->'gallery_ids'->>0) is distinct from new.id::text then raise exception 'Event media is not attachable' using errcode='42501';end if;
 end loop;
 return new;
end $$;
revoke all on function private.e01_event_media_gate() from public,anon,authenticated;
create trigger e01_event_media_attach before insert or update of gallery_urls,photo_url on public.flash_events for each row execute function private.e01_event_media_gate();
create function public.e01_finalize_event_gallery(p_actor uuid,p_ids uuid[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare g jsonb; saved public.flash_events; urls text[]; v_receipt jsonb;
begin
 g:=private.r10_lock_gallery(p_actor,p_ids,'event');
 if g ? 'receipt' then return g->'receipt';end if;
 urls:=array(select jsonb_array_elements_text(g->'urls'));
 saved:=private.e01_insert_event(p_actor,p_ids[1],g->'payload',urls);
 v_receipt:=private.e01_event_projection(saved.id);
 update private.r10_media_intents set state='attached',receipt=v_receipt where id=any(p_ids);
 return v_receipt;
end $$;

create function public.e01_manage_event(p_actor uuid,p_id uuid,p_cancel boolean,p_payload jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.flash_events; cap integer; s timestamptz; t timestamptz;
begin
 if p_actor is null or auth.uid() is distinct from p_actor or p_cancel is null then raise exception 'Account changed' using errcode='42501';end if;
 select * into e from public.flash_events where id=p_id and kind='official' for update;
 if not found or not (e.created_by=p_actor or (e.business_id is not null and private.d09_can_publish(p_actor,e.business_id,e.place_id,true))) then raise exception 'Event unavailable' using errcode='42501';end if;
 if p_cancel then
  if e.cancelled_at is null then update public.flash_events set cancelled_at=clock_timestamp() where id=p_id;end if;
 else
  if e.cancelled_at is not null or e.hidden_at is not null or e.ends_at<=clock_timestamp() or not private.d09_can_publish(p_actor,e.business_id,e.place_id,true) then raise exception 'Event cannot be edited' using errcode='42501';end if;
  cap:=(p_payload->>'max_capacity')::integer;s:=(p_payload->>'starts_at')::timestamptz;t:=(p_payload->>'ends_at')::timestamptz;
  if length(trim(coalesce(p_payload->>'title',''))) not between 1 and 150 or length(coalesce(p_payload->>'description',''))>4000
  or coalesce(p_payload->>'category','') not in('MUSIC','ART & CULTURE','ELECTRONIC','ACOUSTIC','NIGHTLIFE','COMMUNITY','FESTIVAL','OTHER')
  or cap is null or cap not between 1 and 100000 or cap<(select count(*) from public.flash_event_rsvps where event_id=p_id)
  or s is null or t is null or t<=s or t<=clock_timestamp() or length(coalesce(p_payload->>'admission_details',''))>500 then raise exception 'Invalid event changes' using errcode='22023';end if;
  update public.flash_events set title=trim(p_payload->>'title'),description=trim(coalesce(p_payload->>'description','')),category=p_payload->>'category',starts_at=s,ends_at=t,max_capacity=cap,admission_kind=p_payload->>'admission_kind',admission_amount=nullif(p_payload->>'admission_amount','')::numeric,admission_currency=nullif(p_payload->>'admission_currency',''),admission_details=trim(coalesce(p_payload->>'admission_details','')),featured_alert=coalesce((p_payload->>'featured_alert')::boolean,false) where id=p_id;
 end if;
 return private.e01_event_projection(p_id);
end $$;

-- Single row-locked RSVP owner. Keep explicit legacy join/leave, fence old toggles.
create function private.e01_event_rsvp(p_actor uuid,p_id uuid,p_attending boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.flash_events; creator uuid; attending boolean; n bigint;
begin
 if p_actor is null or auth.uid() is distinct from p_actor or p_attending is null then raise exception 'Account changed' using errcode='42501';end if;
 select created_by into creator from public.flash_events where id=p_id;
 if not found then return jsonb_build_object('success',false,'error','Event unavailable');end if;
 if creator is not null and creator<>p_actor then perform safety.drift_pair_lock(creator::text,p_actor::text);end if;
 select * into e from public.flash_events where id=p_id for update;
 if not found then return jsonb_build_object('success',false,'error','Event unavailable');end if;
 attending:=exists(select 1 from public.flash_event_rsvps where event_id=p_id and user_id=p_actor);
 select count(*) into n from public.flash_event_rsvps where event_id=p_id;
 if p_attending and not attending then
  if e.cancelled_at is not null or e.hidden_at is not null or e.ends_at<=clock_timestamp() or
   (e.kind='official' and not private.e01_visible(e.place_id,e.created_by)) or
   (e.created_by is not null and safety.blocked_pair(p_actor::text,e.created_by::text)) or
   exists(select 1 from public.account_safety where auth_user_id in (p_actor,e.created_by) and suspended_until>clock_timestamp()) then
   return jsonb_build_object('success',false,'error','Event unavailable or expired');end if;
  if e.max_capacity is not null and n>=e.max_capacity then return jsonb_build_object('success',false,'error','Event is full');end if;
  insert into public.flash_event_rsvps(event_id,user_id) values(p_id,p_actor);
 elsif not p_attending and attending then delete from public.flash_event_rsvps where event_id=p_id and user_id=p_actor;end if;
 return jsonb_build_object('success',true,'is_attending',exists(select 1 from public.flash_event_rsvps where event_id=p_id and user_id=p_actor),'attendee_count',(select count(*) from public.flash_event_rsvps where event_id=p_id),'status',case when p_attending then case when attending then 'already_joined' else 'joined' end else 'cancelled' end);
end $$;
revoke all on function private.e01_event_rsvp(uuid,uuid,boolean) from public,anon,authenticated;
create function public.e01_set_event_rsvp(p_actor uuid,p_id uuid,p_attending boolean) returns jsonb language sql security definer set search_path='' as $$
 select private.e01_event_rsvp(p_actor,p_id,p_attending)
$$;
create or replace function public.join_flash_event(p_event_id uuid) returns jsonb language sql security definer set search_path='' as $$
 select private.e01_event_rsvp(auth.uid(),p_event_id,true)
$$;
create or replace function public.cancel_flash_event_rsvp(p_event_id uuid) returns jsonb language sql security definer set search_path='' as $$
 select private.e01_event_rsvp(auth.uid(),p_event_id,false)
$$;
create or replace function public.rsvp_flash_event(p_event_id uuid) returns jsonb language sql security definer set search_path='' as $$
 select jsonb_build_object('success',false,'error','Refresh the app to RSVP or cancel explicitly.')
$$;
create function public.e01_set_event_saved(p_actor uuid,p_id uuid,p_saved boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare e public.flash_events;
begin
 if p_actor is null or auth.uid() is distinct from p_actor or p_saved is null then raise exception 'Account changed' using errcode='42501';end if;
 if p_saved then
  if exists(select 1 from public.account_safety where auth_user_id=p_actor and suspended_until>clock_timestamp()) then raise exception 'Account suspended' using errcode='42501';end if;
  select * into e from public.flash_events where id=p_id and kind='official' for share;
  if not found or e.hidden_at is not null or e.cancelled_at is not null or not private.e01_visible(e.place_id,e.created_by) then raise exception 'Event unavailable' using errcode='42501';end if;
  insert into public.event_saves(actor,event_id) values(p_actor,p_id) on conflict do nothing;
 else delete from public.event_saves where actor=p_actor and event_id=p_id;end if;
 return exists(select 1 from public.event_saves where actor=p_actor and event_id=p_id);
end $$;

-- D21 reports and moderation invoke D11's hide command, retaining historical RSVP/media.
create function private.e01_hide_event(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin perform safety.require_moderator();update public.flash_events set hidden_at=coalesce(hidden_at,clock_timestamp()) where id=p_id and kind='official';end $$;
revoke all on function private.e01_hide_event(uuid) from public,anon,authenticated;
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

revoke all on function public.e01_list_events(text,uuid),public.e01_publish_event(uuid,uuid,jsonb),public.e01_finalize_event_gallery(uuid,uuid[]),public.e01_manage_event(uuid,uuid,boolean,jsonb),public.e01_set_event_rsvp(uuid,uuid,boolean),public.e01_set_event_saved(uuid,uuid,boolean),public.join_flash_event(uuid),public.cancel_flash_event_rsvp(uuid),public.rsvp_flash_event(uuid) from public,anon,authenticated;
grant execute on function public.e01_list_events(text,uuid) to anon,authenticated;
grant execute on function public.e01_publish_event(uuid,uuid,jsonb),public.e01_finalize_event_gallery(uuid,uuid[]),public.e01_manage_event(uuid,uuid,boolean,jsonb),public.e01_set_event_rsvp(uuid,uuid,boolean),public.e01_set_event_saved(uuid,uuid,boolean),public.join_flash_event(uuid),public.cancel_flash_event_rsvp(uuid),public.rsvp_flash_event(uuid) to authenticated;
commit;
