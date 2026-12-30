-- R01: new anonymous Drift attachments use a private bucket. Existing shared
-- drift_media objects are NOT moved: the approved cutover must resolve legacy
-- public links shared with D12 before release.
begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('drift-private-media','drift-private-media',false,5242880,array['image/jpeg','image/png','image/webp','audio/webm','audio/ogg','audio/mp4']);
create policy drift_private_media_upload on storage.objects for insert to authenticated
  with check(bucket_id='drift-private-media' and owner_id=auth.uid()::text and name ~ '^[0-9a-f-]{36}\.(jpg|png|webp|webm|ogg|m4a)$');
create function safety.drift_media_read_allowed(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and (
    exists(select 1 from public.drift_messages m where m.media_url='drift-private:'||p_path and m.expires_at>now()
      and m.sender_user_id<>all(safety.hidden_ids()))
    or exists(select 1 from public.drift_private_messages m where m.media_url='drift-private:'||p_path and m.expires_at>now()
      and public.vq_in_drift_thread(m.thread_id) and m.sender_user_id<>all(safety.hidden_ids()))
    or (public.vq_is_platform_admin() and exists(select 1 from public.reports r where r.status='open' and r.subject_type in ('drift_message','drift_private_message')
      and r.evidence->>'image'='drift-private:'||p_path))
  )
$$;
revoke all on function safety.drift_media_read_allowed(text) from public,anon;
grant execute on function safety.drift_media_read_allowed(text) to authenticated;
create policy drift_private_media_read on storage.objects for select to authenticated
  using(bucket_id='drift-private-media' and owner_id=auth.uid()::text);
-- Only the authenticated edge signer consumes this bounded boolean/path projection.
-- Other users never receive storage object owner metadata.
create function public.rpc_drift_media_paths(p_paths text[]) returns text[]
language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(p), '{}') from (select distinct p from unnest(p_paths) p limit 200) x
  where auth.uid() is not null and (safety.drift_media_read_allowed(p) or exists(select 1 from storage.objects o where o.bucket_id='drift-private-media' and o.name=p and o.owner_id=auth.uid()::text))
$$;
revoke all on function public.rpc_drift_media_paths(text[]) from public,anon;
grant execute on function public.rpc_drift_media_paths(text[]) to authenticated;
create function safety.drift_media_guard() returns trigger
language plpgsql security definer set search_path='' as $$
declare path text; mime text; size_text text;
begin
  if new.media_url is null then return new; end if;
  if auth.uid() is null or new.media_url not like 'drift-private:%' then
    raise exception 'Private Drift attachment required' using errcode='42501';
  end if;
  path:=substr(new.media_url,length('drift-private:')+1);
  select metadata->>'mimetype',metadata->>'size' into mime,size_text from storage.objects
    where bucket_id='drift-private-media' and name=path and owner_id=auth.uid()::text for key share;
  if not found or size_text is null or size_text !~ '^[0-9]{1,10}$' then raise exception 'Attachment unavailable' using errcode='42501'; end if;
  if size_text::bigint not between 1 and 5242880 or not coalesce((
    (new.media_type='photo' and mime in ('image/jpeg','image/png','image/webp')) or
    (new.media_type='voice' and mime in ('audio/webm','audio/ogg','audio/mp4'))),false) then
    raise exception 'Invalid Drift attachment' using errcode='22023';
  end if;
  return new;
end $$;
revoke all on function safety.drift_media_guard() from public,anon,authenticated;
create trigger drift_media_guard before insert on public.drift_messages for each row execute function safety.drift_media_guard();
create trigger drift_media_guard before insert on public.drift_private_messages for each row execute function safety.drift_media_guard();
commit;
