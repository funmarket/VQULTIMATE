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
