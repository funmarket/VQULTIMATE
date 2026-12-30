#!/usr/bin/env bash
# Independent concurrent service sessions; disposable DB only.
set -euo pipefail
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
key=$(printf '1%.0s' {1..64})
pids=()
for i in $(seq 1 20); do
  q -c "set role service_role; select public.rpc_vq_edge_rate_limit('login','$key',null)" >"$tmp/$i.log" 2>&1 &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid" || { cat "$tmp"/*.log; exit 1; }; done
allowed=$(grep -hxc '0' "$tmp"/*.log | awk '{s+=$1} END{print s+0}')
denied=$(grep -hE '^[1-9][0-9]*$' "$tmp"/*.log | wc -l | tr -d ' ')
[[ "$allowed/$denied" == '10/10' ]] || { echo "Concurrent budget incorrect: $allowed/$denied"; cat "$tmp"/*.log; exit 1; }
[[ "$(q -c "select hits from private.edge_rate_buckets where scope='login_ip' and bucket_key='$key'")" == 10 ]]
echo 'EDGE RATE CONCURRENCY PASSED'
