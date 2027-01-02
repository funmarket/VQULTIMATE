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
 [[ "$migration" == *20261231160000_reciprocal_pull_integrity.sql ]] && run -f tests/db/r05_legacy_fixture.sql
 [[ "$migration" == *20270102040000_c01_communities.sql ]] && run -f tests/db/c01_legacy_fixture.sql
 run -f "$migration"
done < <(sed -n 's/^run -f \(supabase\/migrations\/[^ ]*\)$/\1/p' tests/db/run.sh)
run -c "do \$\$ begin assert to_regclass('public.karma_claims') is null;assert not exists(select 1 from information_schema.columns where table_schema='public' and table_name='place_promotions' and column_name='kind');assert to_regprocedure('public.vq_place_karma(text[])') is null;end \$\$;"
run -At -f tests/db/r04_integrity.sql
run -At -f tests/db/place_freshness_validations.sql
bash tests/db/r04_concurrency.sh
run -At -f tests/db/r05_legacy_readback.sql
run -At -f tests/db/r05_integrity.sql
bash tests/db/r05_concurrency.sh
run -At -f tests/db/r06_integrity.sql
bash tests/db/r06_concurrency.sh
run -At -f tests/db/r08_profile_save.sql
run -At -f tests/db/r10_media_intents.sql
bash tests/db/r10_concurrency.sh
run -At -f tests/db/a01_activities.sql
run -At -f tests/db/e01_official_events.sql
bash tests/db/e01_concurrency.sh
run -At -f tests/db/d04_pulse_activity.sql
run -At -f tests/db/d13_media_integrity.sql
run -At -f tests/db/g01_gathering_communication.sql
bash tests/db/g01_concurrency.sh
run -At -f tests/db/g02_reminders.sql
bash tests/db/g02_concurrency.sh
run -At -f tests/db/gathering_discovery.sql
run -At -f tests/db/vq_event_scale.sql
run -At -f tests/db/sv01_suggestions.sql
bash tests/db/sv01_concurrency.sh
run -At -f tests/db/c01_communities.sql
bash tests/db/c01_concurrency.sh
echo 'R04/R05/R06/R08/R10/A01/E01/G01/G02/SV01 RELEASED NON-KARMA PROFILE PASSED'
