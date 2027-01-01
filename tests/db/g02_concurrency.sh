#!/usr/bin/env bash
# Actual contention, no test clocks in production functions.
set -euo pipefail
q(){ psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
a=a2300000-0000-4000-8000-000000000091
b=a2300000-0000-4000-8000-000000000092
venue=a2300000-0000-4000-8000-000000000094
event=a2300000-0000-4000-8000-000000000095
activity=a2300000-0000-4000-8000-000000000096
tmp=$(mktemp -d)
first_pid= second_pid= first_fd=
cleanup(){ [[ -z "$first_pid" ]] || kill "$first_pid" 2>/dev/null || true; [[ -z "$second_pid" ]] || kill "$second_pid" 2>/dev/null || true; rm -rf "$tmp"; }
trap cleanup EXIT
q -c "insert into auth.users(id,raw_user_meta_data) values ('$a','{\"handle\":\"g02racea\"}'),('$b','{\"handle\":\"g02raceb\"}'); insert into public.profiles(id,handle,display_name,account_type) select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle',case when id='$a' then 'pro' else 'vibe' end from auth.users where id in('$a','$b') on conflict(id) do update set account_type=excluded.account_type; insert into public.account_safety(auth_user_id,adult_confirmed_at) select id,now() from auth.users where id in('$a','$b') on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;insert into public.places(id,name,lat,lng) values('$venue','G02 race venue',34.74,10.76);"
q -c "set role authenticated;set request.jwt.claim.sub='$a';select public.e01_publish_event('$a','$event',jsonb_build_object('title','Race Event','place_id','$venue','category','MUSIC','starts_at',clock_timestamp()+interval '2 hours','ends_at',clock_timestamp()+interval '3 hours','max_capacity',3,'admission_kind','free'));select public.a01_publish_activity('$a','$activity',jsonb_build_object('title','Race Activity','place_id','$venue','activity_category','PHOTOGRAPHY','starts_at',clock_timestamp()+interval '2 hours','expires_at',clock_timestamp()+interval '3 hours','max_capacity',3));"
q -c "set role authenticated;set request.jwt.claim.sub='$b';select public.rpc_set_meetup_rsvp('$activity','$b',true);select public.e01_set_event_rsvp('$b','$event',true);select public.g02_set_reminder('$b','activity','$activity',true);select public.g02_set_reminder('$b','event','$event',true);"
start_first(){
 local sql=$1
 mkfifo "$tmp/commands"
 exec {first_fd}<>"$tmp/commands"
 PGAPPNAME=g02-holder q <"$tmp/commands" >"$tmp/holder.log" 2>&1 &
 first_pid=$!
 printf "begin;\n%s\n\\\\echo G02_LOCK_HELD\n" "$sql" >&"$first_fd"
 local end=$((SECONDS+10))
 until grep -q '^G02_LOCK_HELD$' "$tmp/holder.log";do
  if ! kill -0 "$first_pid" 2>/dev/null || ((SECONDS >= end));then cat "$tmp/holder.log";exit 1;fi
  sleep .05
 done
}
commit_first(){
 printf 'commit;\n\\q\n' >&"$first_fd"
 wait "$first_pid";first_pid=
 exec {first_fd}>&-;first_fd=
 rm "$tmp/commands"
}
deliver(){ q -c "select private.g02_deliver_reminders();"; }
count_for(){ q -c "select count(*) from public.notifications where user_id='$b' and action_url='$1'"; }
# Canonical Activity lock remains held while its saved start passes. Runner has
# bounded lock_timeout, so it skips now and must not send on a retry after start.
q -c "update public.place_meetups set starts_at=clock_timestamp()+interval '3 seconds' where id='$activity';"
start_first "select id from public.place_meetups where id='$activity' for update;"
[[ "$(q -c "select clock_timestamp()<starts_at from public.place_meetups where id='$activity'")" == t ]]
deliver
[[ "$(count_for activity:$activity)" == 0 ]]
while [[ "$(q -c "select clock_timestamp()>=starts_at from public.place_meetups where id='$activity'")" != t ]];do sleep .05;done
commit_first
deliver
[[ "$(count_for activity:$activity)" == 0 ]]
# The same deadline-under-lock case in the official Event owner.
q -c "update public.flash_events set starts_at=clock_timestamp()+interval '3 seconds' where id='$event';"
start_first "select id from public.flash_events where id='$event' for update;"
[[ "$(q -c "select clock_timestamp()<starts_at from public.flash_events where id='$event'")" == t ]]
deliver
[[ "$(count_for event:$event)" == 0 ]]
while [[ "$(q -c "select clock_timestamp()>=starts_at from public.flash_events where id='$event'")" != t ]];do sleep .05;done
commit_first
deliver
[[ "$(count_for event:$event)" == 0 ]]
# Actual attendance change racing the due runner prevents the notification and
# the opt-in is removed on commit, not silently restored after rejoining.
q -c "update public.place_meetups set starts_at=clock_timestamp()+interval '20 minutes' where id='$activity';"
start_first "set local role authenticated;set local request.jwt.claim.sub='$b';select public.rpc_set_meetup_rsvp('$activity','$b',false);"
deliver
commit_first
deliver
[[ "$(count_for activity:$activity)" == 0 ]]
q -c "set role authenticated;set request.jwt.claim.sub='$b';select public.rpc_set_meetup_rsvp('$activity','$b',true);"
[[ "$(q -c "select count(*) from private.g02_reminders where actor='$b' and activity_id='$activity'")" == 0 ]]
q -c "set role authenticated;set request.jwt.claim.sub='$b';select public.g02_set_reminder('$b','activity','$activity',true);"
# Two independent due scheduler runs. Hold the first transaction open to prove
# second cannot deliver again while the first notification is uncommitted.
start_first "select private.g02_deliver_reminders();"
deliver
commit_first
deliver
[[ "$(count_for activity:$activity)" == 1 ]]
# Official Event cancellation also races under owner locks.
q -c "update public.flash_events set starts_at=clock_timestamp()+interval '20 minutes' where id='$event';"
start_first "set local role authenticated;set local request.jwt.claim.sub='$a';select public.e01_manage_event('$a','$event',true,null);"
deliver
commit_first
deliver
[[ "$(count_for event:$event)" == 0 ]]
echo 'G02 REAL TWO-SESSION DEADLINE, LEAVE, CANCELLATION AND DELIVERY DEDUP PASSED'
