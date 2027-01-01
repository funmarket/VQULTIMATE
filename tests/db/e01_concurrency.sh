#!/usr/bin/env bash
set -euo pipefail
q(){ psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
a=e0100000-0000-4000-8000-000000000091
b=e0100000-0000-4000-8000-000000000092
c=e0100000-0000-4000-8000-000000000093
venue=e0100000-0000-4000-8000-000000000094
event=e0100000-0000-4000-8000-000000000095
tmp=$(mktemp -d)
first_pid= second_pid= first_fd=
cleanup(){ [[ -z "$first_pid" ]] || kill "$first_pid" 2>/dev/null || true; [[ -z "$second_pid" ]] || kill "$second_pid" 2>/dev/null || true; rm -rf "$tmp"; }
trap cleanup EXIT
q -c "insert into auth.users(id,raw_user_meta_data) values ('$a','{\"handle\":\"e01racea\"}'),('$b','{\"handle\":\"e01raceb\"}'),('$c','{\"handle\":\"e01racec\"}'); insert into public.profiles(id,handle,display_name,account_type) select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle',case when id='$a' then 'pro' else 'vibe' end from auth.users where id in('$a','$b','$c') on conflict(id) do update set account_type=excluded.account_type; insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id in('$a','$b','$c') on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;insert into public.places(id,name,lat,lng) values('$venue','E01 race venue',34.74,10.76);"
q -c "set role authenticated;set request.jwt.claim.sub='$a';select public.e01_publish_event('$a','$event',jsonb_build_object('title','Race Event','place_id','$venue','category','MUSIC','starts_at',now()-interval '1 minute','ends_at',now()+interval '1 hour','max_capacity',1,'admission_kind','free'));"
start_first() {
  local actor=$1 sql=$2
  mkfifo "$tmp/commands"
  exec {first_fd}<>"$tmp/commands"
  PGAPPNAME=e01-first q <"$tmp/commands" >"$tmp/first.log" 2>&1 &
  first_pid=$!
  printf "begin;\nset local role authenticated;\nset local request.jwt.claim.sub = '%s';\n%s\n\\\\echo E01_LOCK_HELD\n" "$actor" "$sql" >&"$first_fd"
  local end=$((SECONDS+10))
  until grep -q '^E01_LOCK_HELD$' "$tmp/first.log"; do
    if ! kill -0 "$first_pid" 2>/dev/null || ((SECONDS >= end)); then
      cat "$tmp/first.log"; echo "first session never acquired lock"; exit 1
    fi
    sleep 0.05
  done
}
start_second() {
  local actor=$1 sql=$2
  PGAPPNAME=e01-second q -v VERBOSITY=verbose -c "set role authenticated; set request.jwt.claim.sub = '$actor'; $sql" >"$tmp/second.log" 2>&1 &
  second_pid=$!
  local end=$((SECONDS+10))
  # Confirm that the second transaction really waits on the first, not merely sequential execution.
  until [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='e01-second' and wait_event_type='Lock')")" == t ]]; do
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




start_first "$b" "select public.e01_set_event_rsvp('$b','$event',true);"
start_second "$c" "select public.e01_set_event_rsvp('$c','$event',true);"
commit_first
wait "$second_pid";second_pid=
grep -q '"success": false' "$tmp/second.log"
[[ "$(q -c "select count(*) from public.flash_event_rsvps where event_id='$event'")" == 1 ]]
q -c "delete from public.flash_event_rsvps where event_id='$event';update public.flash_events set ends_at=clock_timestamp()+interval '3 seconds' where id='$event';"
start_first "$a" "select public.e01_set_event_rsvp('$a','$event',false);"
start_second "$b" "select public.e01_set_event_rsvp('$b','$event',true);"
while [[ "$(q -c "select clock_timestamp()>=ends_at from public.flash_events where id='$event'")" != t ]];do sleep .05;done
commit_first
wait "$second_pid";second_pid=
grep -q '"success": false' "$tmp/second.log"
[[ "$(q -c "select count(*) from public.flash_event_rsvps where event_id='$event'")" == 0 ]]
echo 'E01 REAL TWO-SESSION RSVP CONCURRENCY PASSED'
