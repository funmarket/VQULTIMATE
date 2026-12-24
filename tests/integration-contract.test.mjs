import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const root=new URL('../',import.meta.url);
const frontend=['usePlaceLookup.ts','PlaceLookup.tsx'].map(name=>readFileSync(new URL(`src/components/addPlace/${name}`,root),'utf8')).join('\n');
const client=readFileSync(new URL('src/domains/d05_places/resolver.ts',root),'utf8');
const backend=['shortLinks','search'].map(name=>readFileSync(new URL(`server/places/${name}.mjs`,root),'utf8')).join('\n');
const api=readFileSync(new URL('server/vercelPlaceApi.mjs',root),'utf8');
test('AddPlaceCard uses only the original resolver, never direct Nominatim single-result geocoding',()=>{
 assert.match(frontend,/resolvePlaceLink\(/);
 assert.doesNotMatch(frontend,/nominatim\.openstreetmap\.org/);
 assert.match(frontend,/candidates\.map/);
 assert.match(frontend,/lookup\.choose\(candidate\)/);
 assert.match(frontend,/matchWarning/);
 assert.match(frontend,/readOsmPlaceDetails/);
});
test('read-only API has all three prototype actions and keeps its link and search providers',()=>{
 assert.match(client,/\/api\/places\/\$\{action\}/);
 assert.match(client,/\x27resolve\x27\|\x27details\x27\|\x27photos\x27/);
 assert.match(api,/resolvePlaceInput/);assert.match(api,/getPlaceDetails/);assert.match(api,/searchCommonsImages/);
 assert.match(backend,/api\.allorigins\.win/);
 assert.match(backend,/api\.microlink\.io/);
 assert.match(backend,/photon\.komoot\.io/);
});
test('photo remains optional; Commons options require user selection',()=>{
 assert.match(frontend,/searchLicensedPlacePhotos/);
 assert.match(frontend,/onClick=\{\(\) => lookup\.setPhoto\(item\)\}/);
 assert.doesNotMatch(frontend,/imageUrl/,'a suggested photo is only previewed');
});
test('Add a Place keeps every option it had',()=>{
 const all=['PlaceLookup','PlaceForm','PlacePhotoField'].map(name=>readFileSync(new URL(`src/components/addPlace/${name}.tsx`,root),'utf8')).join('\n')+readFileSync(new URL('src/components/AddPlaceCard.tsx',root),'utf8');
 for(const key of ['linkLabel','nameHint','city','osmRecord','otherKindConfirm','photoFind','photoShow','photoAdd','photoRemove','photoLink','name','category','here','coordinates','address','phone','note','publish'])
  assert.match(all,new RegExp(`addPlace\\.${key}'`),key);
});
