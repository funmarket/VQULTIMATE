-- Undo H3 only; no Handshake or review records are removed.
begin;
create unique index handshakes_one_pending
  on public.handshakes (user_id, guardian_id) where status = 'pending';
drop index public.handshakes_one_pending_pair;
drop trigger stamp_handshake_pending_pair on public.handshakes;
drop function safety.stamp_handshake_pending_pair();
alter table public.handshakes drop constraint handshakes_pending_pair_required;
alter table public.handshakes drop column pending_pair_key;
alter policy hs_answer on public.handshakes
  using (guardian_id = any((select public.vq_my_ids())::text[]));
commit;
