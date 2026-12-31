#!/usr/bin/env bash
# Deliberately conflicting synthetic legacy pairs must refuse rollout atomically.
set -euo pipefail
q(){ psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
migration=supabase/migrations/20261231160000_reciprocal_pull_integrity.sql
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
q -c "insert into public.connection_pulls(id,sender_id,recipient_id) values ('r05_collision','usr_a0506000-0000-4000-8000-000000000002','usr_a0506000-0000-4000-8000-000000000003')"
if q -f "$migration" >"$tmp" 2>&1; then echo 'R05 silently accepted duplicate pending history';exit 1;fi
grep -q 'duplicate pending Pull pairs require owner resolution' "$tmp" || { cat "$tmp";exit 1; }
[[ "$(q -c "select count(*) from public.connection_pulls where id in ('r05_collision','r05_old_pending')")" == 2 ]]
[[ "$(q -c "select count(*) from information_schema.columns where table_name='connection_pulls' and column_name='pending_pair_key'")" == 0 ]]
q -c "delete from public.connection_pulls where id='r05_collision'"
# A confirmation from another linked profile variant is a distinct raw legacy pair.
q -c "insert into public.profiles(id,handle,display_name) values ('a0506000-0000-4000-8000-000000000001','r05oldraw','Old raw profile'); insert into public.confirmed_vibes(id,user_1_id,user_2_id) values ('r05_collision_vibe','a0506000-0000-4000-8000-000000000001','usr_a0506000-0000-4000-8000-000000000003')"
if q -f "$migration" >"$tmp" 2>&1; then echo 'R05 silently accepted duplicate Vibe history';exit 1;fi
grep -q 'duplicate confirmed Vibe pairs require owner resolution' "$tmp" || { cat "$tmp";exit 1; }
[[ "$(q -c "select count(*) from public.confirmed_vibes where id in ('r05_collision_vibe','r05_old_vibe')")" == 2 ]]
[[ "$(q -c "select count(*) from information_schema.columns where table_name='confirmed_vibes' and column_name='pair_key'")" == 0 ]]
q -c "delete from public.confirmed_vibes where id='r05_collision_vibe'"
# The owner-approved test pair is exact, directed, and strictly chronological.
q -c "insert into public.connection_pulls(id,sender_id,recipient_id,reason,created_at,updated_at) values ('r05_collision','usr_a0506000-0000-4000-8000-000000000002','usr_a0506000-0000-4000-8000-000000000003','later reciprocal legacy request','2026-01-08','2026-01-08')"
# Choosing the later row as winner or naming an unrelated row must not silently apply.
if PGOPTIONS="${PGOPTIONS:-} -c vq.r05_keep_pull_id=r05_collision -c vq.r05_cancel_pull_id=r05_old_pending" q -f "$migration" >"$tmp" 2>&1; then echo 'R05 accepted reversed owner selection';exit 1;fi
[[ "$(q -c "select count(*) from public.connection_pulls where id in ('r05_collision','r05_old_pending') and status='pending'")" == 2 ]]
if PGOPTIONS="${PGOPTIONS:-} -c vq.r05_keep_pull_id=r05_old_accepted -c vq.r05_cancel_pull_id=r05_collision" q -f "$migration" >"$tmp" 2>&1; then echo 'R05 accepted unrelated owner selection';exit 1;fi
[[ "$(q -c "select count(*) from public.connection_pulls where id in ('r05_collision','r05_old_pending') and status='pending'")" == 2 ]]
echo 'R05 COLLISION ROLLBACK PASSED; authorized synthetic pair remains for coordinated migration'

