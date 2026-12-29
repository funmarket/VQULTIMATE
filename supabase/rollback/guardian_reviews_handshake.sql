-- Down note for 20261229160000_guardian_reviews_handshake.sql.
-- Restores the previous insert rule. Does not delete reviews, including ones posted after the migration.
-- Apply only with Product Owner approval.
begin;
drop trigger if exists a_vq_stamp_guardian_review on public.guardian_reviews;
drop trigger if exists vq_stamp_guardian_review on public.guardian_reviews;
drop function if exists public.vq_stamp_guardian_review();
drop policy if exists guardian_reviews_add on public.guardian_reviews;
create policy guardian_reviews_add on public.guardian_reviews for insert to authenticated
  with check (user_id = any((select public.vq_my_ids())::text[]) and not guardian_id = any((select public.vq_my_ids())::text[]));
drop index if exists public.guardian_reviews_one_per_reviewer_handshake;
drop index if exists public.guardian_reviews_one_per_handshake;
drop function if exists public.vq_accepted_handshake_for_review(text);
grant insert on public.guardian_reviews to anon, authenticated;
commit;
