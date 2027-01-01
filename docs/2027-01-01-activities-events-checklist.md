# Events and Activities — execution checklist (2027-01-01)

> Use BASHIR source findings, Understand ownership, Build Web Apps and Superpowers executing-plans. No repeat audit. Owner changed sequence: finish A01 and E01 before Circles.

**Baseline:** VQULTIMATE `23a2c358a5a7172cf78e2afbdcfe83af0029fce4`; UX donor VQgemini `fe96aa780cfe35c88329e4456c9ab2b2c685fefa`. The donor uses localStorage, fictional users and substituted dates. Use its interaction flow only.

**Goal:** From Home a real member can publish a real Activity and RSVP, and an eligible organizer can publish an official Event and accept RSVPs. Both persist, reload, display honest counts and actual directions. No dead Create controls, stock business data, artificial coordinates, fake users, fake success or fake attendance.

**Boundaries:** D10 owns Activities (existing `place_meetups`); D11 owns official Events (existing `flash_events` and `flash_event_rsvps`, distinguish legacy kind). D18 `vibe_flash_events` remains distinct. D05 owns Places, D01 identity, D09 organizer/operator authority, D13 media, D21 safety, D14 messaging, D23 delivery. One PR per packet; no hosted changes until authorized. Do not turn deferred ticketing, billing, location gates, Circles or Karma into dependencies.

## A01: D10 existing Activity lifecycle and real Home experience
- [x] Source reconciliation: Home Activities empty constant; creation modal simulates write; D10 has real create/read/RSVP; R06 and R10 foundations already shipped.
- [ ] One D10 read projection with actual host/venue, category, schedule, capacity, attendee count, own membership, cancellation, optional media. Guest receives counts only; no invented empty IDs or defaults representing people. Compatible D18 projection.
- [ ] Canonical D05 location chooser/search; no GPS prerequisite, no arbitrary address or default city. Actual saved dates, use local display and UTC persistence.
- [ ] Complete create/modify/cancel, idempotent retry, auth/actor isolation, R06 expiry and capacity, update readback. Preserve legitimate leave, previous records; no direct writer bypass.
- [ ] Reuse R10 D13 intent for selected images. No URL/data URL fallback, no invented photo. Respect selected-photo failure. Gallery support must be real, not a decorative picker.
- [ ] Replace existing HomeActivitiesSection and CreateActivityModal fake behavior directly. Live vs Upcoming based on saved server times; genuine loading/error/empty; guest sign-in CTA, same ID from Place and Home. Join/Leave, save/unsave persistence, directions, organizer identity, edit/cancel controls.
- [ ] Existing Spot Meetups and Share/Explore discovery use same D10 records, not independent state. Preserve optional D18 spontaneous gathering as distinct functionality. No forced Circle link.
- [ ] Focused tests: genuine member host; another member joins, reloads, Place and Home agree; leave/capacity/race/expiry/cancel, no-photo/lost response/media, stranger and guest, account switch, bad venue/schedule. Actual isolated Chromium and both DB profiles; regression R06/R10. Draft -> explicit hosted release -> verify Vercel exact SHA.

## E01: D11 official Events
- [ ] Reuse existing legacy event/RSVP tables; hosted preflight 0 legacy records and 0 RSVPs. Add official lifecycle discriminant and required fields, not new engine. Preserve historic event meaning and old legitimate APIs; close unsafe old RSVP toggles.
- [ ] Server checks protected Pro eligibility and verified Business/venue operator via minimal D09 contract, never client tier flags. No self promotion or blanket paid entitlement. Regular user cannot publish official Event. Organizer publishes immediately, subsequent D21 moderation.
- [ ] Genuine event create/read/edit/cancel, named organizer, title/description/category, canonical venue, actual start/end, optional admission info/non-payment, capacity, valid state. No mandatory ticketing. R10 media lifecycle extends to actual flyer/gallery; no selected-file silent fallback.
- [ ] HomeEventsSection/CreateEventModal and details use D11 persisted state, Live/Upcoming, official event save, RSVP/cancel, real directions. Guest public summaries only. Event discovery entry in HomeFlashDiscoveryPanel goes to D11; D18 remains separate, no fake flash/reward or forced suggestion.
- [ ] One actor-bound idempotent RSVP writer with lock/time/capacity and block/moderated/cancel checks; own state/count readback; real organizer edit/cancel and authorization. Event without ticket valid.
- [ ] Explore/Share/Place integrations use same source identity and canonical coordinates when appropriate. D14 context-specific discussion (no DM bypass) and D23 genuine notifications/reminders with dedup; no dependency on future Circles. Scope Activity and Event communication to current owner contexts.
- [ ] Isolated tests: ordinary user barred; eligible organizers publish; guest discovers, attendee RSVP, reload/leave, owner edits/cancels, capacity/expiry/role revocation, exact media and real maps; preserve D10 and D18. CI, real browser, owner-approved migration and exact deployment. No Circles until these are functional.
