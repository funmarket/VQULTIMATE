#!/usr/bin/env bash
# Disposable local Supabase only. No project link, hosted connection or production data.
set -euo pipefail
repo="$(pwd)"
work="$(mktemp -d)"
cleanup() {
  status=$?
  if [[ "$status" != 0 && -f "$work/vite.log" ]]; then tail -n 30 "$work/vite.log" || true; fi
  if [[ -n "${edge_pid:-}" ]]; then kill "$edge_pid" 2>/dev/null || true; fi
  if [[ "$status" != 0 && -f "$work/edge.log" ]]; then tail -n 40 "$work/edge.log" || true; fi
  if [[ -n "${vite_pid:-}" ]]; then kill "$vite_pid" 2>/dev/null || true; fi
  (cd "$work" && supabase stop --no-backup >/dev/null 2>&1) || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT
cd "$work"
supabase init
if [[ "${R04_RELEASED_PROFILE:-}" == 1 ]]; then
  mkdir -p supabase/functions
  cp -R "$repo/supabase/functions/nearby-places" "$repo/supabase/functions/d13-media" "$repo/supabase/functions/_shared" supabase/functions/
  printf 'ALLOWED_ORIGINS=http://127.0.0.1:3000\n' > supabase/functions/.env
fi
supabase start -x studio,imgproxy,mailpit,logflare,vector,supavisor,postgres-meta > "$work/start.log" 2>&1 || { tail -n 80 "$work/start.log"; exit 1; }
supabase status -o env > "$work/stack.env"
set -a
source "$work/stack.env"
set +a
case "$API_URL" in http://127.0.0.1:*|http://localhost:*) ;; *) echo 'Nonlocal API refused'; exit 1;; esac
case "$DB_URL" in postgresql://postgres:postgres@127.0.0.1:*/*|postgresql://postgres:postgres@localhost:*/*) ;; *) echo 'Nonlocal DB refused'; exit 1;; esac
export VITE_SUPABASE_URL="$API_URL" VITE_SUPABASE_ANON_KEY="$ANON_KEY"
export VITE_FEATURE_KARMA=off
if [[ "${R04_RELEASED_PROFILE:-}" == 1 ]]; then
  export VITE_FEATURE_FRESHNESS=on
  supabase functions serve --env-file supabase/functions/.env > "$work/edge.log" 2>&1 &
  edge_pid=$!
fi
export PGOPTIONS="-c search_path=public,extensions"
cd "$repo"
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f supabase/baseline/schema.sql
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c 'grant select(object_path) on public.trail_media to authenticated, anon'
while IFS= read -r migration; do
  if [[ ( "${R04_RELEASED_PROFILE:-}" == 1 || "${R05_RELEASED_PROFILE:-}" == 1 ) && "$migration" == *20261224200000_vibe_karma.sql ]]; then continue; fi
  psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f "$migration"
done < <(sed -n 's/^run -f \(supabase\/migrations\/[^ ]*\)$/\1/p' tests/db/run.sh)
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c "notify pgrst, 'reload schema'"
bun run dev --host 127.0.0.1 > "$work/vite.log" 2>&1 &
vite_pid=$!
for _ in $(seq 1 100); do
  curl -fsS http://127.0.0.1:3000/ >/dev/null 2>&1 && break
  kill -0 "$vite_pid" || { cat "$work/vite.log"; exit 1; }
  sleep .2
done
curl -fsS http://127.0.0.1:3000/ >/dev/null
if (( $# )); then
  for acceptance in "$@"; do node "$acceptance"; done
else
  node tests/runtime/r07-acceptance.mjs
fi
