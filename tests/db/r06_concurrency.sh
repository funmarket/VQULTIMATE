#!/usr/bin/env bash
set -euo pipefail
q(){ psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
a=a0606000-0000-4000-8000-000000000091
b=a0606000-0000-4000-8000-000000000092
c=a0606000-0000-4000-8000-000000000093
venue=a0606000-0000-4000-8000-000000000094
meet=a0606000-0000-4000-8000-000000000095
flash=a0606000-0000-4000-8000-000000000096
tmp=$(mktemp -d)
first_pid= second_pid= first_fd=
cleanup(){ [[ -z "$first_pid" ]] || kill "$first_pid" 2>/dev/null || true; [[ -z "$second_pid" ]] || kill "$second_pid" 2>/dev/null || true; rm -rf "$tmp"; }
trap cleanup EXIT
q -c "insert into auth.users(id,raw_user_meta_data) values ('$a','{\"handle\":\"r06racea\"}'),('$b','{\"handle\":\"r06raceb\"}'),('$c','{\"handle\":\"r06racec\"}'); insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id in('$a','$b','$c') on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;
insert into public.places(id,name,lat,lng) values('$venue','R06 race venue',34.74,10.76);
insert into public.place_meetups(id,place_id,place_title,host_user_id,host_name,title,description,starts_at,expires_at,max_capacity,attendee_ids) values('$meet','$venue','Race venue','$a','Host','Race meetup','',now(),now()+interval '1 hour',2,array['$a'::uuid]);
insert into public.vibe_flash_events(id,title,description,vibe_type,place_id,venue_name,lat,lng,creator_id,creator_name,starts_at,expires_at,max_capacity,going_ids) values('$flash','Race flash','','Flash Meetup','$venue','Race venue',34.74,10.76,'$a','Host',now(),now()+interval '1 hour',2,array['$a'::uuid]);"
start_first() {
  local actor=$1 sql=$2
  mkfifo "$tmp/commands"
  exec {first_fd}<>"$tmp/commands"
  PGAPPNAME=r06-first q <"$tmp/commands" >"$tmp/first.log" 2>&1 &
  first_pid=$!
  printf "begin;\nset local role authenticated;\nset local request.jwt.claim.sub = '%s';\n%s\n\\\\echo R06_LOCK_HELD\n" "$actor" "$sql" >&"$first_fd"
  local end=$((SECONDS+10))
  until grep -q '^R06_LOCK_HELD$' "$tmp/first.log"; do
    if ! kill -0 "$first_pid" 2>/dev/null || ((SECONDS >= end)); then
      cat "$tmp/first.log"; echo "first session never acquired lock"; exit 1
    fi
    sleep 0.05
  done
}
start_second() {
  local actor=$1 sql=$2
  PGAPPNAME=r06-second q -v VERBOSITY=verbose -c "set role authenticated; set request.jwt.claim.sub = '$actor'; $sql" >"$tmp/second.log" 2>&1 &
  second_pid=$!
  local end=$((SECONDS+10))
  # Confirm that the second transaction really waits on the first, not merely sequential execution.
  until [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='r06-second' and wait_event_type='Lock')")" == t ]]; do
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



start_first "$b" "select public.rpc_set_meetup_rsvp('$meet','$b',true);"
start_second "$c" "select public.rpc_set_meetup_rsvp('$meet','$c',true);"
commit_first
wait "$second_pid";second_pid=
grep -q '"success": false' "$tmp/second.log"
[[ "$(q -c "select cardinality(attendee_ids) from public.place_meetups where id='$meet'")" == 2 ]]
start_first "$b" "select public.rpc_set_vibe_flash_rsvp('$flash','$b','going');"
start_second "$c" "select public.rpc_set_vibe_flash_rsvp('$flash','$c','going');"
commit_first
wait "$second_pid";second_pid=
grep -q '"success": false' "$tmp/second.log"
[[ "$(q -c "select cardinality(going_ids) from public.vibe_flash_events where id='$flash'")" == 2 ]]
# A request starting before expiry must not acquire a new seat after waiting on the real row lock.
q -c "update public.place_meetups set attendee_ids=array['$a'::uuid], expires_at=clock_timestamp()+interval '3 seconds' where id='$meet';"
start_first "$a" "select id from public.place_meetups where id='$meet' for update;"
start_second "$b" "select public.rpc_set_meetup_rsvp('$meet','$b',true);"
while [[ "$(q -c "select clock_timestamp()>=expires_at from public.place_meetups where id='$meet'")" != t ]];do sleep .05;done
commit_first
wait "$second_pid";second_pid=
grep -q '"success": false' "$tmp/second.log"
[[ "$(q -c "select cardinality(attendee_ids) from public.place_meetups where id='$meet'")" == 1 ]]
q -c "update public.vibe_flash_events set going_ids=array['$a'::uuid], expires_at=clock_timestamp()+interval '3 seconds' where id='$flash';"
start_first "$a" "select id from public.vibe_flash_events where id='$flash' for update;"
start_second "$c" "select public.rpc_set_vibe_flash_rsvp('$flash','$c','interested');"
while [[ "$(q -c "select clock_timestamp()>=expires_at from public.vibe_flash_events where id='$flash'")" != t ]];do sleep .05;done
commit_first
wait "$second_pid";second_pid=
grep -q '"success": false' "$tmp/second.log"
[[ "$(q -c "select cardinality(interested_ids) from public.vibe_flash_events where id='$flash'")" == 0 ]]
echo 'R06 REAL TWO-SESSION CONCURRENCY PASSED'
