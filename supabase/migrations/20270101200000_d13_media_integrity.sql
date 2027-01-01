-- D13: fail-closed actual-byte attestation for every new R10 attachment.
-- Existing attached receipts remain valid. No new media store or business writer.
begin;
alter table private.r10_media_intents add column verified_object_id uuid,
 add column cleanup_retry_at timestamptz;
create index d13_media_cleanup_due on private.r10_media_intents(created_at,id)
 where state in ('staged','cleaning','cleaned');

-- Only service-role Edge code can inspect the staged object candidate and
-- record the digest it independently calculated by downloading actual bytes.
create function public.d13_verification_candidate(p_actor uuid,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare i private.r10_media_intents; o storage.objects;
begin
 select * into i from private.r10_media_intents where actor=p_actor and id=p_id;
 if not found then return null;end if;
 if i.state='attached' then return jsonb_build_object('status','attached');end if;
 if i.state<>'staged' then return null;end if;
 select * into o from storage.objects where bucket_id=i.bucket and name=i.path and owner_id=p_actor::text;
 if not found or o.metadata->>'mimetype' is distinct from i.mime or o.metadata->>'size' is distinct from i.bytes::text then return null;end if;
 if i.verified_object_id=o.id then return jsonb_build_object('status','verified');end if;
 return jsonb_build_object('status','staged','bucket',i.bucket,'path',i.path,'object_id',o.id,'bytes',i.bytes,'digest',i.digest,'mime',i.mime);
end $$;
create function public.d13_attest_media(p_actor uuid,p_id uuid,p_object_id uuid,p_digest text)
returns boolean language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; obj uuid;
begin
 select * into i from private.r10_media_intents where actor=p_actor and id=p_id for update;
 if not found then return false;end if;
 if i.state<>'staged' or p_object_id is null or p_digest is distinct from i.digest then return false;end if;
 select id into obj from storage.objects
 where bucket_id=i.bucket and name=i.path and owner_id=p_actor::text
 and metadata->>'mimetype'=i.mime and metadata->>'size'=i.bytes::text for share;
 if obj is distinct from p_object_id then return false;end if;
 update private.r10_media_intents set verified_object_id=obj where id=i.id;
 return true;
end $$;
revoke all on function public.d13_verification_candidate(uuid,uuid),public.d13_attest_media(uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.d13_verification_candidate(uuid,uuid),public.d13_attest_media(uuid,uuid,uuid,text) to service_role;

-- All existing single and gallery finalizers share the committing transition.
-- Tie attestation to the same Storage object UUID, not a client URL or MIME alone.
create function private.d13_require_attested_object() returns trigger language plpgsql security definer set search_path='' as $$
declare obj uuid;
begin
 if new.state='committing' and old.state is distinct from new.state then
  select id into obj from storage.objects where bucket_id=new.bucket and name=new.path
  and owner_id=new.actor::text and metadata->>'mimetype'=new.mime and metadata->>'size'=new.bytes::text for share;
  if obj is null or new.verified_object_id is distinct from obj then
   raise exception 'Selected image requires server byte verification. Refresh and retry.' using errcode='22023';
  end if;
 end if;
 return new;
end $$;
revoke all on function private.d13_require_attested_object() from public,anon,authenticated;
create trigger d13_attested_commit before update of state on private.r10_media_intents
 for each row execute function private.d13_require_attested_object();

-- Managed paths cannot be overwritten, moved to/from or renamed by normal
-- clients even if an unrelated permissive Storage UPDATE policy is added later.
create function private.d13_managed_path(p_bucket text,p_path text)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.r10_media_intents where bucket=p_bucket and path=p_path);
$$;
revoke all on function private.d13_managed_path(text,text) from public,anon,authenticated;
grant execute on function private.d13_managed_path(text,text) to anon,authenticated;
create policy d13_managed_object_immutable on storage.objects as restrictive for update to anon,authenticated
 using(not private.d13_managed_path(bucket_id,name)) with check(not private.d13_managed_path(bucket_id,name));

-- Reuse the existing reference predicate in both actor and service cleanup.
-- Strip query/fragment suffixes from public Storage URLs; all generated D13
-- object paths are canonical and contain no query/fragment delimiter.
create function private.d13_vibe_path(p_url text) returns text
language sql immutable strict set search_path='' as $$
 select nullif(regexp_replace(split_part(p_url,'/storage/v1/object/public/vibe-media/',2),'[?#].*$',''),'');
$$;
revoke all on function private.d13_vibe_path(text) from public,anon,authenticated;
create or replace function private.r10_referenced(p_bucket text,p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.guardian_selfie_proofs where private_storage_path=p_path)
 or exists(select 1 from public.trail_media where object_path=p_path)
 or exists(select 1 from public.place_meetups where private.d13_vibe_path(photo_url)=p_path)
 or exists(select 1 from public.place_meetups m cross join lateral unnest(m.gallery_urls) url where private.d13_vibe_path(url)=p_path)
 or exists(select 1 from public.flash_events where private.d13_vibe_path(photo_url)=p_path)
 or exists(select 1 from public.flash_events e cross join lateral unnest(e.gallery_urls) url where private.d13_vibe_path(url)=p_path)
 or exists(select 1 from public.vibe_flash_events where private.d13_vibe_path(photo_url)=p_path)
 or (p_bucket='vibe-media' and (
 exists(select 1 from public.vibe_posts where private.d13_vibe_path(image_url)=p_path or private.d13_vibe_path(selfie_url)=p_path or private.d13_vibe_path(avatar_url)=p_path)
 or exists(select 1 from public.vibe_trails where private.d13_vibe_path(image_url)=p_path)
 or exists(select 1 from public.places where private.d13_vibe_path(image_url)=p_path)));
$$;

-- Public Share, Place and Trail cover URLs may reuse attached D13 objects, but
-- must not newly reference an unfinished draft or a claimed/deleted object.
-- Historical unchanged URLs are not rewritten. Lock the owning intent to
-- serialize this check against cleanup, which never deletes an attached intent.
create function private.d13_external_reference_gate() returns trigger language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents; field_name text; v_path text;
begin
 foreach field_name in array tg_argv loop
  if tg_op='UPDATE' then
   if (to_jsonb(new)->>field_name) is not distinct from (to_jsonb(old)->>field_name) then continue;end if;
  end if;
  v_path:=private.d13_vibe_path(to_jsonb(new)->>field_name);
  if v_path is null then continue;end if;
  select m.* into i from private.r10_media_intents m where m.bucket='vibe-media' and m.path=v_path for share;
  if found and i.state<>'attached' then raise exception 'Only attached media can be reused.' using errcode='22023';end if;
 end loop;
 return new;
end $$;
revoke all on function private.d13_external_reference_gate() from public,anon,authenticated;
create trigger d13_post_media_reuse before insert or update of image_url,selfie_url,avatar_url on public.vibe_posts for each row execute function private.d13_external_reference_gate('image_url','selfie_url','avatar_url');
create trigger d13_trail_media_reuse before insert or update of image_url on public.vibe_trails for each row execute function private.d13_external_reference_gate('image_url');
create trigger d13_place_media_reuse before insert or update of image_url on public.places for each row execute function private.d13_external_reference_gate('image_url');

-- Bounded, role-restricted job claims the existing durable cleanup states.
-- The caller removes bytes only through Storage API and then confirms absence.
-- No transaction remains open during the network operation; an authorized
-- reference or attachment can never be created after the cleanup claim.
create function public.d13_claim_cleanup_batch()
returns table(intent_id uuid,storage_bucket text,object_path text)
language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents;
begin
 for i in select m.* from private.r10_media_intents m
 where (m.cleanup_retry_at is null or m.cleanup_retry_at<=clock_timestamp())
 and (m.state='cleaning' or (m.state='staged' and m.created_at<clock_timestamp()-interval '24 hours')
 or (m.state='cleaned' and exists(select 1 from storage.objects o where o.bucket_id=m.bucket and o.name=m.path)))
 and not private.r10_referenced(m.bucket,m.path)
 and not exists(select 1 from storage.objects o where o.bucket_id=m.bucket and o.name=m.path and o.owner_id is distinct from m.actor::text)
 order by m.created_at,m.id limit 10 for update of m skip locked loop
  if i.state='attached' or private.r10_referenced(i.bucket,i.path) or
   exists(select 1 from storage.objects o where o.bucket_id=i.bucket and o.name=i.path and o.owner_id is distinct from i.actor::text) then continue;end if;
  -- A delayed upload cannot acquire the intent after this state change.
  update private.r10_media_intents set state='cleaning',cleanup_retry_at=clock_timestamp()+interval '10 minutes' where id=i.id;
  intent_id:=i.id;storage_bucket:=i.bucket;object_path:=i.path;return next;
 end loop;
end $$;
create function public.d13_finish_cleanup(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare i private.r10_media_intents;
begin
 select * into i from private.r10_media_intents where id=p_id for update;
 if not found then return false;end if;
 if i.state not in ('cleaning','cleaned') or private.r10_referenced(i.bucket,i.path)
 or exists(select 1 from storage.objects where bucket_id=i.bucket and name=i.path) then return false;end if;
 update private.r10_media_intents set state='cleaned',cleanup_retry_at=null where id=i.id;
 return true;
end $$;
revoke all on function public.d13_claim_cleanup_batch(),public.d13_finish_cleanup(uuid) from public,anon,authenticated;
grant execute on function public.d13_claim_cleanup_batch(),public.d13_finish_cleanup(uuid) to service_role;
commit;
