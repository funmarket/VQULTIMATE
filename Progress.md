# VQULTIMATE — Progress and evidence register

**Document status:** AUDITED SOURCE/REMOTE SNAPSHOT — 2026-11-13. This is an execution tracker, not a declaration that the complete app is accepted or production ready.

**Repository:** funmarket/VQULTIMATE, branch main. **Inspected baseline:** ced6dedbe09cc260c3e99032df00073650e9764f (2026-11-13 audit). A new agent MUST re-read branch HEAD, documents and source at the start of work; this hash is a historical checkpoint, not a pinned execution target.

**Connected backend inspected read-only:** Supabase project avdfessrhbsqwlfmbdau (VQuestGemini). Listing showed 59 public tables, 15 Supabase migration-history records, PostGIS 3.3.7 installed, and two ACTIVE Edge Functions: sign-in-by-username v2 and nearby-places v8. These observations do not establish end-to-end product, RLS, UI or deployment acceptance.

## Evidence terminology (mandatory)

- **SOURCE OBSERVED:** named source code or UI exists at the inspected revision; not proof of working end-to-end behavior.
- **DEPLOYED SOURCE OBSERVED:** backend deployment source or version was read directly; not proof of request-level success.
- **NOT VERIFIED:** behavior/acceptance lacks current test, authenticated-user, browser or runtime evidence.
- **BLOCKED:** a directly inspected implementation currently cannot provide its advertised operation.
- **PROTOTYPE ONLY:** a separate ZIP or local demo; not integrated into this GitHub repository.
- **COMPLETE — VERIFIED:** reserved for an explicit acceptance contract with recorded, fresh, matching evidence; do not infer from green builds, file existence or UI cards.

The former register's blanket COMPLETED rows are reclassified below; a historical completion claim is not current acceptance evidence.

## Evidence-grounded feature inventory

| Feature / source boundary | Verified current fact | Acceptance status |
| --- | --- | --- |
| D01 auth / src/domains/d01_auth | Auth module and Supabase client wiring are present. No current signed-in/denied-session acceptance run was executed during this documentation audit. | SOURCE OBSERVED — NOT VERIFIED |
| D02 users / src/domains/d02_users | Profile/user module is present; data correctness, ownership and account-category acceptance were not tested. | SOURCE OBSERVED — NOT VERIFIED |
| Explore / src/components/ExploreTab.tsx | Existing MapLibre map, marker rendering, category UI, place cards and 23 km discovery scope are in source. | SOURCE OBSERVED — browser behavior NOT VERIFIED |
| D03 Orbit / src/domains/d03_vibe_orbit/api.ts | fetchNearbyPlaces invokes Supabase near-by discovery and enriches returned place IDs. | SOURCE OBSERVED — provider BLOCKED |
| Supabase nearby-places Edge Function | GitHub source returns 503 VENUE_DISCOVERY_UNAVAILABLE for POST; connected deployed v8 source also returns 503. The retired GET photo-proxy route returns 410. This is an explicit unavailable response, not a successful empty result. | BLOCKED — DEPLOYED SOURCE OBSERVED |
| D05 Vibe / src/domains/d05_vibe | Existing social/vibe module is not proof of the conceptual canonical D05 Places owner or D12 full social-content acceptance. | SOURCE OBSERVED — NOT VERIFIED |
| D06 purse / src/domains/d06_purse | A purse module exists; balances, transactions, idempotent ledger rights and real VQ award acceptance were not verified. | SOURCE OBSERVED — NOT VERIFIED |
| D07 Trails / Guardians; D08 Tours / Notifications | Legacy modules and UI exist. Distinct canonical Trails, Guardians, Tours and Notifications contracts still require owner/API/runtime reconciliation. | SOURCE OBSERVED — NOT VERIFIED |
| D10 activities / D11 events | Source directories exist. D11 createFlashEvent and submitVibeSuggestion currently return explicit unavailable errors, and list functions return empty results. | D11 BLOCKED; other paths NOT VERIFIED |
| Share / camera / social | ShareTab and legacy d04_share source exist. Neither file existence nor an in-app toast proves canonical D12 publication, D13 durable media or private access. | SOURCE OBSERVED — NOT VERIFIED |
| D13 media (conceptual) | No dedicated src/domains/d13_media module is present. src/domains/d13_vibe_flash has a different responsibility. Do not equate them. | OWNER IMPLEMENTATION NOT VERIFIED |
| D15 Drift / D17 matching / D19 reviews / D22 Handshake | Related source modules exist. Real bilateral permissions, messages, reviews, Handshakes and acceptance are outside this documentation-only audit. | SOURCE OBSERVED — NOT VERIFIED |
| User-added place from shared URL, OSM matching, Commons/Wikidata photo suggestion and uploads | Demonstrated in separate local VibeQuest test ZIP iterations in this conversation. Not committed or verified in VQULTIMATE source. Earlier link/photo regressions remain a reason for direct acceptance testing. | PROTOTYPE ONLY — GitHub integration NOT STARTED |

