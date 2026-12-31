-- Full replay verifies exactly the saved directed history survives the migration.
do $$ begin
 assert (select count(*) from public.connection_pulls where id like 'r05_old_%')=4;
 assert (select count(*) from public.connection_pulls where id in ('r05_old_pass1','r05_old_pass2') and status='passed' and pending_pair_key is null)=2;
 assert (select reason='old pass' and recipient_id='r05_old_legacy' and created_at='2026-01-01'::timestamptz and updated_at='2026-01-02'::timestamptz from public.connection_pulls where id='r05_old_pass1');
 assert (select status='pending' and pending_pair_key is not null and recipient_id='r05_old_legacy' and reason='old pending' from public.connection_pulls where id='r05_old_pending');
 assert (select status='accepted' and updated_at='2026-01-07'::timestamptz from public.connection_pulls where id='r05_old_accepted');
 assert (select origin_pull_id='r05_old_accepted' and unlocked_at='2026-01-07'::timestamptz and pair_key is not null from public.confirmed_vibes where id='r05_old_vibe');
end $$;
\echo R05 POPULATED HISTORY PRESERVED
