#!/usr/bin/env bash
# Real two-session intent, rolling budget and terminal-review races.
set -euo pipefail
q(){ psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
author=a5100000-0000-4000-8000-000000000091
admin=a5100000-0000-4000-8000-000000000092
intent=a5100000-0000-4000-8000-000000000093
intent_limit_a=a5100000-0000-4000-8000-000000000094
intent_limit_b=a5100000-0000-4000-8000-000000000095
tmp=$(mktemp -d)
first_pid= second_pid= first_fd=
cleanup(){ [[ -z "$first_pid" ]] || kill "$first_pid" 2>/dev/null || true; [[ -z "$second_pid" ]] || kill "$second_pid" 2>/dev/null || true; rm -rf "$tmp"; }
trap cleanup EXIT
q -c "insert into auth.users(id,raw_user_meta_data) values ('$author','{\"handle\":\"sv01raceauthor\"}'),('$admin','{\"handle\":\"sv01raceadmin\"}');
insert into public.profiles(id,handle,display_name,account_type) select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle','vibe' from auth.users where id in('$author','$admin') on conflict(id) do nothing;
insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id in('$author','$admin') on conflict(auth_user_id) do nothing;
insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason) values('$admin','usr_$admin','platform_admin','SV01 race fixture');"
start_first(){
 local actor=$1 sql=$2
 mkfifo "$tmp/commands"
 exec {first_fd}<>"$tmp/commands"
 PGAPPNAME=sv01-first q <"$tmp/commands" >"$tmp/first.log" 2>&1 &
 first_pid=$!
 printf "begin;\nset local role authenticated;\nset local request.jwt.claim.sub='%s';\n%s\n\\\\echo SV01_LOCK_HELD\n" "$actor" "$sql" >&"$first_fd"
 local end=$((SECONDS+10))
 until grep -q '^SV01_LOCK_HELD$' "$tmp/first.log";do
  if ! kill -0 "$first_pid" 2>/dev/null || ((SECONDS >= end));then cat "$tmp/first.log";exit 1;fi
  sleep .05
 done
}
start_second(){
 local actor=$1 sql=$2
 PGAPPNAME=sv01-second q -v VERBOSITY=verbose -c "set role authenticated;set request.jwt.claim.sub='$actor';$sql" >"$tmp/second.log" 2>&1 &
 second_pid=$!
 local end=$((SECONDS+10))
 until [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='sv01-second' and wait_event_type='Lock')")" == t ]];do
  if ! kill -0 "$second_pid" 2>/dev/null || ((SECONDS >= end));then cat "$tmp/second.log";echo 'SV01 second transaction did not wait';exit 1;fi
  sleep .05
 done
}
commit_first(){
 printf 'commit;\n\\q\n' >&"$first_fd"
 wait "$first_pid";first_pid=
 exec {first_fd}>&-;first_fd=
 rm "$tmp/commands"
}
submit="select public.sv01_submit('$author','$intent','place','Race place','A private suggestion for review')->>'id';"
# Both commands race with the same confirmed intent. Exactly one server receipt.
start_first "$author" "$submit"
start_second "$author" "$submit"
commit_first
wait "$second_pid";second_pid=
receipt=$(q -c "select id from private.sv01_suggestions where actor='$author' and intent_id='$intent';")
[[ -n "$receipt" && "$(grep -Fxc "$receipt" "$tmp/first.log")" == 1 && "$(grep -Fxc "$receipt" "$tmp/second.log")" == 1 ]]
[[ "$(q -c "select count(*) from private.sv01_suggestions where actor='$author'")" == 1 ]]
q -c "set role authenticated;set request.jwt.claim.sub='$author';select public.sv01_submit('$author',gen_random_uuid(),'event','Race budget '||i,'Private suggestion details') from generate_series(1,28) i;"
# Last daily budget slot. Concurrent independent submission must wait and fail.
start_first "$author" "select public.sv01_submit('$author','$intent_limit_a','event','Last budget slot','Private suggestion details');"
start_second "$author" "select public.sv01_submit('$author','$intent_limit_b','event','Over daily budget','Private suggestion details');"
commit_first
if wait "$second_pid";then echo 'Concurrent budget exceeded';exit 1;fi;second_pid=
grep -q 'P0001' "$tmp/second.log"
[[ "$(q -c "select count(*) from private.sv01_suggestions where actor='$author'")" == 30 ]]
[[ "$(q -c "set role authenticated;set request.jwt.claim.sub='$author';$submit")" == "$receipt" ]]
# Two independent conflicting decisions race on the same canonical receipt.
start_first "$admin" "select public.sv01_review('$admin','$receipt','reviewed')->>'reviewed_at';"
start_second "$admin" "select public.sv01_review('$admin','$receipt','dismissed');"
commit_first
if wait "$second_pid";then echo 'Concurrent review rewrote terminal outcome';exit 1;fi;second_pid=
grep -q '22023' "$tmp/second.log"
[[ "$(q -c "select status from private.sv01_suggestions where id='$receipt'")" == reviewed ]]
review_at="$(q -c "set role authenticated;set request.jwt.claim.sub='$admin';select public.sv01_review('$admin','$receipt','reviewed')->>'reviewed_at';")"
[[ "$(grep -Fxc "$review_at" "$tmp/first.log")" == 1 ]]
# Canonical DB erasure races with a new suggestion. Despite the auth account
# still existing, a waiting submission cannot recreate the erased data.
start_first "$author" "reset role;set local request.jwt.claim.sub='';select public.vq_erase_account('$author');"
start_second "$author" "select public.sv01_submit('$author',gen_random_uuid(),'vibe','After erase race','Private content must never return');"
commit_first
if wait "$second_pid";then echo 'Concurrent submission recreated erased data';exit 1;fi;second_pid=
grep -q '42501' "$tmp/second.log"
[[ "$(q -c "select count(*) from private.sv01_suggestions where actor='$author'")" == 0 ]]
[[ "$(q -c "select exists(select 1 from auth.users where id='$author')")" == t ]]
echo 'SV01 REAL TWO-SESSION INTENT, DAILY BUDGET, TERMINAL REVIEW AND ACCOUNT ERASURE PASSED'
