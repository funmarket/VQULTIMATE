#!/usr/bin/env bash
# Many people at once, balances, backup and restore. Throwaway database only; it leaves data behind.
set -euo pipefail
cd "$(dirname "$0")/../.."
q() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }
person() { echo "cccccccc-0000-4000-8000-$(printf %012d "$1")"; }
as() { echo "set role authenticated; select set_config('request.jwt.claim.sub','$(person "$1")',false);"; }

for n in 1 2 3 4 5 6; do
  q -c "insert into auth.users(id, raw_user_meta_data) values ('$(person $n)', '{\"handle\":\"gate$n\",\"display_name\":\"Gate $n\"}')"
  q -c "$(as $n) select public.rpc_confirm_adult('1990-01-01')" >/dev/null
done

# 20 payments of 100 at the same moment from a wallet of 1000, each sent twice: 10 succeed, none is paid twice.
for i in $(seq 20); do for again in 1 2; do
  q -c "$(as 1) select public.rpc_send_vq('gate$((i % 5 + 2))',100,'tip','x','gate-$i')" >/dev/null 2>&1 &
done; done; wait || true
[ "$(q -c "select available_balance::int from public.vq_accounts where user_id='$(person 1)'")" = 0 ] || { echo "wallet 1 is not empty"; exit 1; }
[ "$(q -c "select count(*) from public.vq_transactions where from_user_id='$(person 1)'")" = 10 ] || { echo "wrong number of payments"; exit 1; }
[ "$(q -c "select sum(available_balance)::int from public.vq_accounts where user_id::text like 'cccccccc-%'")" = 6000 ] || { echo "VQ was created or lost"; exit 1; }

# 10 people arrive at the same moment for a gift with 90 VQ waiting (nobody shared the spot): exactly 9 get 10.
spot=cccccccc-0000-4000-8000-0000000000aa
q -c "insert into public.places(id,name,lat,lng) values ('$spot','Gate Spot',36.8,10.1)"
q -c "$(as 3) select public.rpc_send_karma('$spot',100,'gate-karma')" >/dev/null
for n in $(seq 11 20); do
  q -c "insert into auth.users(id, raw_user_meta_data) values ('$(person $n)', '{\"handle\":\"gate$n\",\"display_name\":\"Gate $n\"}')"
  q -c "$(as $n) select public.rpc_confirm_adult('1990-01-01')" >/dev/null
done
for n in $(seq 11 20); do q -c "$(as $n) select public.rpc_submit_checkin_and_validation('$spot',36.8,10.1,'yes')" >/dev/null 2>&1 & done; wait || true
claimed=$(q -c "select count(*)||'/'||sum(vq) from public.karma_claims c join public.place_promotions p on p.id=c.pot_id where p.place_id='$spot'")
left=$(q -c "select remaining_vq_pool from public.place_promotions where place_id='$spot'")
[ "$claimed/$left" = "9/90/0" ] || { echo "gift over- or under-paid: $claimed, $left left"; exit 1; }

# One person leaves; everyone else's balance still matches its records.
q -c "select public.vq_erase_account('$(person 2)')" >/dev/null
rows=$(q -f supabase/checks/vq_reconcile.sql | grep cccccccc- || true)
[ -z "$rows" ] || { echo "balances do not match: $rows"; exit 1; }

# The 18+ switch: on stops an unconfirmed person, off lets them post.
new=$(person 9)
q -c "insert into auth.users(id, raw_user_meta_data) values ('$new', '{\"handle\":\"gate9\",\"display_name\":\"Gate 9\"}')"
post="set role authenticated; select set_config('request.jwt.claim.sub','$new',false); insert into public.vibe_posts(id,user_id,username,caption) values ('gate9','usr_$new','gate9','x')"
switch() { q -c "create or replace function safety.age_check_on() returns boolean language sql stable set search_path = '' as 'select $1'"; }
switch true
refusal=$(q -c "$post" 2>&1 >/dev/null || true)
case "$refusal" in *"18 or older"*) ;; *) echo "age check did not stop the post: $refusal"; exit 1;; esac
switch false
q -c "$post" >/dev/null

# Backup and restore, as in docs/release/go-live.md: same rows, same access rules.
copy="${PGDATABASE}_restored"; dump=$(mktemp)
count() { PGDATABASE=$1 q -c "select (select count(*) from public.vq_transactions), (select sum(available_balance) from public.vq_accounts), (select count(*) from public.profiles), (select count(*) from pg_policies), (select count(*) from pg_trigger where not tgisinternal)"; }
dropdb --if-exists "$copy"; createdb "$copy"
pg_dump -Fc -f "$dump" && pg_restore --exit-on-error -d "$copy" "$dump"
before=$(count "$PGDATABASE"); after=$(count "$copy"); dropdb "$copy"; rm -f "$dump"
[ "$before" = "$after" ] || { echo "restore differs: $before / $after"; exit 1; }
echo "RELEASE GATE PASSED"
