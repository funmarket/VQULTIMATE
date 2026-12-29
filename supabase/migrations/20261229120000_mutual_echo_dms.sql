-- H1 helpers for ordinary DMs. Mutual ECHO is a skip for message requests, not a send lock.
-- Apply only with Product Owner approval. Do not apply this from the app.
-- Reading old messages is unchanged (dm_read stays). Blocks still apply via safety_guard.
-- vq_ids_of stays off the client: it would leak linked account ids.
-- Rollback: supabase/rollback/mutual_echo_dms.sql
begin;

-- Every stored id that means this person: the given id, auth uuid, usr_ form, and linked earlier profiles.
-- Same identity forms as vq_my_ids(), resolved for an arbitrary stored id rather than the caller.
create function public.vq_ids_of(p_id text) returns text[]
language sql stable security definer set search_path = '' as $$
  with resolved as (
    select coalesce(
      (select l.auth_user_id from public.s00_test_identity_links l where l.legacy_profile_id = p_id),
      (select l.auth_user_id from public.s00_test_identity_links l
        where l.auth_user_id::text = regexp_replace(coalesce(p_id, ''), '^usr_', '')),
      case
        when regexp_replace(coalesce(p_id, ''), '^usr_', '')
          ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        then regexp_replace(p_id, '^usr_', '')::uuid
      end
    ) as auth_id
  )
  select coalesce(array_remove(
    array[p_id]
    || case when r.auth_id is null then '{}'::text[]
            else array[r.auth_id::text, 'usr_' || r.auth_id::text] end
    || coalesce((
         select array_agg(l.legacy_profile_id)
         from public.s00_test_identity_links l
         where l.auth_user_id = r.auth_id
       ), '{}'::text[]),
    null), '{}'::text[])
  from resolved r
$$;

-- True when the caller and p_other each have a follows row toward the other, in any stored id form.
create function public.vq_is_mutual_echo(p_other text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and p_other is not null
    and not (p_other = any(public.vq_my_ids()))
    and exists (
      select 1 from public.follows f
      where f.follower_id = any(public.vq_my_ids())
        and f.following_id = any(public.vq_ids_of(p_other)))
    and exists (
      select 1 from public.follows f
      where f.following_id = any(public.vq_my_ids())
        and f.follower_id = any(public.vq_ids_of(p_other)))
$$;

revoke all on function public.vq_ids_of(text) from public, anon, authenticated;
revoke all on function public.vq_is_mutual_echo(text) from public, anon;
grant execute on function public.vq_is_mutual_echo(text) to authenticated;

-- Signed-in people may write their own unread row. Request rules are enforced in 20261229140000.
drop policy if exists dm_send on public.direct_messages;
create policy dm_send on public.direct_messages for insert to authenticated
  with check (
    sender_id = any((select public.vq_my_ids())::text[])
    and read is not true
  );

commit;
