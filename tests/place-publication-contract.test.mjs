import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../src/components/AddPlaceCard.tsx', import.meta.url), 'utf8');
const command = readFileSync(new URL('../src/domains/d05_places/publish.ts', import.meta.url), 'utf8');
test('D05 publication sends public.places.name and database-generated UUID', () => {
  const payload = source.split('const placePayload = {')[1]?.split('};')[0] ?? '';
  assert.match(payload, /name:\s*draft\.name\.trim\(\)/);
  assert.doesNotMatch(payload, /\bid\s*:/);
  assert.doesNotMatch(payload, /\btitle\s*:/);
  assert.match(source, /await publishPlace\(placePayload\)/);
  assert.match(command, /places\.select\('id, name, created_by, lat, lng, image_url, opening_hours'\)/);
});
test('a new place never shows the sample rating and counts the table fills in', () => {
  assert.doesNotMatch(command, /select\('\*'\)/);
  assert.doesNotMatch(command.match(/const SHOWN = '([^']+)'/)[1], /rating|count|confidence|score|pulse/);
});
test('published database row is mapped to the VibePlace title interface', () => {
  assert.match(command, /return \{ \.\.\.data, title: data\.name/);
  assert.match(command, /if \(!data \|\| !data\.id \|\| data\.created_by !== place\.created_by\)/);
  assert.match(source, /onPlaceAdded\(published\)/);
});

test('opening hours are taken from saved row, never the submitted draft', () => {
  assert.match(command, /opening_hours: FRESHNESS && 'opening_hours' in saved \? saved\.opening_hours/);
  assert.doesNotMatch(command, /opening_hours: place\.opening_hours/);
});
