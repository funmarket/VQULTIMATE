#!/usr/bin/env bash
# Two real concurrent database sessions. Run only in the disposable replay DB.
set -euo pipefail
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
a=a0400000-0000-4000-8000-000000000041
b=a0400000-0000-4000-8000-000000000042
tmp=$(mktemp -d)
first_pid= second_pid= first_fd=
cleanup() {
  if [[ -n "$first_pid" ]]; then kill "$first_pid" 2>/dev/null || true; fi
  if [[ -n "$second_pid" ]]; then kill "$second_pid" 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap cleanup EXIT

q -c "insert into auth.users(id,raw_user_meta_data) values
 ('$a','{\"handle\":\"r01racea\",\"display_name\":\"R01 Race A\"}'),
 ('$b','{\"handle\":\"r01raceb\",\"display_name\":\"R01 Race B\"}');
 insert into public.account_safety(auth_user_id,adult_confirmed_at)
 values ('$a',now()),('$b',now())
 on conflict (auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at"

start_first() {
  local actor=$1 sql=$2
  mkfifo "$tmp/commands"
  exec {first_fd}<>"$tmp/commands"
  PGAPPNAME=r01-first q <"$tmp/commands" >"$tmp/first.log" 2>&1 &
  first_pid=$!
  printf "begin;\nset local role authenticated;\nset local request.jwt.claim.sub = '%s';\n%s\n\\\\echo R01_LOCK_HELD\n" "$actor" "$sql" >&"$first_fd"
  local end=$((SECONDS+10))
  until grep -q '^R01_LOCK_HELD$' "$tmp/first.log"; do
    if ! kill -0 "$first_pid" 2>/dev/null || ((SECONDS >= end)); then
      cat "$tmp/first.log"; echo "first session never acquired lock"; exit 1
    fi
    sleep 0.05
  done
}
start_second() {
  local actor=$1 sql=$2
  PGAPPNAME=r01-second q -v VERBOSITY=verbose -c "set role authenticated; set request.jwt.claim.sub = '$actor'; $sql" >"$tmp/second.log" 2>&1 &
  second_pid=$!
  local end=$((SECONDS+10))
  # Confirm that the second transaction really waits on the first, not merely sequential execution.
  until [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='r01-second' and wait_event_type='Lock')")" == t ]]; do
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


q -c "insert into public.drift_rooms(id,name,description,color) values ('r01-race-a','Race A','test','teal'),('r01-race-b','Race B','test','teal');
insert into public.drift_aliases(room_id,user_id,handle) values ('r01-race-a','usr_$a','@racea'),('r01-race-a','usr_$b','@raceb'),('r01-race-b','usr_$a','@racea'),('r01-race-b','usr_$b','@raceb');
insert into safety.drift_person_refs(viewer,target,token,scope) values ('$a','$b','a0400000-0000-4000-8000-0000000000a1','room:r01-race-a'),('$b','$a','a0400000-0000-4000-8000-0000000000b1','room:r01-race-b');"
refb=drift:a0400000-0000-4000-8000-0000000000a1
refa=drift:a0400000-0000-4000-8000-0000000000b1
start_first "$a" "select public.rpc_open_drift_thread('r01-race-a','$refb','@racea','@raceb')->>'id';"
start_second "$b" "select public.rpc_open_drift_thread('r01-race-b','$refa','@raceb','@racea')->>'id';"
commit_first
wait "$second_pid"
second_pid=
thread=$(q -c "select id from public.drift_private_threads where pair_low='$a' and pair_high='$b' and status='active'")
[[ -n "$thread" && "$(grep -c "^$thread$" "$tmp/first.log")" == 1 && "$(grep -c "^$thread$" "$tmp/second.log")" == 1 ]]
start_first "$a" "select public.rpc_set_block('$refb','block','@raceb');"
start_second "$b" "select public.rpc_drift_write('private_message',jsonb_build_object('thread_id','$thread','content','blocked send'));"
commit_first
if wait "$second_pid"; then echo "blocked send succeeded"; exit 1; fi
second_pid=
grep -q '42501' "$tmp/second.log" || { cat "$tmp/second.log"; exit 1; }
[[ "$(q -c "select count(*) from public.drift_private_messages where thread_id='$thread'")" == 0 ]]
# Close and a waiting send share the same pair lock.
q -c "set role authenticated; set request.jwt.claim.sub = '$a'; select public.rpc_set_block('$refb',null,'')" >/dev/null
thread=$(q -c "set role authenticated; set request.jwt.claim.sub = '$a'; select public.rpc_open_drift_thread('r01-race-a','$refb','@racea','@raceb')->>'id'")
start_first "$a" "select public.rpc_close_drift_thread('$thread');"
start_second "$b" "select public.rpc_drift_write('private_message',jsonb_build_object('thread_id','$thread','content','closed send'));"
commit_first
if wait "$second_pid"; then echo "closed send succeeded"; exit 1; fi
second_pid=
grep -q '42501' "$tmp/second.log" || { cat "$tmp/second.log"; exit 1; }
# Pickup must recheck the bottle deadline AFTER waiting on the pair lock.
bottle=$(q -c "insert into public.drift_bottles(room_id,sender_alias_handle,sender_user_id,content,expires_at) values('r01-race-a','@racea','usr_$a','race bottle',clock_timestamp()+interval '5 seconds') returning id")
start_first "$a" "select public.rpc_open_drift_thread('r01-race-a','$refb','@racea','@raceb')->>'id';"
start_second "$b" "select public.rpc_pickup_drift_bottle('$bottle','@raceb')->>'success';"
deadline=$((SECONDS+10))
until [[ "$(q -c "select expires_at<=clock_timestamp() from public.drift_bottles where id='$bottle'")" == t ]]; do
  ((SECONDS < deadline)) || { echo "bottle deadline never arrived"; exit 1; }
  sleep 0.05
done
commit_first
wait "$second_pid"
second_pid=
grep -q '^false$' "$tmp/second.log" || { cat "$tmp/second.log"; exit 1; }
[[ "$(q -c "select count(*) from public.drift_bottles where id='$bottle'")" == 1 ]]
echo 'DRIFT CONCURRENCY PASSED'
