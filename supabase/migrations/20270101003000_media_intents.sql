-- R10: one actor-owned, immutable media publication intent; existing domain rows remain canonical.
begin;
-- The baseline replay omits column grants from the original D06 gallery
-- migration. Restore exactly its public projection, never the owner column.
grant select(id,trail_id,object_path,sort_order,is_cover,created_at) on public.trail_media to anon,authenticated;
create table private.r10_media_intents (
 id uuid primary key, actor uuid not null references auth.users(id) on delete cascade,
 domain text not null check(domain in ('guardian','meetup','flash','trail')),
 payload jsonb not null, bucket text not null, path text not null unique,
 mime text not null, bytes bigint not null, digest text not null,
 state text not null default 'staged' check(state in ('staged','committing','attached','cleaning','cleaned')),
 receipt jsonb, created_at timestamptz not null default clock_timestamp()
);
alter table private.r10_media_intents enable row level security;
revoke all on private.r10_media_intents from public, anon, authenticated;
create index r10_media_actor_state on private.r10_media_intents(actor,state,created_at);

create function public.r10_begin_media(p_actor uuid,p_id uuid,p_domain text,p_payload jsonb,p_mime text,p_bytes bigint,p_digest text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; ext text; b text; object_path text;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501'; end if;
 if p_id is null or p_payload is null or jsonb_typeof(p_payload)<>'object' or length(p_payload::text)>24000 or
    p_bytes is null or p_bytes not between 1 and 5242880 or p_digest is null or p_digest !~ '^[0-9a-f]{64}$' then
  raise exception 'Invalid media intent' using errcode='22023';
 end if;
 ext:=case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png' when 'image/webp' then 'webp' end;
 if ext is null or (p_domain='guardian' and ext<>'jpg') then raise exception 'Unsupported image type' using errcode='22023';end if;
 b:=case when p_domain in ('guardian','trail') then 'media' else 'vibe-media' end;
 object_path:=case p_domain
 when 'guardian' then p_actor::text||'/guardians/r10-'||p_id||'.'||ext
 when 'trail' then p_actor::text||'/trails/'||(p_payload->>'trail_id')||'/r10-'||p_id||'.'||ext
 when 'meetup' then 'meetups/r10/'||p_actor||'/'||p_id||'.'||ext
 when 'flash' then 'vibe_flashes/r10/'||p_actor||'/'||p_id||'.'||ext end;
 if object_path is null or (p_domain='trail' and (p_payload->>'trail_id' is null or p_payload->>'trail_id' !~ '^[A-Za-z0-9_-]+$')) then raise exception 'Invalid destination' using errcode='22023';end if;
 insert into private.r10_media_intents(id,actor,domain,payload,bucket,path,mime,bytes,digest)
 values(p_id,p_actor,p_domain,p_payload,b,object_path,p_mime,p_bytes,p_digest) on conflict(id) do nothing;
 select * into i from private.r10_media_intents where id=p_id for update;
 if i.actor<>p_actor or i.domain<>p_domain or i.payload<>p_payload or i.mime<>p_mime or i.bytes<>p_bytes or i.digest<>p_digest then
 raise exception 'Intent does not match confirmed content' using errcode='42501';end if;
 return jsonb_build_object('id',i.id,'bucket',i.bucket,'path',i.path,'state',i.state,'receipt',i.receipt);
end $$;

create function public.r10_media_status(p_actor uuid,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare i private.r10_media_intents;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 select * into i from private.r10_media_intents where id=p_id and actor=p_actor;
 if not found then return null;end if;
 return jsonb_build_object('id',i.id,'bucket',i.bucket,'path',i.path,'state',i.state,'receipt',i.receipt);
end $$;

-- Broad legacy Storage policies are constrained only for these four upload paths.
-- Lock the same intent during metadata creation and cleanup claim. Other buckets untouched.
create function private.r10_upload_allowed(p_bucket text,p_path text) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare i private.r10_media_intents;
begin
 if not ((p_bucket='media' and split_part(p_path,'/',2) in ('guardians','trails')) or
         (p_bucket='vibe-media' and split_part(p_path,'/',1) in ('meetups','vibe_flashes'))) then return true;end if;
 select * into i from private.r10_media_intents where bucket=p_bucket and path=p_path and actor=auth.uid() for update;
 return found and i.state='staged';
end $$;
create function private.r10_referenced(p_bucket text,p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.guardian_selfie_proofs where private_storage_path=p_path)
 or exists(select 1 from public.trail_media where object_path=p_path)
 or exists(select 1 from public.place_meetups where split_part(photo_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.vibe_flash_events where split_part(photo_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or (p_bucket='vibe-media' and (exists(select 1 from public.vibe_posts where split_part(image_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.vibe_trails where split_part(image_url,'/storage/v1/object/public/vibe-media/',2)=p_path)
 or exists(select 1 from public.places where split_part(image_url,'/storage/v1/object/public/vibe-media/',2)=p_path)))
$$;
revoke all on function private.r10_referenced(text,text) from public,anon,authenticated;
create function private.r10_delete_allowed(p_bucket text,p_path text) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare i private.r10_media_intents;
begin
 select * into i from private.r10_media_intents where bucket=p_bucket and path=p_path;
 if not found then return true;end if;
 return i.actor=auth.uid() and i.state='cleaning' and not private.r10_referenced(i.bucket,i.path);
end $$;
revoke all on function private.r10_upload_allowed(text,text),private.r10_delete_allowed(text,text) from public,anon,authenticated;
grant execute on function private.r10_upload_allowed(text,text),private.r10_delete_allowed(text,text) to authenticated;
create policy r10_media_stage_gate on storage.objects as restrictive for insert to authenticated
 with check(private.r10_upload_allowed(bucket_id,name));
create policy r10_media_delete_gate on storage.objects as restrictive for delete to authenticated
 using(private.r10_delete_allowed(bucket_id,name));
create function private.r10_claimed_object(p_bucket text,p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.r10_media_intents i where i.bucket=p_bucket and i.path=p_path and i.actor=auth.uid() and i.state='cleaning')
$$;
revoke all on function private.r10_claimed_object(text,text) from public,anon,authenticated;
grant execute on function private.r10_claimed_object(text,text) to authenticated;
create policy r10_claimed_media_delete on storage.objects for delete to authenticated
 using(owner_id=auth.uid()::text and private.r10_claimed_object(bucket_id,name));

-- Guard direct business writers too. Existing rows and pre-R10 private proof paths stay intact.
create function private.r10_attachment_gate() returns trigger
language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; v_path text; d text; v text;
begin
 if auth.uid() is null then return new;end if;
 if tg_table_name='guardian_selfie_proofs' then
   v_path:=new.private_storage_path;d:='guardian';
 elsif tg_table_name='trail_media' then
   if tg_op='UPDATE' and new.object_path is not distinct from old.object_path then return new;end if;
   v_path:=new.object_path;d:='trail';
 else
   if tg_op='UPDATE' and new.photo_url is not distinct from old.photo_url then return new;end if;
   v:=new.photo_url;
   if v is null then return new;end if;
   if v ~* '^data:' then raise exception 'Upload the selected image first' using errcode='22023';end if;
   if position('/storage/v1/object/public/vibe-media/' in v)=0 then raise exception 'Managed media intent required' using errcode='42501';end if;
   v_path:=split_part(v,'/storage/v1/object/public/vibe-media/',2);
   d:=case tg_table_name when 'place_meetups' then 'meetup' else 'flash' end;
 end if;
 select * into i from private.r10_media_intents m where m.path=v_path;
 if not found then
   if d in ('guardian','trail') and v_path !~ '/r10-[0-9a-f-]+[.](jpg|png|webp)$' then return new;end if;
   raise exception 'Managed media intent required' using errcode='42501';
 end if;
 if i.actor<>auth.uid() or i.domain<>d or i.state<>'committing' then raise exception 'Media is not attachable' using errcode='42501';end if;
 if d='guardian' then
  if new.profile_id is distinct from (i.payload->>'profile_id') then raise exception 'Wrong Guardian' using errcode='42501';end if;
 elsif d='trail' then
  if new.trail_id is distinct from (i.payload->>'trail_id') then raise exception 'Wrong Trail' using errcode='42501';end if;
 else
  if new.id is distinct from i.id then raise exception 'Wrong gathering' using errcode='42501';end if;
 end if;
 return new;
end $$;
revoke all on function private.r10_attachment_gate() from public,anon,authenticated;
create trigger r10_guardian_attach before insert or update of private_storage_path on public.guardian_selfie_proofs for each row execute function private.r10_attachment_gate();
create trigger r10_trail_attach before insert or update of object_path on public.trail_media for each row execute function private.r10_attachment_gate();
create trigger r10_meetup_attach before insert or update of photo_url on public.place_meetups for each row execute function private.r10_attachment_gate();
create trigger r10_flash_attach before insert or update of photo_url on public.vibe_flash_events for each row execute function private.r10_attachment_gate();

create function public.r10_finalize_media(p_actor uuid,p_id uuid,p_public_url text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; o storage.objects; p jsonb; saved jsonb; issuer text; canonical_url text; m public.place_meetups; f public.vibe_flash_events; g public.guardian_profiles; t public.trail_media;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 select * into i from private.r10_media_intents where id=p_id and actor=p_actor for update;
 if not found then raise exception 'Unknown media intent' using errcode='42501';end if;
 if i.state='attached' then return i.receipt;end if;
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

create function public.r10_claim_media_cleanup(p_actor uuid,p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 select * into i from private.r10_media_intents where id=p_id and actor=p_actor for update;
 if not found then return null;end if;
 if i.state='attached' then return jsonb_build_object('state',i.state,'receipt',i.receipt);end if;
 if i.state='cleaned' and not exists(select 1 from storage.objects where bucket_id=i.bucket and name=i.path) then return jsonb_build_object('state','cleaned');end if;
 if i.state not in ('staged','cleaning','cleaned') then raise exception 'Intent busy' using errcode='22023';end if;
 -- Conservative reference check also protects pre-existing/shared paths if one was imported.
 if private.r10_referenced(i.bucket,i.path) then
   return jsonb_build_object('state','referenced');end if;
 update private.r10_media_intents set state='cleaning' where id=p_id;
 return jsonb_build_object('state','cleaning','id',i.id,'bucket',i.bucket,'path',i.path);
end $$;
create function public.r10_finish_media_cleanup(p_actor uuid,p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents;
begin
 if auth.uid() is null or auth.uid() is distinct from p_actor then raise exception 'Account changed' using errcode='42501';end if;
 select * into i from private.r10_media_intents where id=p_id and actor=p_actor for update;
 if not found then return false;end if;
 if i.state='cleaned' then return true;end if;
 if i.state<>'cleaning' or exists(select 1 from storage.objects where bucket_id=i.bucket and name=i.path) then return false;end if;
 update private.r10_media_intents set state='cleaned' where id=p_id;
 return true;
end $$;
create function public.r10_pending_media_cleanup(p_actor uuid) returns table(id uuid)
language sql stable security definer set search_path='' as $$
 select i.id from private.r10_media_intents i where auth.uid()=p_actor and i.actor=p_actor
 and (i.state='cleaning' or (i.state='cleaned' and exists(select 1 from storage.objects o where o.bucket_id=i.bucket and o.name=i.path)) or (i.state='staged' and i.created_at<clock_timestamp()-interval '24 hours'))
 order by i.created_at limit 10
$$;
revoke all on function public.r10_begin_media(uuid,uuid,text,jsonb,text,bigint,text),public.r10_media_status(uuid,uuid),public.r10_finalize_media(uuid,uuid,text),public.r10_claim_media_cleanup(uuid,uuid),public.r10_finish_media_cleanup(uuid,uuid),public.r10_pending_media_cleanup(uuid) from public,anon,authenticated;
grant execute on function public.r10_begin_media(uuid,uuid,text,jsonb,text,bigint,text),public.r10_media_status(uuid,uuid),public.r10_finalize_media(uuid,uuid,text),public.r10_claim_media_cleanup(uuid,uuid),public.r10_finish_media_cleanup(uuid,uuid),public.r10_pending_media_cleanup(uuid) to authenticated;
commit;
