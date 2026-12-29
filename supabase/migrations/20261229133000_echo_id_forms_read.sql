-- Lets the app resolve linked legacy / usr_ ids the same way dm_send does.
-- vq_ids_of was created in 20261229120000 and kept off the client; the follow-state
-- check needs it so a linked account is not shown a locked composer the database would allow.
-- Apply only with Product Owner approval. Rollback: supabase/rollback/echo_id_forms_read.sql
begin;
grant execute on function public.vq_ids_of(text) to authenticated;
commit;
