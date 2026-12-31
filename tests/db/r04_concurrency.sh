#!/usr/bin/env bash
# Two transactions in the disposable database only.
set -euo pipefail
q(){ psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
a=aaaa0400-0000-4000-8000-000000000001
b=aaaa0400-0000-4000-8000-000000000002
c=aaaa0400-0000-4000-8000-000000000003
p=aaaa0400-0000-4000-8000-000000000010
tmp=$(mktemp -d)
trap '[[ -z "${first:-}" ]] || kill "$first" 2>/dev/null || true; [[ -z "${second:-}" ]] || kill "$second" 2>/dev/null || true; rm -rf "$tmp"' EXIT
q -c "insert into auth.users(id,raw_user_meta_data) values ('$a','{\"handle\":\"r04a\"}'),('$b','{\"handle\":\"r04b\"}'),('$c','{\"handle\":\"r04c\"}'); insert into public.account_safety(auth_user_id,adult_confirmed_at) values ('$a',now()),('$b',now()),('$c',now()) on conflict(auth_user_id) do update set adult_confirmed_at=excluded.adult_confirmed_at; insert into public.places(id,name,lat,lng) values ('$p','R04 concurrent place',36.8,10.1); insert into public.place_validations(place_id,user_id,verdict,confidence_delta,resulting_confidence,distance_meters,created_at) values ('$p','$c','yes',15,50,0,now()-interval '1 day');"
mkfifo "$tmp/commands";exec {fd}<>"$tmp/commands"
PGAPPNAME=r04-first q <"$tmp/commands" >"$tmp/first.log" 2>&1 & first=$!
printf '%s\n' "begin;" "set local role authenticated;" "set local request.jwt.claim.sub='$a';" "select public.rpc_submit_checkin_and_validation('$p',36.8,10.1,'yes')->>'new_confidence';" '\echo FIRST_HELD' >&"$fd"
end=$((SECONDS+15))
until grep -q '^FIRST_HELD$' "$tmp/first.log";do
 if ! kill -0 "$first" 2>/dev/null || ((SECONDS>=end));then cat "$tmp/first.log";exit 1;fi
 sleep .05
done
# Observe completion on the old implementation or a real transaction lock after the correction.
(
 set +e
 PGAPPNAME=r04-second q -c "set role authenticated;set request.jwt.claim.sub='$b';select public.rpc_submit_checkin_and_validation('$p',36.8,10.1,'yes')->>'new_confidence';" >"$tmp/second.log" 2>&1
 status=$?;echo "$status" >"$tmp/done";exit "$status"
) & second=$!
end=$((SECONDS+15))
until [[ -f "$tmp/done" ]] || [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='r04-second' and wait_event_type='Lock')")" == t ]];do
 if ((SECONDS>=end));then cat "$tmp/second.log";exit 1;fi
 sleep .05
done
printf '%s\n' 'commit;' '\q' >&"$fd";wait "$first";first=;wait "$second";second=
grep -qx 65 "$tmp/first.log" || { cat "$tmp/first.log";exit 1; }
grep -qx 80 "$tmp/second.log" || { echo 'Lost confidence update: expected second 80';cat "$tmp/second.log";exit 1; }
[[ "$(q -c "select confidence||'/'||confirmations from public.vq_place_stats(array['$p'])")" == 80/3 ]]
echo 'R04 TWO ACTOR CONFIDENCE PASSED'
# Older transaction start must not determine the newest observation after another commit.
p2=aaaa0400-0000-4000-8000-000000000020
q -c "insert into public.places(id,name,lat,lng) values ('$p2','R04 ordering',36.8,10.1); insert into public.place_validations(place_id,user_id,verdict,confidence_delta,resulting_confidence,distance_meters,created_at) values ('$p2','$c','yes',15,50,0,now()-interval '1 day')"
exec {fd}>&-
rm "$tmp/commands";mkfifo "$tmp/commands";exec {fd}<>"$tmp/commands"
PGAPPNAME=r04-early q <"$tmp/commands" >"$tmp/early.log" 2>&1 & first=$!
printf '%s\n' 'begin;' 'select now();' '\echo EARLY' >&"$fd"
end=$((SECONDS+15));until grep -q '^EARLY$' "$tmp/early.log";do if ((SECONDS>=end));then cat "$tmp/early.log";exit 1;fi;sleep .05;done
q -c "set role authenticated;set request.jwt.claim.sub='$a'; select public.rpc_submit_checkin_and_validation('$p2',36.8,10.1,'yes')->>'new_confidence'" | grep -qx 65
printf '%s\n' 'set local role authenticated;' "set local request.jwt.claim.sub='$b';" "select public.rpc_submit_checkin_and_validation('$p2',36.8,10.1,'yes')->>'new_confidence';" 'commit;' '\q' >&"$fd";wait "$first";first=
grep -qx 80 "$tmp/early.log";[[ "$(q -c "select confidence from public.vq_place_stats(array['$p2'])")" == 80 ]]
# Moderation obtains the same place lock first: no stale validation or reward after hidden commit.
p3=aaaa0400-0000-4000-8000-000000000030
q -c "insert into public.places(id,name,lat,lng) values ('$p3','R04 moderation',36.8,10.1)"
q -c "set role authenticated;set request.jwt.claim.sub='$c';select public.rpc_fund_place_promotion('$p3',100,10)->>'success'" | grep -qx true
exec {fd}>&-;rm "$tmp/commands";mkfifo "$tmp/commands";exec {fd}<>"$tmp/commands"
PGAPPNAME=r04-hide q <"$tmp/commands" >"$tmp/hide.log" 2>&1 & first=$!
printf '%s\n' 'begin;' "update public.places set hidden_at=now() where id='$p3';" '\echo HIDDEN_HELD' >&"$fd"
end=$((SECONDS+15));until grep -q '^HIDDEN_HELD$' "$tmp/hide.log";do if ((SECONDS>=end));then cat "$tmp/hide.log";exit 1;fi;sleep .05;done
PGAPPNAME=r04-validation q -c "set role authenticated;set request.jwt.claim.sub='$a';select public.rpc_submit_checkin_and_validation('$p3',36.8,10.1,'yes')->>'success'" >"$tmp/rejected.log" 2>&1 & second=$!
end=$((SECONDS+15));until [[ "$(q -c "select exists(select 1 from pg_stat_activity where application_name='r04-validation' and wait_event_type='Lock')")" == t ]];do if ((SECONDS>=end));then cat "$tmp/rejected.log";exit 1;fi;sleep .05;done
printf '%s\n' 'commit;' '\q' >&"$fd";wait "$first";first=;wait "$second";second=
grep -qx false "$tmp/rejected.log"
[[ "$(q -c "select count(*) from public.place_checkins where place_id='$p3'")" == 0 ]]
[[ "$(q -c "select remaining_vq_pool from public.place_promotions where place_id='$p3'")" == 100 ]]
echo 'R04 COMMIT ORDER AND CONCURRENT MODERATION PASSED'