## Important source/database discrepancy

The repository contains **five migration SQL files** under supabase/migrations, while the connected backend lists **15 migration-history entries** and **59 public tables**. These inventories are not equivalent; no inference of migration parity or schema completeness is authorized. The connected backend contains a public.places table, and a read-only schema query found **no public.vibe_places table**, despite earlier Progress.md text claiming direct vibe_places queries.

The current root Requirements.md, structure.md and Database.md were short inherited VQgemini summaries and were not comprehensive governing specifications. See the reconciled identity/status notices in those files and the pinned historical approved reference texts. Preserve the approved 28-domain conceptual target without claiming the current directory names already satisfy it.

## Latest directed work awaiting integration

**MapLibre / OpenStreetMap place contributions:** User pastes a place-sharing link; resolver identifies possible place and preserves working Google-link recovery; real OSM/geocoding matches are selectable and ambiguities are flagged (e.g., Café vs Restaurant); user taps/edits a coordinate pin; available real metadata and reusable attributed imagery (including Commons/Wikidata) or user-uploaded photo form the editable draft; authorized persistent publication follows real backing-store, access and moderation contracts. Photo unavailability must not block place identification or be represented by a fabricated photo.

This is an **approved desired experience**, not a claim that a server-side resolver, place submission API, photo-rights pipeline or public rollout currently exists in VQULTIMATE. The local ZIP must not be mistaken for the canonical application.

## For the next working agent (mandatory freshness gates)

1. Start from the latest Product Owner instruction, then re-read Master Plan.md, Requirements.md, structure.md, Database.md and this Progress.md.
2. Inspect exact fresh GitHub branch/HEAD, relevant components/domain public APIs, migration files and connected backend before changing any statement or source. Check other agents' concurrent commits.
3. Resolve conceptual D01–D28 owners against current legacy folders; do not assume matching prefix numbers imply matching business domains.
4. Keep approved existing UI and working link-resolution behavior; no arbitrary substitutions, mock successful persistence, unlicensed photo copying, or replacement of current domain authorship.
5. Require a focused RED reproduction, minimal authorized change, GREEN tests, actual browser/provider check where applicable and exact-scope diff before reporting a fix.
6. Record **UNKNOWN** or **NOT VERIFIED** when proof is missing. No migration, push, merge, new dependency, or deployment is authorized by this tracker.

## Documentation audit boundaries

**Inspection methods:** GitHub repository connector (five Markdown documents, tree, source and history) and connected Supabase read-only project/table/migration/function listings and deployed nearby-places source. **No runtime browser journey, application test suite, migration application, source commit, user-data query or deployment was executed to obtain this snapshot.**

**Historical UI claims to preserve for later verification, not assert as completed:** no horizontal overflow, mobile-first shell, hidden scrollbars, auto-hiding bottom navigation, Vibe six subtabs, proper camera preview, EN/FR/AR/RTL and accurate accessible loading/error states.

**Do not turn a documentation refresh into an implementation command.**

## 2026-12-24 — Build foundation (branch `hardening/step-1-build-foundation`)

- `esbuild` raised to `^0.28.0` to match Vite's peer range; `bun.lock` refreshed. Bun remains the package manager.
- Added `test` and `typecheck` scripts and a CI workflow (install, typecheck, test, build).
- Four contract tests updated to match changes already on `main` (light theme classes, nav reset dependency, community place catalog replacing the fixed 23 km scope). Local result: 89/89.
- Live database structure saved in `supabase/baseline/schema.sql` (checksum-verified, replayed locally: 58 tables, 111 policies). No live database change; nothing merged or deployed.
- Product Owner direction: use only free services.

