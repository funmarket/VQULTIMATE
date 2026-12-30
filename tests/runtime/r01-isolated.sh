#!/usr/bin/env bash
# Disposable local stack only. Never link a project or use remote credentials.
set -euo pipefail
repo="$(pwd)"
work="$(mktemp -d)"
cleanup() {
  status=$?
  if [[ "$status" != 0 ]]; then
    echo 'Isolated runtime diagnostic (no hosted service)'
    if [[ -n "${DB_URL:-}" ]]; then
      psql "$DB_URL" -X -q -c "select pubname,tablename from pg_publication_tables where pubname='supabase_realtime'; select slot_name,active,plugin from pg_replication_slots; select count(*) from realtime.subscription;" || true
    fi
    for container in $(docker ps --filter name=supabase_realtime --format '{{.Names}}'); do
      docker logs --tail 100 "$container" 2>&1 | sed -E 's/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/[LOCAL-JWT-REDACTED]/g' || true
    done
  fi
  if [[ -n "${edge_pid:-}" ]]; then kill "$edge_pid" 2>/dev/null || true; fi
  if [[ -n "${vite_pid:-}" ]]; then kill "$vite_pid" 2>/dev/null || true; fi
  (cd "$work" && supabase stop --no-backup >/dev/null 2>&1) || true
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT
cd "$work"
supabase init
mkdir -p supabase/functions
cp -R "$repo/supabase/functions/drift-media" "$repo/supabase/functions/_shared" supabase/functions/
printf 'ALLOWED_ORIGINS=http://127.0.0.1:3000\n' > supabase/functions/.env
supabase --version
supabase start -x studio,imgproxy,mailpit,logflare,vector,supavisor,postgres-meta > "$work/start.log" 2>&1 || { tail -n 80 "$work/start.log"; exit 1; }
supabase status -o env > "$work/stack.env"
set -a
source "$work/stack.env"
set +a
case "$API_URL" in http://127.0.0.1:*|http://localhost:*) ;; *) echo 'Nonlocal API refused'; exit 1;; esac
case "$DB_URL" in postgresql://postgres:postgres@127.0.0.1:*/*|postgresql://postgres:postgres@localhost:*/*) ;; *) echo 'Nonlocal database refused'; exit 1;; esac
supabase functions serve --env-file supabase/functions/.env > "$work/edge.log" 2>&1 &
edge_pid=$!
export VITE_SUPABASE_URL="$API_URL" VITE_SUPABASE_ANON_KEY="$ANON_KEY"
export PGOPTIONS="-c search_path=public,extensions"
cd "$repo"
# Rebuild the real Supabase-managed DB using the checked-in structure and release subset.
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f supabase/baseline/schema.sql
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c 'grant select(object_path) on public.trail_media to authenticated, anon'
# Exact release subset from the ordinary database runner, stopping just before R01.
while IFS= read -r migration; do
  [[ "$migration" == *20261230230000* ]] && break
  psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f "$migration"
done < <(sed -n 's/^run -f \(supabase\/migrations\/[^ ]*\)$/\1/p' tests/db/run.sh)
# Reload the live PostgREST schema cache; wait for a positive probe from actual clients.
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c "notify pgrst, 'reload schema'"
bun run dev --host 127.0.0.1 > "$work/vite.log" 2>&1 &
vite_pid=$!
for _ in $(seq 1 100); do
  curl -fsS http://127.0.0.1:3000/ >/dev/null 2>&1 && break
  kill -0 "$vite_pid" || { cat "$work/vite.log"; exit 1; }
  sleep .2
done
curl -fsS http://127.0.0.1:3000/ >/dev/null
node tests/runtime/r01-acceptance.mjs
