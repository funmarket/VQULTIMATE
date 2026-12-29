-- Down note for 20261229133000_echo_id_forms_read.sql.
-- Revokes client execute on vq_ids_of. Does not drop the function or change dm_send.
begin;
revoke execute on function public.vq_ids_of(text) from authenticated;
commit;