## 2026-12-24 — Broken flows (branch `hardening/step-2-broken-flows`)

- Migration `20261224120000_server_side_identity.sql` (applied to live 2026-12-24 with Product Owner approval; the baseline predates it): check-in, promotion funding and both RSVPs take the user from the session; distance is measured server-side; check-in rewards come only from a sponsor's funded pool.
- The unfunded hunt claim function is removed by that migration.
- App updated to match; invented balances and fixed "+500 VQ" hunt promises removed; app-wide error screen added.
- Database test `tests/db/run.sh` runs in CI against a rebuild of the baseline.
- The live database now expects this branch's app; older builds cannot check in, fund or RSVP. Deploying the app is still to be done.

### Next: step 3 (harden) — see the access rules entry below

Private-only access to direct messages, notifications, handshakes, drift data and uploads; owner-only edit/delete on posts, activity, community members, reviews, vibe checks and flashes; no self-granted drift moderator; close the writable `drift_emoji` view. Must finish before the first outside user. Then: map and speed, clean structure, features.
Product Owner constraints: free services only; repository stays public; no live database change, merge or deploy without explicit approval; no pull request unless asked.

## 2026-12-24 — Access rules (branch `hardening/step-3-access-rules`)

- Migration `20261224130000_access_rules.sql` written and tested on a throwaway rebuild (`tests/db/access_rules.sql`). **Not applied to live.** It must go live together with this branch's app.
- Private: direct messages, notifications (new owner column), handshakes, VibeChecks, search signals, Drift private threads/reveals/aliases. Owner-only changes on posts, comments, activity, community members, place reviews, VibeFlashes, meetups and flash events. Drift moderators cannot appoint themselves; `drift_emoji` is read-only.
- Server now decides bottle pickup, identity reveal, post/comment author names and post counters. Drift requires sign-in. Receipt photos go to the private `media` bucket; `media` and `users` buckets become private.
- App no longer reports a message, post, Handshake, notification read, reaction or Drift identity as saved when the server refused it. Demo direct messages and the made-up Drift alias fallback are removed.
- Sending VQ goes through `rpc_send_vq`: the server finds the recipient and an unknown name moves nothing. The hardcoded ID map is removed.
- One reaction per person per post, one pending Handshake per pair, one handle whatever the capitals. Upload size and type limits. Expired Drift data is swept by a scheduled job where `pg_cron` exists (not testable on the throwaway database).

Still open, not covered by step 3:
- Drift anonymity: signed-in users can read `sender_user_id` / `user_id` on Drift rows, so aliases can be traced to profiles. Closing it means hiding those columns on messages, private messages, presence, bottles and threads, addressing people by alias instead of account, a server function to start a private thread, and changes to the Drift API and its components. Owner to decide.
- New Vibe Flashes are still saved at a fixed central Tunis location (the form does not ask for one).
- `vibe-media` and `drift_media` stay public by link; `place_checkins` (who was where) and VibeFlash response locations are publicly readable.
- App writes that do not match the live tables: search-signal columns do not exist, `place_photos` bucket does not exist. (Meetup and VibeFlash creation are fixed; VibeFlash now uses `vibe_flash_events`.)
- Report, block, mute, account deletion, moderation queue and age gate do not exist yet. Planned first in step 6; required before the first outside user.
- A double tap can still send VQ or fund a promotion twice; not checked on a real device.

## 2026-12-24 — Map and speed

Branch `hardening/step-4-map`. Repository work only: nothing below is applied or deployed to the live project.

- Map library comes from the installed package and loads with the Explore tab; other tabs and dialogs also load when first opened. Both unpkg tags and two unused worker copies are gone.
- Basemap is OpenFreeMap (free, no key) instead of CARTO. If tiles cannot be reached the map keeps the places on a plain background, says so, and offers Retry; the list stays.
- Places are one clustered source. The map asks for its visible area when it stops moving and cancels the older request. The nearby list keeps nearest-first with no radius. Both are capped at 200.
- New unapplied migration `20261224140000_places_in_view.sql` (`vq_places_page`, one index). Measured on the throwaway database with 50,000 places: p95 about 60 ms.
- `nearby-places` reads through that function instead of the whole table, limits one client to 120 requests a minute per instance, and restricts browsers to `ALLOWED_ORIGINS` when that variable is set.
- Map moved above the Add a Place card and VibeFlash board so it is on the first phone screen.
- Imported reference files moved from `public/assets/aistudio` to `reference/aistudio`, so the site no longer serves them. The one image the app uses is now in `public/assets/drift`. Git history still holds them.

