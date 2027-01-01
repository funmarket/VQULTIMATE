import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cityMapFocus, initialOrbitView } from '../src/domains/d04_geo_presence/mapFocus.ts';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('city navigation passes canonical coordinates and never marks them as a device position',()=>{
  const focus=cityMapFocus({id:'sfax',type:'city',city:'Sfax',country:'Tunisia',lat:34.74,lng:10.76});
  assert.deepEqual(focus,{id:'sfax',label:'Sfax, Tunisia',lat:34.74,lng:10.76});
  assert.deepEqual(initialOrbitView(focus,{lat:36.8,lng:10.18}),{center:[10.76,34.74],zoom:11.5});
  assert.deepEqual(initialOrbitView(focus,null),{center:[10.76,34.74],zoom:11.5});
  assert.equal(cityMapFocus({id:'bad',city:'Bad',type:'city',lat:120,lng:0}),null);
  assert.equal(cityMapFocus({id:'place',city:'Not a city',type:'place',lat:0,lng:0}),null);
  assert.equal(initialOrbitView(null,null),null);
  assert.deepEqual(initialOrbitView(null,{lat:36.8,lng:10.18}),{center:[10.18,36.8],zoom:13.5});
  assert.match(read('src/components/HomeTab.tsx'),/onNavigateTab\('explore', cityMapFocus\(city\)\)/);
  assert.match(read('src/components/ExploreTab.tsx'),/!cityFocus\s*&&\s*!hasInitiallyCenteredRef.current/);
  assert.match(read('src/components/explore/OrbitMap.tsx'),/initialOrbitView\(latest.current.initialCityFocus, start\)/);
  assert.match(read('src/components/explore/ExploreMapPanel.tsx'),/userCoords=\{locationState.coords\}[\s\S]*initialCityFocus=\{cityFocus\}/);
});
test('Pulse only renews explicit consent from authenticated real foreground interactions',()=>{
  const source=read('src/domains/d04_geo_presence/pulseParticipation.ts');
  assert.match(source,/own.status!=='ready'.*own.cityId/);
  assert.match(source,/!event.isTrusted/);
  assert.match(source,/document.visibilityState !== 'visible'/);
  assert.match(source,/currentScope.current!==scope/);
  assert.match(source,/beginProfileSession\(actor\)/);
  assert.doesNotMatch(source,/setInterval|navigator.geolocation/);
  const api=read('src/domains/d04_geo_presence/api.ts');
  assert.match(api,/rpc\('d04_pulse_summary'/);
  assert.doesNotMatch(api,/active_pulses|checkins_count|CANONICAL_CITY_BASELINES/);
});

test('account-scoped Home siblings have distinct keys across login, update and logout',()=>{
 const home=read('src/components/HomeTab.tsx');
 assert.match(home,/<PulseParticipationControl key=\{'pulse-participation-'\+\(user\?\.id\s*\|\|\s*'guest'\)\}/);
 assert.match(home,/<HomeActivitiesPanel key=\{'home-activities-'\+\(user\?\.id\s*\|\|\s*'guest'\)\}/);
});
