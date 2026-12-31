#!/usr/bin/env bash
# Real independent sessions, including the last available VQ and lost acknowledgements.
set -euo pipefail
cd "$(dirname "$0")/../.."
q(){ psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
sender=b0220000-0000-4000-8000-000000000001
recipient=b0220000-0000-4000-8000-000000000002
intent=b0220000-0000-4000-8000-000000000099
q -c "insert into auth.users(id,raw_user_meta_data) values ('$sender','{\"handle\":\"r02race1\",\"display_name\":\"Race sender\"}'),('$recipient','{\"handle\":\"r02race2\",\"display_name\":\"Race recipient\"}')"
as_sender="set role authenticated; set request.jwt.claim.sub='$sender';"
q -c "$as_sender select public.rpc_confirm_adult('1990-01-01')" >/dev/null
q -c "update public.vq_accounts set available_balance=case when user_id='$sender' then 50 else 0 end where user_id in('$sender','$recipient')"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
profile=usr_$recipient
ref=$(q -c "$as_sender select public.rpc_vq_recipient('$sender','$profile')")
cmd="$as_sender select public.rpc_send_vq_intent('$sender','$profile','$ref',50,'tip','same tip','$intent')"
q -c "$cmd" >"$tmp/first" & a=$!
q -c "$cmd" >"$tmp/second" & b=$!
wait "$a"; wait "$b"
cmp "$tmp/first" "$tmp/second"
q -c "$cmd" >"$tmp/reload"
cmp "$tmp/first" "$tmp/reload"
q -c "$cmd" | grep -q '"success": true'
[ "$(q -c "select available_balance::int from public.vq_accounts where user_id='$sender'")" = 0 ]
[ "$(q -c "select available_balance::int from public.vq_accounts where user_id='$recipient'")" = 50 ]
[ "$(q -c "select count(*) from public.vq_transactions where from_user_id='$sender'")" = 1 ]
q -c "$as_sender select public.rpc_send_vq_intent('$sender','$profile','$ref',50,'tip','changed','$intent')" | grep -q '"intent_conflict"'
q -c "$as_sender select public.rpc_send_vq_intent('$sender','$profile','$ref',50,'tip','new','b0220000-0000-4000-8000-000000000098')" | grep -q '"insufficient_balance"'
echo "R02 CONCURRENT INTENT REPLAY PASSED"
