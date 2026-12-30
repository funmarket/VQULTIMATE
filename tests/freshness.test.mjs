import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { transformSync } = createRequire(import.meta.url)('esbuild');
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const code = transformSync(source('src/domains/d05_places/openingHours.ts'), { loader: 'ts', format: 'esm' }).code;
const { openStatus, statusNearby } = await import('data:text/javascript,' + encodeURIComponent(code));
// 2026-12-21 is a Monday.
const at = (day, hour, minute = 0) => new Date(2026, 11, 21 + day, hour, minute);

test('weekly hours, breaks and days off', () => {
  const hours = 'Mo-Fr 08:00-12:00,14:00-18:00; Sa 09:00-13:00; Su off';
  assert.deepEqual(openStatus(hours, at(0, 9)), { open: true, until: '12:00' });
  assert.deepEqual(openStatus(hours, at(0, 13)), { open: false });
  assert.deepEqual(openStatus(hours, at(5, 12, 59)), { open: true, until: '13:00' });
  assert.deepEqual(openStatus(hours, at(6, 10)), { open: false });
});
test('hours past midnight carry into the next day, also over the weekend', () => {
  assert.deepEqual(openStatus('Fr,Sa 18:00-02:00', at(5, 1)), { open: true, until: '02:00' });
  assert.deepEqual(openStatus('Su 20:00-03:00', at(7, 2)), { open: true, until: '03:00' });
  assert.deepEqual(openStatus('Fr,Sa 18:00-02:00', at(0, 1)), { open: false });
});
test('always open, and a later rule replacing an earlier one', () => {
  assert.deepEqual(openStatus('24/7', at(2, 4)), { open: true });
  assert.deepEqual(openStatus('10:00-20:00; We off', at(2, 11)), { open: false });
  assert.deepEqual(openStatus('10:00-20:00', at(3, 11)), { open: true, until: '20:00' });
});
test('anything not fully understood says nothing', () => {
  for (const hours of ['', null, 'by appointment', 'Mo-Fr 09:00+', 'sunrise-sunset', 'Mo-Fr 09:00-18:00; Jan off', 'Mo 9-18', 'Mo 09:00-31:00']) {
    assert.equal(openStatus(hours, at(0, 10)), null, String(hours));
  }
});
test('no status for a place too far away to share the viewer clock', () => {
  assert.equal(statusNearby({ opening_hours: '24/7', distance_meters: 500_000 }), null);
  assert.equal(statusNearby({ opening_hours: '24/7' }), null);
  assert.deepEqual(statusNearby({ opening_hours: '24/7', distance_meters: 20 }), { open: true });
});
test('the new database reads and writes happen only with the feature on', () => {
  assert.match(source('src/lib/features.ts'), /VITE_FEATURE_FRESHNESS === 'on'/);
  assert.match(source('src/domains/d05_places/api.ts'), /FRESHNESS && placeIds\.length > 0 \? await fetchConfirmedDates/);
  assert.match(source('src/components/placeDetail/InfoTab.tsx'), /FRESHNESS && <PlaceFreshness/);
  assert.match(source('src/components/AddPlaceCard.tsx'), /FRESHNESS && draft\.hours\.trim\(\)/);
});

test('ambiguous holiday and invalid midnight hours stay unknown', () => {
  assert.equal(openStatus('Mo-Fr 08:00-18:00; PH off', at(0, 9)), null);
  assert.equal(openStatus('Mo 24:15-02:00', at(0, 9)), null);
  assert.equal(openStatus(' ; ', at(0, 9)), null);
});

test('validation uses canonical proximity and refreshes freshness from the database', () => {
  assert.match(source('src/components/VibeValidateModal.tsx'), /MAX_PRESENCE_METERS/);
  assert.doesNotMatch(source('src/components/VibeValidateModal.tsx'), /Within 200m|isWithin200m/);
  assert.match(source('src/components/placeDetail/usePlaceDetail.ts'), /setFreshnessVersion\(version => version \+ 1\)/);
  assert.match(source('src/components/freshness/PlaceFreshness.tsx'), /\[place.id, refreshVersion\]/);
  assert.match(source('src/components/freshness/PlaceFreshness.tsx'), /freshness.changeReported/);
});
