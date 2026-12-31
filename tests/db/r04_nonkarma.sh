#!/usr/bin/env bash
# Exact released schema profile: same migration sequence, omit only the deferred Karma migration.
set -euo pipefail
cd "$(dirname "$0")/../.."
run(){ psql -X -q -v ON_ERROR_STOP=1 "$@"; }
run -f tests/db/stubs.sql
run -f supabase/baseline/schema.sql
run -c 'grant select(object_path) on public.trail_media to authenticated,anon'
while IFS= read -r migration;do
 [[ "$migration" == *20261224200000_vibe_karma.sql ]] && continue
 if [[ "$migration" == *20261231160000_reciprocal_pull_integrity.sql ]]; then
   run -f tests/db/r05_legacy_fixture.sql
   bash tests/db/r05_collision.sh
   PGOPTIONS="${PGOPTIONS:-} -c vq.r05_keep_pull_id=r05_old_pending -c vq.r05_cancel_pull_id=r05_collision" run -f "$migration"
   run -At -f tests/db/r05_collision_readback.sql
 else
   run -f "$migration"
 fi
done < <(sed -n 's/^run -f \(supabase\/migrations\/[^ ]*\)$/\1/p' tests/db/run.sh)
run -c "do \$\$ begin assert to_regclass('public.karma_claims') is null;assert not exists(select 1 from information_schema.columns where table_schema='public' and table_name='place_promotions' and column_name='kind');assert to_regprocedure('public.vq_place_karma(text[])') is null;end \$\$;"
run -At -f tests/db/r04_integrity.sql
run -At -f tests/db/place_freshness_validations.sql
bash tests/db/r04_concurrency.sh
run -At -f tests/db/r05_legacy_readback.sql
run -At -f tests/db/r05_integrity.sql
bash tests/db/r05_concurrency.sh
echo 'R04/R05 RELEASED NON-KARMA PROFILE PASSED'
