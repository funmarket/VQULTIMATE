-- Down note for 20261229140000_dm_requests.sql.
-- Removes message-request enforcement. Does not delete direct messages.
-- Apply only with Product Owner approval.
begin;
drop trigger if exists dm_request_after on public.direct_messages;
drop trigger if exists dm_request_guard on public.direct_messages;
drop function if exists public.vq_dm_request_after();
drop function if exists public.vq_dm_request_guard();
drop function if exists public.rpc_respond_dm_request(text, boolean);
drop function if exists public.rpc_dm_pair_state(text);
drop function if exists public.vq_dm_request_for(text);
drop function if exists public.vq_dm_skips_request(text);
drop function if exists public.vq_has_confirmed_vibe(text);
drop function if exists public.vq_dm_pair_keys(text, text);
drop table if exists public.dm_requests;
commit;
