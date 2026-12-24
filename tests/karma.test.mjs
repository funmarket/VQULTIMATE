import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('Vibe Karma appears only with the feature on', () => {
  assert.match(source('src/lib/features.ts'), /VITE_FEATURE_KARMA === 'on'/);
  assert.match(source('src/components/PlaceDetailModal.tsx'), /KARMA && <PlaceKarma/);
  assert.match(source('src/components/PurseTab.tsx'), /KARMA && user && <KarmaScore/);
  assert.match(source('src/components/VibeValidateModal.tsx'), /KARMA && !!successResult\.karma && passOnAllowed\(\)/);
});
test('the app sends a place, an amount and a retry key, and never an identity or a share', () => {
  const karma = source('src/domains/d03_vibe_orbit/karma.ts');
  assert.match(karma, /rpc\('rpc_send_karma', \{ p_place_id: placeId, p_amount: amount, p_key: key \}\)/);
  assert.doesNotMatch(karma, /from\('|\.insert\(|\.update\(/);
});
test('passing it on can be switched off for good', () => {
  assert.match(source('src/components/karma/PassItOn.tsx'), /localStorage\.setItem\(SETTING, 'off'\)/);
});
