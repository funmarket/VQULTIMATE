-- D14: private attachments on the existing direct message record; no parallel conversation.
alter table public.direct_messages add column attachment jsonb;
create unique index direct_messages_attachment_path_unique
  on public.direct_messages ((attachment->>'path')) where attachment is not null;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('pulse-dm-media','pulse-dm-media',false,5242880,
  array['image/jpeg','image/png','image/webp','application/pdf','audio/webm','audio/ogg','audio/mp4']);

-- The caller may prepare a path only for their own upload and an existing recipient.
create function public.rpc_dm_attachment_path(p_other text, p_message_id text, p_mime text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_other text := safety.key(p_other);
  v_ext text := case p_mime when 'image/jpeg' then 'jpg' when 'image/png' then 'png'
    when 'image/webp' then 'webp' when 'application/pdf' then 'pdf'
    when 'audio/webm' then 'webm' when 'audio/ogg' then 'ogg' when 'audio/mp4' then 'm4a' end;
begin
  if v_uid is null or v_other is null or not exists (select 1 from auth.users where id::text=v_other)
    or safety.blocked_pair(v_uid::text,v_other)
    or (public.rpc_dm_pair_state(p_other)->>'state') not in ('open','request_received','declined_received') then
    raise exception 'Attachment not permitted' using errcode='42501';
  end if;
  if v_ext is null or p_message_id is null or p_message_id !~ '^dm_[0-9a-f-]{36}$' then
    raise exception 'Invalid attachment' using errcode='22023';
  end if;
  return v_uid::text || '/' || v_other || '/' || p_message_id || '.' || v_ext;
end $$;
revoke all on function public.rpc_dm_attachment_path(text,text,text) from public,anon;
grant execute on function public.rpc_dm_attachment_path(text,text,text) to authenticated;

create policy pulse_dm_media_upload on storage.objects for insert to authenticated
  with check (bucket_id='pulse-dm-media' and owner_id=(select auth.uid())::text
    and split_part(name,'/',1)=(select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/dm_[0-9a-f-]{36}\.(jpg|png|webp|pdf|webm|ogg|m4a)$');

-- Even a guessed object path requires the persisted message's existing participant RLS.
create policy pulse_dm_media_read on storage.objects for select to authenticated
  using (bucket_id='pulse-dm-media' and (
    owner_id=(select auth.uid())::text
    or exists (select 1 from public.direct_messages d where d.attachment->>'path'=name)
  ));
-- Serialize cleanup and attachment registration. A volatile helper rereads after the lock.
create function safety.dm_media_can_delete(p_path text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
begin
  if auth.uid() is null or split_part(p_path,'/',1)<>auth.uid()::text then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('pulse-dm-media:'||p_path,0));
  return not exists(select 1 from public.direct_messages d where d.attachment->>'path'=p_path);
end $$;
revoke all on function safety.dm_media_can_delete(text) from public,anon;
grant execute on function safety.dm_media_can_delete(text) to authenticated;
-- Failed uploads can be cleaned by the uploader. Published objects cannot be deleted through this grant.
create policy pulse_dm_media_unattached_delete on storage.objects for delete to authenticated
  using (bucket_id='pulse-dm-media' and owner_id=(select auth.uid())::text
    and safety.dm_media_can_delete(name));

create function safety.dm_attachment_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_path text; v_mime text; v_name text; v_meta jsonb; v_size bigint;
begin
  if new.attachment is null then return new; end if;
  if jsonb_typeof(new.attachment)<>'object' or
     (new.attachment - array['path','mime','name','size']) <> '{}'::jsonb then
    raise exception 'Invalid message attachment' using errcode='22023';
  end if;
  v_path := new.attachment->>'path'; v_mime := new.attachment->>'mime'; v_name := new.attachment->>'name';
  if auth.uid() is null or not new.sender_id=any(public.vq_my_ids()) or
     v_path is distinct from public.rpc_dm_attachment_path(new.recipient_id,new.id,v_mime)
     or v_name is null or length(v_name) not between 1 and 120 or v_name ~ '[[:cntrl:]/\\]' then
    raise exception 'Invalid message attachment' using errcode='42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pulse-dm-media:'||v_path,0));
  select o.metadata into v_meta from storage.objects o
  where o.bucket_id='pulse-dm-media' and o.name=v_path and o.owner_id=auth.uid()::text for key share;
  if not found or (v_meta->>'mimetype') is distinct from v_mime or coalesce(v_meta->>'size','') !~ '^[0-9]{1,10}$' then
    raise exception 'Uploaded attachment not found or invalid' using errcode='22023';
  end if;
  v_size := (v_meta->>'size')::bigint;
  if v_size not between 1 and 5242880 then raise exception 'Attachment exceeds 5 MB' using errcode='22023'; end if;
  -- Only server-observed file size is kept; never trust the client claim.
  new.attachment := jsonb_build_object('path',v_path,'mime',v_mime,'name',v_name,'size',v_size);
  return new;
end $$;
revoke all on function safety.dm_attachment_guard() from public,anon,authenticated;
create trigger z_dm_attachment_guard before insert on public.direct_messages
  for each row execute function safety.dm_attachment_guard();

-- Account erasure already removes conversations from both parties. The path carries
-- both canonical auth IDs so the existing storage erasure loop also removes those media.
create or replace function public.vq_account_files(p_account_id uuid) returns table(bucket_id text, name text)
language sql stable security definer set search_path = '' as $$
  select o.bucket_id,o.name from storage.objects o
  where o.owner_id=p_account_id::text or split_part(o.name,'/',1)=p_account_id::text
    or (o.bucket_id='pulse-dm-media' and split_part(o.name,'/',2)=p_account_id::text)
  limit 1000
$$;

-- Reported attachment evidence is only visible to the existing platform moderator.
create function safety.capture_dm_attachment_report() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_attachment jsonb;
begin
  if new.subject_type='direct_message' and new.reporter_id=auth.uid() then
    select d.attachment into v_attachment from public.direct_messages d where d.id=new.subject_id
      and (d.sender_id=any(public.vq_my_ids()) or d.recipient_id=any(public.vq_my_ids()));
    if v_attachment is not null then new.evidence := new.evidence || jsonb_build_object('attachment',v_attachment); end if;
  end if;
  return new;
end $$;
revoke all on function safety.capture_dm_attachment_report() from public,anon,authenticated;
create trigger capture_dm_attachment_report before insert on public.reports
  for each row execute function safety.capture_dm_attachment_report();
create function safety.dm_reported_attachment_allowed(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and public.vq_is_platform_admin() and exists (
    select 1 from public.reports r where r.subject_type='direct_message' and r.status='open'
      and r.evidence->'attachment'->>'path'=p_path)
$$;
revoke all on function safety.dm_reported_attachment_allowed(text) from public,anon;
grant execute on function safety.dm_reported_attachment_allowed(text) to authenticated;
create policy pulse_dm_media_report_read on storage.objects for select to authenticated
  using (bucket_id='pulse-dm-media' and safety.dm_reported_attachment_allowed(name));

-- The browser treats events as invalidations and re-reads persisted participant-authorized rows.
alter publication supabase_realtime add table public.direct_messages, public.dm_requests;

-- Order the latest conversation per canonical participant, not one row per message.
-- These projections intentionally resolve legacy identity aliases inside the
-- D14 owner and expose only participant-authorized messages.
create index direct_messages_sender_recipient_time_idx on public.direct_messages(sender_id,recipient_id,created_at desc,id desc);
create index direct_messages_sender_time_idx on public.direct_messages(sender_id,created_at desc,id desc);

create function public.rpc_dm_inbox(p_before_time timestamptz default null, p_before_id text default null, p_limit integer default 100)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  with me as (select public.vq_my_ids() ids),
  mine as (
    select m.*, m.sender_id=any(me.ids) as is_mine,
      case when m.sender_id=any(me.ids) then m.recipient_id else m.sender_id end as other
    from public.direct_messages m cross join me
    where auth.uid() is not null and (m.sender_id=any(me.ids) or m.recipient_id=any(me.ids))
  ), latest as (
    select distinct on (safety.key(mine.other)) mine.*
    from mine order by safety.key(mine.other),created_at desc,id desc
  )
  select (to_jsonb(latest)-'other') || jsonb_build_object('partner_id',
    coalesce((select p.id from public.profiles p where p.id=any(public.vq_ids_of(latest.other))
      order by (p.id=latest.other) desc,p.id limit 1), latest.other))
  from latest where p_before_time is null or (latest.created_at,latest.id)<(p_before_time,p_before_id)
  order by latest.created_at desc,latest.id desc limit greatest(1,least(coalesce(p_limit,100),100))
$$;
revoke all on function public.rpc_dm_inbox(timestamptz,text,integer) from public,anon;
grant execute on function public.rpc_dm_inbox(timestamptz,text,integer) to authenticated;

create function public.rpc_dm_thread_page(p_other text, p_before_time timestamptz default null, p_before_id text default null, p_limit integer default 100)
returns setof jsonb language sql stable security definer set search_path = '' as $$
  with me as (select public.vq_my_ids() ids), partner as (select public.vq_ids_of(p_other) ids)
  select to_jsonb(m) || jsonb_build_object('is_mine',m.sender_id=any(me.ids),'partner_id',p_other)
  from public.direct_messages m cross join me cross join partner
  where auth.uid() is not null and (
    (m.sender_id=any(me.ids) and m.recipient_id=any(partner.ids))
    or (m.recipient_id=any(me.ids) and m.sender_id=any(partner.ids)))
    and (p_before_time is null or (m.created_at,m.id)<(p_before_time,p_before_id))
  order by m.created_at desc,m.id desc limit greatest(1,least(coalesce(p_limit,100),100))
$$;
revoke all on function public.rpc_dm_thread_page(text,timestamptz,text,integer) from public,anon;
grant execute on function public.rpc_dm_thread_page(text,timestamptz,text,integer) to authenticated;

-- Do not allow a device clock to decide message ordering. Existing history is unchanged.
create function safety.stamp_dm_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is not null then new.created_at := clock_timestamp(); end if;
  return new;
end $$;
revoke all on function safety.stamp_dm_time() from public,anon,authenticated;
create trigger dm_stamp_time before insert on public.direct_messages
  for each row execute function safety.stamp_dm_time();
