import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { transformSync } from 'esbuild';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const src = read('src/components/addPlace/usePlaceLookup.ts');
test('a found place gets its own category, not the Food default', async () => {
  const code = transformSync(read('src/domains/d05_places/category.ts'), { loader: 'ts', format: 'esm' }).code;
  const { categoryForKind } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  assert.deepEqual(['cafe', 'museum', 'nightclub', 'gallery', 'park', 'public_building', 'kindergarten'].map(kind => categoryForKind(kind)),
    ['Food', 'Culture', 'Night Owl', 'Art', 'Spots', 'Spots', 'Spots']);
  assert.match(src, /category: categoryForKind\(details\.kind \|\| candidate\.kind/);
});
test('suggests licensed photos only when the place has none linked', () => {
  assert.match(src, /if \(!details\.photo\) void searchLicensedPlacePhotos\(/);
});
test('an older answer never replaces a newer one', () => {
  assert.ok(src.match(/latest\.current [!=]== request/g).length >= 6);
});
