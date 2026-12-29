-- Down note for 20261229120000_mutual_echo_dms.sql.
-- Restores dm_send to the 20261224130000 rule and drops the identity helpers.
-- Apply  supabase/rollback/dm_requests.sql first if that migration was applied.
-- Does not delete messages or follows. Apply only with Product Owner approval.
begin;

drop policy if exists dm_send on public.direct_messages;
create policy dm_send on public.direct_messages for insert to authenticated
  with check (sender_id = any((select public.vq_my_ids())::text[]) and read is not true);

drop function if exists public.vq_is_mutual_echo(text);
drop function if exists public.vq_ids_of(text);

commit;
