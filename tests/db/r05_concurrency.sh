#!/usr/bin/env bash
# Two real concurrent database sessions. Run only in the disposable replay DB.
set -euo pipefail
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
a=aaaaaaaa-0000-4000-8000-000000000091
b=aaaaaaaa-0000-4000-8000-000000000092
tmp=$(mktemp -d)
first_pid= second_pid= first_fd=
cleanup() {
  if [[ -n "$first_pid" ]]; then kill "$first_pid" 2>/dev/null || true; fi
  if [[ -n "$second_pid" ]]; then kill "$second_pid" 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT

q -c "insert into auth.users(id,raw_user_meta_data) values
 ('$a','{\"handle\":\"r05racea\",\"display_name\":\"R05 Race A\"}'),
 ('$b','{\"handle\":\"r05raceb\",\"display_name\":\"R05 Race B\"}');
 insert into public.account_safety(auth_user_id,adult_confirmed_at)
 values ('$a',now()),('$b',now())
 on conflict (auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at"

start_first() {
  local actor=$1 sql=$2
  mkfifo "$tmp/commands"
  exec {first_fd}<>"$tmp/commands"
  PGAPPNAME=r05-first q <"$tmp/commands" >"$tmp/first.log" 2>&1 &
  first_pid=$!
  printf "begin;\nset local role authenticated;\nset local request.jwt.claim.sub = '%s';\n%s\n\\\\echo R05_LOCK_HELD\n" "$actor" "$sql" >&"$first_fd"
  local end=$((SECONDS+10))
  until grep -q '^R05_LOCK_HELD$' "$tmp/first.log"; do
    if ! kill -0 "$first_pid" 2>/dev/null || ((SECONDS >= end)); then
      cat "$tmp/first.log"; echo "first session never acquired lock"; exit 1
    fi
    sleep 0.05
  done
}
start_second() {
  local actor=$1 sql=$2
  PGAPPNAME=r05-second q -v VERBOSITY=verbose -c "set role authenticated; set request.jwt.claim.sub = '$actor'; $sql" >"$tmp/second.log" 2>&1 &
  second_pid=$!
  local end=$((SECONDS+10))
  # Confirm that the second transaction really waits on the first, not merely sequential execution.
  until [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='r05-second' and wait_event_type='Lock')")" == t ]]; do
    if ! kill -0 "$second_pid" 2>/dev/null || ((SECONDS >= end)); then
      cat "$tmp/second.log"; echo "second session did not wait on the first transaction"; exit 1
    fi
    sleep 0.05
  done
}
commit_first() {
  printf 'commit;\n\\q\n' >&"$first_fd"
  wait "$first_pid"
  first_pid=
  exec {first_fd}>&-
  first_fd=
  rm "$tmp/commands"
}


# Execute genuine opposite-direction direct creates from old clients. One waits for the pair lock.
start_first "$a" "insert into public.connection_pulls(id,sender_id,recipient_id) values ('r05_race_a','usr_$a','usr_$b');"
start_second "$b" "insert into public.connection_pulls(id,sender_id,recipient_id) values ('r05_race_b','usr_$b','usr_$a');"
commit_first
if wait "$second_pid"; then echo 'Both reciprocal Pulls succeeded';exit 1;fi
second_pid=
grep -q '23505' "$tmp/second.log" || { cat "$tmp/second.log";exit 1; }
[[ "$(q -c "select count(*) from public.connection_pulls where id in ('r05_race_a','r05_race_b') and status='pending'")" == 1 ]]
# Repeat acceptance under contention returns one saved Vibe.
start_first "$b" "select public.rpc_respond_connection_pull('r05_race_a',true,'usr_$b');"
start_second "$b" "select public.rpc_respond_connection_pull('r05_race_a',true,'usr_$b');"
commit_first
wait "$second_pid";second_pid=
[[ "$(q -c "select count(*) from public.confirmed_vibes where origin_pull_id='r05_race_a'")" == 1 ]]
# New isolated C and D: committed block wins against waiting create and stale accept.
c=aaaaaaaa-0000-4000-8000-000000000093
d=aaaaaaaa-0000-4000-8000-000000000094
q -c "insert into auth.users(id,raw_user_meta_data) values ('$c','{\"handle\":\"r05racec\",\"display_name\":\"R05 Race C\"}'),('$d','{\"handle\":\"r05raced\",\"display_name\":\"R05 Race D\"}'); insert into public.account_safety(auth_user_id,adult_confirmed_at) values ('$c',now()),('$d',now()) on conflict (auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at"
start_first "$c" "select public.rpc_set_block('usr_$d','block','blocked');"
start_second "$d" "select public.rpc_send_connection_pull('usr_$d','usr_$c','blocked while waiting');"
commit_first
if wait "$second_pid";then echo 'Block did not refuse waiting create';exit 1;fi
second_pid=
grep -q '42501' "$tmp/second.log" || { cat "$tmp/second.log";exit 1; }
[[ "$(q -c "select count(*) from public.connection_pulls where sender_id='usr_$d' and recipient_id='usr_$c'")" == 0 ]]
q -c "set role authenticated;set request.jwt.claim.sub='$c';select public.rpc_set_block('usr_$d',null,'');"
q -c "set role authenticated;set request.jwt.claim.sub='$d';insert into public.connection_pulls(id,sender_id,recipient_id) values ('r05_race_block','usr_$d','usr_$c');"
start_first "$c" "select public.rpc_set_block('usr_$d','block','blocked');"
start_second "$c" "select public.rpc_respond_connection_pull('r05_race_block',true,'usr_$c');"
commit_first
if wait "$second_pid";then echo 'Block did not refuse stale acceptance';exit 1;fi
second_pid=
grep -q '42501' "$tmp/second.log" || { cat "$tmp/second.log";exit 1; }
[[ "$(q -c "select status from public.connection_pulls where id='r05_race_block'")" == cancelled ]]
[[ "$(q -c "select count(*) from public.confirmed_vibes where origin_pull_id='r05_race_block'")" == 0 ]]
echo 'R05 REAL TWO-SESSION CONCURRENCY PASSED'
