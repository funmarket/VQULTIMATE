#!/usr/bin/env bash
# Two real transactions, synchronization on observed lock waits (not timing guesses).
set -euo pipefail
q(){ psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
a=a1010000-0000-4000-8000-000000000091
v=a1010000-0000-4000-8000-000000000092
i=a1010000-0000-4000-8000-000000000093
j=a1010000-0000-4000-8000-000000000094
k=a1010000-0000-4000-8000-000000000095
tmp=$(mktemp -d); first_pid= second_pid= first_fd=
cleanup(){ [[ -z "$first_pid" ]] || kill "$first_pid" 2>/dev/null || true; [[ -z "$second_pid" ]] || kill "$second_pid" 2>/dev/null || true; rm -rf "$tmp"; }
trap cleanup EXIT
q -c "insert into auth.users(id,raw_user_meta_data) values ('$a','{\"handle\":\"r10race\"}'); insert into public.profiles(id,handle,display_name) values ('usr_$a','r10race','r10race') on conflict(id) do nothing; insert into public.account_safety(auth_user_id,adult_confirmed_at) values('$a',now()) on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at;insert into public.places(id,name,lat,lng) values('$v','R10 race venue',34.74,10.76);"
prepare(){
 local id=$1
 q -c "set role authenticated;set request.jwt.claim.sub='$a';select public.r10_begin_media('$a','$id','meetup',jsonb_build_object('place_id','$v','place_title','Race venue','host_name','race','title','R10 race','description','','starts_at',now(),'expires_at',now()+interval '1 hour','max_capacity',4,'lat',34.74,'lng',10.76),'image/jpeg',12,repeat('a',64));insert into storage.objects(bucket_id,name,owner_id,metadata) values('vibe-media','meetups/r10/$a/$id.jpg','$a','{\"mimetype\":\"image/jpeg\",\"size\":12}');select public.test_d13_fixture_attest('$id');"
}
start_first(){
 mkfifo "$tmp/commands";exec {first_fd}<>"$tmp/commands"
 PGAPPNAME=r10-first q <"$tmp/commands" >"$tmp/first.log" 2>&1 & first_pid=$!
 printf '%s\n' 'begin;' 'set local role authenticated;' "set local request.jwt.claim.sub='$a';" 'set local request.jwt.claims='\''{"iss":"https://example.test/auth/v1"}'\'';' "$1" '\echo R10_LOCK_HELD' >&"$first_fd"
 local end=$((SECONDS+10))
 until grep -q '^R10_LOCK_HELD$' "$tmp/first.log";do
  if ! kill -0 "$first_pid" 2>/dev/null || ((SECONDS>=end));then cat "$tmp/first.log";exit 1;fi
  sleep .05
 done
}
start_second(){
 PGAPPNAME=r10-second q -c "set role authenticated;set request.jwt.claim.sub='$a';set request.jwt.claims='{\"iss\":\"https://example.test/auth/v1\"}';$1" >"$tmp/second.log" 2>&1 & second_pid=$!
 local end=$((SECONDS+10))
 until [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='r10-second' and wait_event_type='Lock')")" == t ]];do
  if ! kill -0 "$second_pid" 2>/dev/null || ((SECONDS>=end));then cat "$tmp/second.log";exit 1;fi
  sleep .05
 done
}
commit_first(){ printf '%s\n' 'commit;' '\q' >&"$first_fd";wait "$first_pid";first_pid=;exec {first_fd}>&-;first_fd=;rm "$tmp/commands"; }
prepare "$i"
finalize_i="select public.r10_finalize_media('$a','$i','https://example.test/storage/v1/object/public/vibe-media/meetups/r10/$a/$i.jpg');"
start_first "$finalize_i";start_second "$finalize_i";commit_first
wait "$second_pid";second_pid=
[[ "$(q -c "select count(*) from public.place_meetups where id='$i'")" == 1 ]]
[[ "$(q -c "select state from private.r10_media_intents where id='$i'")" == attached ]]
prepare "$j"
start_first "select public.r10_claim_media_cleanup('$a','$j');"
start_second "select public.r10_finalize_media('$a','$j','https://example.test/storage/v1/object/public/vibe-media/meetups/r10/$a/$j.jpg');"
commit_first
if wait "$second_pid";then echo 'Cleanup claim failed to fence finalization';exit 1;fi
second_pid=
grep -q 'Media no longer attachable' "$tmp/second.log"
[[ "$(q -c "select count(*) from public.place_meetups where id='$j'")" == 0 ]]
prepare "$k"
start_first "select public.r10_finalize_media('$a','$k','https://example.test/storage/v1/object/public/vibe-media/meetups/r10/$a/$k.jpg');"
start_second "select public.r10_claim_media_cleanup('$a','$k');"
commit_first
wait "$second_pid";second_pid=
grep -q '"state": "attached"' "$tmp/second.log"
[[ "$(q -c "select count(*) from public.place_meetups where id='$k'")" == 1 ]]
echo 'R10 REAL TWO-SESSION CONCURRENCY PASSED'
