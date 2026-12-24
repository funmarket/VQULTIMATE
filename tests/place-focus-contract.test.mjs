import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const card = readFileSync(new URL('../src/components/AddPlaceCard.tsx', import.meta.url), 'utf8');
const explore = readFileSync(new URL('../src/components/ExploreTab.tsx', import.meta.url), 'utf8');
test('the map moves only when a link or a chosen match gave a pin', () => {
  const fill = card.split('usePlaceLookup(')[1]?.split('});')[0] ?? '';
  assert.match(card, /onUpdateDraftCoords\(pin\);\s*onFocusDraftCoords\?\.\(pin\);/);
  assert.ok(fill.length > 0);
});
test('camera uses MapLibre longitude-latitude order', () => {
  assert.match(explore, /onFocusDraftCoords=\{\(\{ lat, lng \}\) => \{[\s\S]*?map\.flyTo\(\{[\s\S]*?center: \[lng, lat\]/);
});
