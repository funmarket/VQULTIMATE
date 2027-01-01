#!/usr/bin/env bash
set -euo pipefail
q(){ psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
a=a1400000-0000-4000-8000-000000000091
b=a1400000-0000-4000-8000-000000000092
c=a1400000-0000-4000-8000-000000000093
venue=a1400000-0000-4000-8000-000000000094
event=a1400000-0000-4000-8000-000000000095
activity=a1400000-0000-4000-8000-000000000096
tmp=$(mktemp -d)
first_pid= second_pid= first_fd=
cleanup(){ [[ -z "$first_pid" ]] || kill "$first_pid" 2>/dev/null || true; [[ -z "$second_pid" ]] || kill "$second_pid" 2>/dev/null || true; rm -rf "$tmp"; }
trap cleanup EXIT
q -c "insert into auth.users(id,raw_user_meta_data) values ('$a','{\"handle\":\"g01racea\"}'),('$b','{\"handle\":\"g01raceb\"}'),('$c','{\"handle\":\"g01racec\"}'); insert into public.profiles(id,handle,display_name,account_type) select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle',case when id='$a' then 'pro' else 'vibe' end from auth.users where id in('$a','$b','$c') on conflict(id) do update set account_type=excluded.account_type; insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id in('$a','$b','$c') on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;insert into public.places(id,name,lat,lng) values('$venue','G01 race venue',34.74,10.76);"
q -c "set role authenticated;set request.jwt.claim.sub='$a';select public.e01_publish_event('$a','$event',jsonb_build_object('title','Race Event','place_id','$venue','category','MUSIC','starts_at',now()-interval '1 minute','ends_at',now()+interval '1 hour','max_capacity',3,'admission_kind','free'));"
start_first() {
  local actor=$1 sql=$2
  mkfifo "$tmp/commands"
  exec {first_fd}<>"$tmp/commands"
  PGAPPNAME=g01-first q <"$tmp/commands" >"$tmp/first.log" 2>&1 &
  first_pid=$!
  printf "begin;\nset local role authenticated;\nset local request.jwt.claim.sub = '%s';\n%s\n\\\\echo G01_LOCK_HELD\n" "$actor" "$sql" >&"$first_fd"
  local end=$((SECONDS+10))
  until grep -q '^G01_LOCK_HELD$' "$tmp/first.log"; do
    if ! kill -0 "$first_pid" 2>/dev/null || ((SECONDS >= end)); then
      cat "$tmp/first.log"; echo "first session never acquired lock"; exit 1
    fi
    sleep 0.05
  done
}
start_second() {
  local actor=$1 sql=$2
  PGAPPNAME=g01-second q -v VERBOSITY=verbose -c "set role authenticated; set request.jwt.claim.sub = '$actor'; $sql" >"$tmp/second.log" 2>&1 &
  second_pid=$!
  local end=$((SECONDS+10))
  # Confirm that the second transaction really waits on the first, not merely sequential execution.
  until [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='g01-second' and wait_event_type='Lock')")" == t ]]; do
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




q -c "set role authenticated;set request.jwt.claim.sub='$a';select public.a01_publish_activity('$a','$activity',jsonb_build_object('title','Race Activity','place_id','$venue','activity_category','PHOTOGRAPHY','starts_at',now()-interval '1 minute','expires_at',now()+interval '1 hour','max_capacity',3));"
q -c "set role authenticated;set request.jwt.claim.sub='$b';select public.rpc_set_meetup_rsvp('$activity','$b',true);"
start_first "$b" "select public.rpc_set_meetup_rsvp('$activity','$b',false);"
start_second "$b" "select public.d14_send_gathering('$b','activity','$activity','a1400000-0000-4000-8000-000000000097','Must not send after leave');"
commit_first
if wait "$second_pid";then echo 'Departed member sent';exit 1;fi;second_pid=
grep -q '42501' "$tmp/second.log"
[[ "$(q -c "select count(*) from private.d14_gathering_messages where activity_id='$activity'")" == 0 ]]
start_first "$a" "select public.e01_manage_event('$a','$event',true,null);"
start_second "$a" "select public.d14_send_gathering('$a','event','$event','a1400000-0000-4000-8000-000000000098','Must not announce after cancel');"
commit_first
if wait "$second_pid";then echo 'Canceled organizer sent';exit 1;fi;second_pid=
grep -q '42501' "$tmp/second.log"
[[ "$(q -c "select count(*) from private.d14_gathering_messages where event_id='$event'")" == 0 ]]
echo 'G01 REAL TWO-SESSION LEAVE/CANCEL SEND REFUSAL PASSED'
