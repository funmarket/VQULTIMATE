#!/usr/bin/env bash
# Two real concurrent database sessions. Run only in the disposable replay DB.
set -euo pipefail
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
a=aaaaaaaa-0000-4000-8000-000000000081
b=aaaaaaaa-0000-4000-8000-000000000082
tmp=$(mktemp -d)
first_pid= second_pid= first_fd=
cleanup() {
  if [[ -n "$first_pid" ]]; then kill "$first_pid" 2>/dev/null || true; fi
  if [[ -n "$second_pid" ]]; then kill "$second_pid" 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT

q -c "insert into auth.users(id,raw_user_meta_data) values
 ('$a','{\"handle\":\"r03racea\",\"display_name\":\"R03 Race A\"}'),
 ('$b','{\"handle\":\"r03raceb\",\"display_name\":\"R03 Race B\"}');
 insert into public.account_safety(auth_user_id,adult_confirmed_at)
 values ('$a',now()),('$b',now())
 on conflict (auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at"

start_first() {
  local actor=$1 sql=$2
  mkfifo "$tmp/commands"
  exec {first_fd}<>"$tmp/commands"
  PGAPPNAME=r03-first q <"$tmp/commands" >"$tmp/first.log" 2>&1 &
  first_pid=$!
  printf "begin;\nset local role authenticated;\nset local request.jwt.claim.sub = '%s';\n%s\n\\\\echo R03_LOCK_HELD\n" "$actor" "$sql" >&"$first_fd"
  local end=$((SECONDS+10))
  until grep -q '^R03_LOCK_HELD$' "$tmp/first.log"; do
    if ! kill -0 "$first_pid" 2>/dev/null || ((SECONDS >= end)); then
      cat "$tmp/first.log"; echo "first session never acquired lock"; exit 1
    fi
    sleep 0.05
  done
}
start_second() {
  local actor=$1 sql=$2
  PGAPPNAME=r03-second q -v VERBOSITY=verbose -c "set role authenticated; set request.jwt.claim.sub = '$actor'; $sql" >"$tmp/second.log" 2>&1 &
  second_pid=$!
  local end=$((SECONDS+10))
  # Confirm that the second transaction really waits on the first, not merely sequential execution.
  until [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='r03-second' and wait_event_type='Lock')")" == t ]]; do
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

# A -> B wins. B's simultaneous reverse insert must fail at the unique arbiter.
start_first "$a" "insert into public.handshakes(id,user_id,guardian_id,action_type,status) values ('r03_race_a','usr_$a','usr_$b','handshake','pending');"
start_second "$b" "insert into public.handshakes(id,user_id,guardian_id,action_type,status) values ('r03_race_b','usr_$b','usr_$a','handshake','pending');"
commit_first
if wait "$second_pid"; then echo "both opposite requests succeeded"; exit 1; fi
second_pid=
grep -q '23505' "$tmp/second.log" || { cat "$tmp/second.log"; exit 1; }
[[ "$(q -c "select count(*) from public.handshakes where id in ('r03_race_a','r03_race_b') and status='pending'")" == 1 ]]

# A recipient simultaneously accepts and declines from two devices. The first decision wins.
start_first "$b" "update public.handshakes set status='active' where id='r03_race_a' returning id;"
start_second "$b" "update public.handshakes set status='declined' where id='r03_race_a' returning id;"
commit_first
wait "$second_pid"
second_pid=
[[ ! -s "$tmp/second.log" ]] || { cat "$tmp/second.log"; echo "second decision changed the row"; exit 1; }
[[ "$(q -c "select status from public.handshakes where id='r03_race_a'")" == active ]]
# Both reviewer writes wait on the same pair lock and cannot create duplicate reviews.
start_first "$a" "select public.rpc_guardian_review_submit('$a','usr_$a','usr_$b','r03_review_1',5,'one');"
start_second "$a" "select public.rpc_guardian_review_submit('$a','usr_$a','$b','r03_review_2',4,'two');"
commit_first
if wait "$second_pid"; then echo "duplicate review succeeded"; exit 1; fi
second_pid=
grep -q '42501' "$tmp/second.log" || { cat "$tmp/second.log"; exit 1; }
[[ "$(q -c "select count(*) from public.guardian_reviews where id in ('r03_review_1','r03_review_2')")" == 1 ]]
echo 'R03 HANDSHAKE AND REVIEW CONCURRENCY PASSED'
