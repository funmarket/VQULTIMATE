#!/usr/bin/env bash
# Disposable database only; concurrent retries must yield one canonical membership.
set -euo pipefail
cd "$(dirname "$0")/../.."
q(){ psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
owner=c0110000-0000-4000-8000-000000000001
member=c0110000-0000-4000-8000-000000000002
intent=c0110000-0000-4000-8000-000000000011
as(){ printf "set role authenticated; set request.jwt.claim.sub='%s';" "$1"; }
q -c "insert into auth.users(id,raw_user_meta_data) values('$owner','{\"handle\":\"c01raceowner\"}'),('$member','{\"handle\":\"c01racemember\"}')"
q -c "insert into public.profiles(id,handle,display_name,account_type) select 'usr_'||id::text,raw_user_meta_data->>'handle',raw_user_meta_data->>'handle','vibe' from auth.users where id in('$owner','$member') on conflict(id) do nothing"
q -c "$(as "$owner") select public.rpc_confirm_adult('1990-01-01')"
q -c "$(as "$member") select public.rpc_confirm_adult('1990-01-01')"
payload='{"name":"C01 race group","handle":"c01_race_group","icon":"users","category":"Social","theme":"Shared Moments","city":"","mission":"Disposable concurrency test group.","privacy":"public"}'
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT
q -c "$(as "$owner") select public.c01_create('$owner','$intent','$payload')->>'id'" >"$tmp/a" & a=$!
q -c "$(as "$owner") select public.c01_create('$owner','$intent','$payload')->>'id'" >"$tmp/b" & b=$!
wait "$a";wait "$b"
g="$(tail -1 "$tmp/a")"; [ "$g" = "$(tail -1 "$tmp/b")" ]
q -c "$(as "$member") select public.c01_member('$member','$g','join')->>'membership'" >"$tmp/a" & a=$!
q -c "$(as "$member") select public.c01_member('$member','$g','join')->>'membership'" >"$tmp/b" & b=$!
wait "$a";wait "$b"
[ "$(tail -1 "$tmp/a")" = active ] && [ "$(tail -1 "$tmp/b")" = active ]
[ "$(q -c "select count(*) from private.c01_communities where created_by='$owner' and intent_id='$intent'")" = 1 ]
[ "$(q -c "select count(*) from public.community_members where community_id='$g' and membership_status='active'")" = 2 ]
q -c "select public.vq_erase_account('$member');select public.vq_erase_account('$owner');"
echo 'C01 concurrent creation and join replay passed'
