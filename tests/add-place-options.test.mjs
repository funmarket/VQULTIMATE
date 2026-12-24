import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Options the old Add a Place form had. A rebuild must not drop them again.
const read = name => readFileSync(new URL(`../src/components/addPlace/${name}.tsx`, import.meta.url), 'utf8');

test('Add a Place keeps the pasted photo link, the record link, the photo source and the second tap', () => {
  assert.match(read('PlacePhotoField'), /type="url"/);
  assert.match(read('PlaceLookup'), /href=\{candidate\.osmUrl\}/);
  assert.match(read('PlaceLookup'), /href=\{item\.pageUrl\}/);
  assert.match(read('PlaceLookup'), /candidate\.matchWarning && confirm !== key/);
});
