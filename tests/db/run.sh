#!/usr/bin/env bash
# Rebuild the structure in an EMPTY throwaway database (PGHOST etc. select it) and test the migrations.
set -euo pipefail
cd "$(dirname "$0")/../.."
run() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
run -f tests/db/stubs.sql
run -f supabase/baseline/schema.sql
# The baseline dump omits column grants from the existing Trail media rollout.
# Both roles have SELECT(object_path) in the hosted schema; Storage RLS references it.
run -c "grant select(object_path) on public.trail_media to authenticated, anon;"
run -f supabase/migrations/20261224120000_server_side_identity.sql
run -At -f tests/db/server_side_identity.sql
run -f supabase/migrations/20261224130000_access_rules.sql
run -At -f tests/db/access_rules.sql
run -f supabase/migrations/20261224140000_places_in_view.sql
run -At -f tests/db/places_in_view.sql
run -f supabase/migrations/20261224150000_load_and_pulls.sql
run -At -f tests/db/load_and_pulls.sql
run -f supabase/migrations/20261224160000_trust_and_safety.sql
run -At -f tests/db/trust_and_safety.sql
run -f supabase/migrations/20261224170000_app_errors.sql
run -At -f tests/db/app_errors.sql
run -f supabase/migrations/20261224180000_visitors.sql
run -At -f tests/db/visitors.sql
run -f supabase/migrations/20261224190000_place_freshness.sql
run -At -f tests/db/place_freshness.sql
run -f supabase/migrations/20261224200000_vibe_karma.sql
run -At -f tests/db/vibe_karma.sql
run -f supabase/migrations/20261224220000_real_place_ratings.sql
run -At -f tests/db/real_place_ratings.sql
run -f supabase/migrations/20261228190000_recent_checkins.sql
run -At -f tests/db/recent_checkins.sql
run -f supabase/migrations/20261229120000_mutual_echo_dms.sql
run -f tests/db/dm_legacy_threads.sql
run -f supabase/migrations/20261229140000_dm_requests.sql
run -At -f tests/db/dm_requests.sql
run -f supabase/migrations/20261229160000_guardian_reviews_handshake.sql
run -At -f tests/db/guardian_reviews_handshake.sql
run -f supabase/migrations/20261229205436_pulse_dm_media_and_realtime.sql
run -At -f tests/db/pulse_dm_media.sql
run -f supabase/migrations/20261229230800_handshake_decisions_and_pending_pair.sql
run -At -f tests/db/handshake_decisions.sql
bash tests/db/handshake_concurrency.sh
run -f supabase/migrations/20261230001000_drift_announcements_alias_validation.sql
run -At -f tests/db/drift_announcements.sql
run -f supabase/migrations/20261230003000_edge_request_rate_limits.sql
run -At -f tests/db/edge_rate_limits.sql
bash tests/db/edge_rate_concurrency.sh
run -f supabase/migrations/20261230014000_place_freshness_validation_truth.sql
run -At -f tests/db/place_freshness_validations.sql
run -f supabase/migrations/20261230230000_drift_private_lifecycle.sql
run -At -f tests/db/drift_private_lifecycle.sql
run -f supabase/migrations/20261230231000_drift_anonymous_projection.sql
run -At -f tests/db/drift_anonymous_projection.sql
run -f tests/db/drift_legacy_media_fixture.sql
run -f supabase/migrations/20261230232000_drift_private_media.sql
run -At -f tests/db/drift_private_media.sql
run -f supabase/migrations/20261230233000_drift_release_hardening.sql
run -At -f tests/db/drift_release_hardening.sql
bash tests/db/drift_concurrency.sh
run -f supabase/migrations/20261231000000_vq_transfer_intents.sql
run -At -f tests/db/vq_transfer_intents.sql
bash tests/db/vq_transfer_concurrency.sh
run -f supabase/migrations/20261231014000_notification_scope.sql
run -At -f tests/db/notification_scope.sql
run -f supabase/migrations/20261231030000_handshake_review_integrity.sql
run -At -f tests/db/r03_handshake_integrity.sql
bash tests/db/r03_concurrency.sh
run -f supabase/migrations/20261231040000_place_integrity.sql
run -At -f tests/db/r04_integrity.sql
run -At -f tests/db/place_freshness_validations.sql
bash tests/db/r04_concurrency.sh
run -f tests/db/r05_legacy_fixture.sql
bash tests/db/r05_collision.sh
run -f supabase/migrations/20261231160000_reciprocal_pull_integrity.sql
run -At -f tests/db/r05_legacy_readback.sql
run -At -f tests/db/r05_integrity.sql
bash tests/db/r05_concurrency.sh
run -f supabase/migrations/20261231182000_gathering_venue_rsvp_integrity.sql
run -At -f tests/db/r06_integrity.sql
bash tests/db/r06_concurrency.sh
run -f supabase/migrations/20261231220300_profile_atomic_save.sql
run -At -f tests/db/r08_profile_save.sql
run -f supabase/migrations/20270101003000_media_intents.sql
run -At -f tests/db/r10_media_intents.sql
bash tests/db/r10_concurrency.sh
run -f supabase/migrations/20270101022000_activities_lifecycle.sql
run -At -f tests/db/a01_activities.sql
run -f supabase/migrations/20270101030000_official_events.sql
run -At -f tests/db/e01_official_events.sql
bash tests/db/e01_concurrency.sh
run -f supabase/migrations/20270101143000_gathering_communication.sql
run -f supabase/migrations/20270101190000_pulse_activity.sql
run -f supabase/migrations/20270101200000_d13_media_integrity.sql
run -f supabase/migrations/20270101201000_g01_history_window.sql
run -f supabase/migrations/20270101202000_gathering_discovery.sql
run -f supabase/migrations/20270101223000_gathering_reminders.sql
run -At -f tests/db/g02_reminders.sql
bash tests/db/g02_concurrency.sh
run -At -f tests/db/d04_pulse_activity.sql
run -At -f tests/db/d13_media_integrity.sql
run -At -f tests/db/g01_gathering_communication.sql
bash tests/db/g01_concurrency.sh
run -At -f tests/db/gathering_discovery.sql
run -At -f tests/db/vq_event_scale.sql
run -f supabase/migrations/20270101233000_suggest_vibe.sql
run -At -f tests/db/sv01_suggestions.sql
bash tests/db/sv01_concurrency.sh
run -f tests/db/c01_legacy_fixture.sql
run -f supabase/migrations/20270102040000_c01_communities.sql
run -At -f tests/db/c01_communities.sql
bash tests/db/c01_concurrency.sh
bash tests/db/release_gate.sh