Release order (each step needs the owner's approval): apply the migration, then deploy `nearby-places`, then the app. The new function fails without the migration.

Checked in headless Chromium at 320 and 390px with stubbed data and tiles: placement, no sideways scroll, clustering, cluster zoom, new area request, no-tiles notice, light theme. Real OpenFreeMap dark and light tiles also load there. Not checked: a real phone, 2,000 points (a response carries at most 200), the Edge Function running on Supabase.

Still open: `ALLOWED_ORIGINS` needs the production address; a Flash on Home for a place outside the nearest 200 will not find its card; the main bundle is still about 570 kB.
- Owner request: map places are category icons instead of name pills, so the map is not crowded. A tap shows that place's name; a second tap on the pin or the name opens it. Groups still show a count.
- Without a device location the map opens on Tunis instead of a world view, with no user marker. The "23km : trust your instincts" line under Vibe Orbit is removed (owner decision).

## 2026-12-24 — Structure and load

Branch `hardening/step-5-structure`. Repository work only: nothing below is applied or deployed to the live project.

- Explore, Vibe and the Drift module are split by responsibility. Unused `d04_share` and `d10_activities` are removed. Screens no longer touch tables, files or server functions directly; places are created only through `domains/places`.
- `tests/architecture-boundaries.test.mjs` enforces it: domains are used through `index.ts`, one writing domain per table, listed cross-domain reads, and a row limit on every list read. Its allow-lists may only shrink.
- New unapplied migration `20261224150000_load_and_pulls.sql`: place activity in one request, Drift room counts in one request, eight indexes, the missing `place_photos` bucket, and accept/pass for connection pulls as one server step.
- Feeds, messages and lists are bounded; Gossip has "Show older posts". Trails, Guardians and galleries fetch only the profiles and photos they show. A burst of live changes causes one refresh, spread over 1 to 4 seconds. Polling stops while the page is hidden.
- Tailwind scans only `src`: build 50 s to about 3 s, CSS 326 kB to 239 kB.

Defects found and fixed:
- Accepting or passing a connection pull never saved: the app had no permission to update the table and reported success anyway.
- The promoted check-in button showed "Checked In" without saving anything. It now opens the real, location-checked flow.
- Place confidence and the check-in badges asked for columns that do not exist, so they were always empty.
- Gossip likes were never saved. Post and message ids came from the clock and could collide.
- One trail or Guardian with a missing profile hid the whole list.
- Invented balances, ratings and distances are gone. Drift admin controls ask the server instead of comparing names and emails.

Release order (each step needs the owner's approval): the three `20261224*` hardening migrations in order (130000, 140000, 150000), then `nearby-places`, then the app.

Still open: a trail's saved list is read, changed and written back, so two people saving at once can lose one save; your own earlier likes are not marked after a reload; the place card says "Verified Google Places venue" for every place (fixed by the approved-reference test); new `places` rows get made-up default ratings and counts from the database; no load test against a running Supabase stack yet (release gate).

## 2026-12-24 — Trust, safety and error handling

Branch `hardening/step-6-safety`. Repository work only: nothing below is applied or deployed to the live project.

- Unapplied migration `20261224160000_trust_and_safety.sql`: 18+ confirmation (the birth date is not stored), block, mute, reports with a copy of what was reported, moderation queue, suspension, decision log, and account deletion. Database triggers enforce block, age and suspension, so server functions are covered too. A blocked person cannot find out who blocked them.
- Account deletion erases profile, posts, messages, trails, check-ins and files. VQ records stay without a name, and the remaining balance is closed with a record. New Edge Function `delete-account` (not deployed); every step can be repeated.
- `domains/d21_safety` and `components/safety`: one shared sheet to report, mute and block, used on posts, comments, profiles, private messages, Drift, meetups, Vibe Flashes and trails. English, French and Arabic.
- Unapplied migration `20261224170000_app_errors.sql` and `domains/ops`: each tab and window keeps its own failure. Only the area, error type and code position are counted; never the message, person or location.

Defects found and fixed:
- "Report" in Drift said "Moderators notified" but recorded nothing.
- The administrator screen showed invented statuses such as "100% HEALTHY". It now shows waiting reports, suspended accounts and app errors.
- Private messages claimed encryption that does not exist, showed account ids instead of names, and hid a failed send.

Verified: typecheck, 109 tests, build, all database tests on a throwaway database, and the built app in headless Chromium with stubbed data at 320 px (dark, Arabic) and 390 px (light, English). Not verified: a real phone, `delete-account` on a running Supabase stack, and the report button on Drift, meetup, Vibe Flash, trail and message screens in a browser.

Release order (each step needs the owner's approval): migrations 130000, 140000, 150000, 160000, 170000 in order, then the functions `nearby-places` and `delete-account`, then the app straight after. Between migration 160000 and the new app nobody can post, because only the new app can ask for the age confirmation.

Still open: places cannot be reported yet; the birth date is what the person says it is; the administrator screen is English only.

## 2026-12-24 — Visitors, readable screens and release gate

Branch `hardening/step-6-safety`. Repository work only: nothing below is applied or deployed to the live project.

- Owner decision: the app is open without an account. Every tab can be browsed; starting an action opens one account prompt (`askForAccount()` in `d01_auth`, `components/AccountPrompt.tsx`, English, French, Arabic). The screen behind it and typed text stay. The passed-down `onRequireAuth` callbacks are gone; new actions call `askForAccount()`.
- Unapplied migration `20261224180000_visitors.sql`: strangers cannot read positions, personal check-ins or who joined a gathering. Totals stay public. Profile reads use `lib/profileColumns.ts`, because the database refuses other columns.
- Readable interface: 12 px text floor, 44 px tap areas, contrast, names on icon buttons, plain wording, initials instead of stock portraits. `tests/readable-interface.test.mjs` keeps it.
- Release gate: `tests/db/release_gate.sh` runs in CI (40 simultaneous payment attempts, balances against records, backup and restore, emergency switch). `tests/load/browse.js` simulates 200 people. `docs/release` holds the go-live runbook, phone walk-through and privacy policy draft.

Defects found and fixed:
- `profiles` let anyone read a stored latitude and longitude. Check-ins with name, place and time were public too.
- Home showed invented events and activities as live, and said that an event, RSVP or trail check-in was saved when nothing was stored. The lists now start empty; creating says it is not available yet.
- The Purse history showed sent VQ with a plus sign. The profile showed 0 VQ from a column nothing updates.
- Sign-in opened behind an open place card.

Lesson: a test double must filter like the real server. A stub that returned two profiles for a one-person lookup looked like a sign-in fault.

Verified: typecheck, 117 tests, build, all database tests on a throwaway database. Built app in headless Chromium with stubbed data: guest actions at 320 (dark, Arabic) and 390 (light, English), and an automated accessibility scan of the signed-in screens at 320 and 430. Load: 200 people for two minutes against a local PostgREST, Postgres and the real `nearby-places` code with 20,000 places and 20,000 posts: 12,471 requests, none failed, 95% within 34 ms. That does not measure Supabase's own network, plan limits, sign-in, writes or live updates.

Release order: `docs/release/go-live.md` replaces the earlier lists.

Still open: a real phone; `delete-account` on a running Supabase stack; storing events and activities; the free plan allows 200 live connections; Vercel Hobby is for non-commercial use only.

## Place freshness (branch hardening/step-6-safety, after main 47e5f5b)

Built behind `VITE_FEATURE_FRESHNESS`, off by default: "confirmed N days ago" / "not confirmed yet", open or closed
with an "Open now" filter on the nearby list, and a one-tap "something is wrong here" that reaches the moderation queue.
The administrator can hide a reported place; the row is kept. Migration `20261224190000_place_freshness.sql` is NOT applied.

To turn it on: apply that migration, then set `VITE_FEATURE_FRESHNESS=on` for the build and redeploy, in that order.

Limits: no existing place has opening hours yet, so open/closed appears only for places added with hours. Public holidays
are not known. Status is shown only within 100 km, where the viewer's clock matches the place. A hidden place can only be
restored by clearing `places.hidden_at` in the database. Plan links and venue owner claims are not built.

Lesson: a components folder named like a domain (`places`) trips the domain boundary test.

## Vibe Karma and map label (branch hardening/step-6-safety)

Built behind `VITE_FEATURE_KARMA`, off by default. Anyone can leave VQ at a place (tens): 70% waits for visitors,
20% goes to whoever shared the place, 10% is the app fee (recorded as spent, to nobody). Own place, unknown or
blocked sharer: the 20% joins the visitors. A visitor gets at most 10 VQ per gift, through the normal check-in
(within 33 m, once per 12 hours). Unclaimed VQ returns after 30 days. A private score shows in the Purse.
Migration `20261224200000_vibe_karma.sql` is NOT applied; it needs `20261224190000` first.

To turn it on: apply both migrations, set `VITE_FEATURE_KARMA=on`, redeploy.

Defaults chosen here, open to change: 10 VQ per visit, 30 days, fee leaves circulation.
Not built: venue QR proof, showing the score to others. Risk: the phone reports its own position, so arrivals
can be faked and several accounts could collect gifts. Do this before VQ is ever worth money.

The map now carries only a small "Vibe Orbit" label at its top left; the centred three-line caption is gone.

## Add a Place, domain folders and the 18+ switch (branch hardening/step-6-safety, after main d2d11ad)

- Links: the lookup is now `server/places/` (links, shortLinks, search, details, resolve). A pasted link is read at once.
  The name and pin inside the link are used even when OpenStreetMap has no match. The four fallback page readers run
  together (7 seconds at most, before up to 26 in turn). A link with its own name and pin waits 2.5 seconds at most for extra detail. With a pin, matches more than 1 km away are not offered.
  Accepted now: Google's country addresses, Apple Maps, `http://` or no `https://`, plain coordinates, Google's cookie page.
- `AddPlaceCard.tsx` went from 696 to 128 lines; the rest is in `src/components/addPlace/`. English, French, Arabic.
  Every option of the old form is kept. The app no longer invents a description or address when the person left them empty.
- A new place showed the table's sample rating (4.5, 25 reviews) until the next refresh. Only real columns are read now.
  The defaults are still in the live table.
- Domain folders carry the plan's numbers, one commit each. Device location moved from D05 to D04.
- `20261224210000_age_check_switch.sql` is NOT applied. It turns the 18+ question and its server check off together.
  It must be switched on again before launch; `docs/release/go-live.md` lists it.

Lesson: hiding the age question only in the app would have stopped new people from posting, because the server also checks.

Checked on the live site with real links: typed name, phone share, full Google link, OpenStreetMap building and museum,
coordinates and a Google share token answered in 0.2 to 2.1 seconds. That run found two faults, fixed after the release:
a dead short link took "Dynamic Link Not Found" for a place name, and streets came before the restaurant on them.
Not tested: a real maps.app.goo.gl link that works. A share link without a city can match places in other countries: add the city.

Lesson: stubbed answers cannot show what real error pages look like. Try one dead link as well as good ones.

Still large: ProfileModal, ProfileForm, CurateTrailModal, ExploreTab.

## Place details split into parts

`PlaceDetailModal.tsx` went from 718 lines to 146. It keeps the window, the tabs and the three sub-windows; the rest is in `src/components/placeDetail/`:
`usePlaceDetail` (all reads, RSVP and check-in result), `PlaceHero`, `PlaceTabs`, `InfoTab`, `VibeMatchCard`, `PlaceActions`, `MayorTab`, `MeetupsTab`, `CloseDetails`.
No text, style or behaviour changed. Checked by running the old and new versions side by side in a browser: 3 places, signed in and visitor,
with and without a promotion and meetups, 231 snapshots, same page and same requests in all. The promote, check-in and meetup windows were stand-ins there; their files did not change.

Lesson: compare a refactor with the old version, not with expectations, and wait until the page settles before each snapshot.

## Real place ratings

Every place showed a sample rating nobody gave. Now people rate a place with 1 to 5 stars, one rating each, and the database keeps the average
(`20261224220000_real_place_ratings.sql`; undo with `supabase/rollback/real_place_ratings.sql`). Publish the app before the migration.
The Home cards show real check-ins instead of a sample "vibe rating", and the false "Verified Google Places venue" line is gone.
Google's terms forbid copying its ratings and photos, and showing Places data with a map that is not Google's. The place page links to Google Maps instead.
The one allowed way to show them inside the app is Google's own Places UI Kit card, which needs a Google key.
Still sample numbers in the live table: `ai_match_score`, shown as "Vibe Match".

## Place details show only measured things

- Mayor and badges come from `rpc_get_venue_mayor_and_badges` (`fetchPlaceStanding`). The old reader expected field names the function never sent. No mayor, loading and failure each say so.
- The stored match score was the same for every visitor and hid the real calculation; it is no longer read. The reasons without data say that ("No search history yet"); their points did not change.
- The table fills in 4.5 stars and 25 reviews when nobody rated a place. That exact pair now shows as not rated.
- With location off, distance was measured from the middle of the map. It is now left out, and the check-in button says the distance is unknown.
- "Legendary Spot" only shows for places marked so in the database; the others say "Community spot".

Open: the other ratings in the table have no recorded source. The Explore cards call the first two places LEGENDARY and the rest RARE by position.
`rpc_get_venue_mayor_and_badges` answers for any user id it is given, so check-in totals of others can be read; fixing it needs a migration.

Lesson: a column default that looks like data becomes fake data on screen. Defaults for measured values should be null.

## Guardian details split into parts

`GuardianDetailModal.tsx` went from 654 lines to 96; the parts are in `src/components/guardianDetail/`
(`useGuardianHandshake`, `GuardianIdentity`, `GuardianAbout`, `GuardianTours`, `GuardianReviews`). No text, style or behaviour changed.
Old and new compared in a browser: 10 cases (pro and local, each handshake state, visitor), 87 snapshots, same page and same requests apart from random ids.

The screen now shows only what a guardian registered: no sample tour, age, rate, biography or city, and no "Verified Identity" badge (nothing checks identity).
Only the guardian's own tours and linked trails are listed, not every tour. Only tours have a booking button, because the database refuses reservations for other trails.

Open: the "APP SELFIE" tag sits on the public profile photo, which is not the selfie (the selfie is private).
Guardian reviews: the handshake requirement is checked only in the app, not by the database (needs a migration).
The hire window labels a flat-rate guardian "Free Hangout".

## Guardian reviews are saved or refused

A review the database refused showed as posted and was kept only on that device. Now it shows "not saved", the text stays in the box, and nothing is kept on the device. A failed load says so instead of "No reviews yet".

Lesson: a local copy made before the server answers turns every failure into a false success.

## Recent check-ins

Home now lists who checked in where in the last 30 days, for signed-in people, and "Last Check-in" shows your own (it was always empty).
Safety settings has "Hide my check-ins". Blocked and muted people do not show. Migration `20261228190000_recent_checkins.sql`; release it with the app.
The mayor function now answers badge counts only about the person asking.

## Handshake requests can be answered

Nobody could accept a request in the app: the only buttons were on the sender's profile and they searched by the sender's id.
The notifications window now lists requests sent to you, with Accept and Decline, and the profile buttons answer as you.

Waiting requests are counted on the bell, recounted at sign-in, when notifications close and when the app is shown again.

Open: the database still allows a review without an accepted Handshake.

Lesson: test a two-person flow from the second person's side.

## Explore map on phones

One finger now scrolls the page over the map and two move it; the full screen map keeps one-finger panning. The rings over the map are gone and coordinates are replaced by "Near you", "Finding you…" or "Location off" (suggested by the HOOMA map session, approved by the owner).
Checked in an emulated phone with real touch events: the old map moved and the page did not scroll; now the reverse. Not tried on a real phone.

The earlier note that `places_in_view` is unapplied is out of date: it is applied.

## share.google links

The reader stopped at the google.com stub page and depended on four free page readers to name the place; on 2026-12-29 three returned errors when tried. Google redirects the stub once more to a search address that holds the name, so the reader now follows it. A failed map search no longer discards a name that came from a link.
Lesson: test a link reader against the real redirect chain, and do not let a free third-party service be the only route to an answer.
