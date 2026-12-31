-- Owner-approved duplicate repair: preserve both records and directed metadata.
do $$ begin
 assert (select status='pending' and reason='old pending' and created_at='2026-01-05'::timestamptz and updated_at='2026-01-05'::timestamptz and sender_id='usr_a0506000-0000-4000-8000-000000000003' and recipient_id='r05_old_legacy' from public.connection_pulls where id='r05_old_pending');
 assert (select status='cancelled' and reason='later reciprocal legacy request' and created_at='2026-01-08'::timestamptz and updated_at='2026-01-08'::timestamptz and sender_id='usr_a0506000-0000-4000-8000-000000000002' and recipient_id='usr_a0506000-0000-4000-8000-000000000003' and pending_pair_key is null from public.connection_pulls where id='r05_collision');
 assert (select count(*) from public.connection_pulls where id in ('r05_old_pending','r05_collision'))=2;
 assert not exists(select 1 from public.confirmed_vibes where origin_pull_id in ('r05_old_pending','r05_collision'));
 assert not exists(select 1 from public.confirmed_vibes where pair_key=safety.d17_pair_key('r05_old_legacy','usr_a0506000-0000-4000-8000-000000000003'));
end $$;
\echo R05 OWNER-SELECTED COLLISION PRESERVED
