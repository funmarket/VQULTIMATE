import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { HomeEventsSection } from '../src/components/HomeEventsSection.tsx';
import { VibePulsesCarousel } from '../src/components/VibePulsesCarousel.tsx';

test('D11 reads call the real authorized projection and report failure as unavailable',()=>{
 const source=readFileSync(new URL('../src/domains/d11_events/api.ts',import.meta.url),'utf8');
 assert.match(source,/rpc\('e01_list_events'/);
 assert.match(source,/status:'unavailable'/);
 assert.match(source,/e01_publish_event/);
});
test('Home Events distinguishes unavailable, loading and genuinely empty results', () => {
  const render = feed => renderToStaticMarkup(React.createElement(HomeEventsSection,{feed,user:{id:'fixture'},authority:{status:'unavailable',data:null},onCreate:()=>{},onRsvp:()=>{},onSave:()=>{}}));
  const unavailable=render({status:'unavailable',reason:'Events unavailable'});
  assert.match(unavailable,/Events unavailable/);
  assert.match(unavailable,/<button[^>]*disabled=""[^>]*>\s*\+ Create Event/);
  assert.doesNotMatch(unavailable,/Nothing is planned yet/);
  assert.match(render({status:'loading'}),/Loading events/);
  assert.match(render({status:'ready',data:[]}),/No live events right now/);
});
test('Pulse preserves measured zero and does not label unknown as live user activity', () => {
  const render=(count,type='city',measured=false)=>renderToStaticMarkup(React.createElement(VibePulsesCarousel,{summary:{cities:[{id:'one',type,city:'Sfax',country:'Tunisia',lat:34.7,lng:10.7,imageUrl:'',activePulses:count}],totalCities:1,totalLiveVibes:count,source:type==='city'?'city_catalog':'real_places_catalog',status:'ready',activity:measured?{asOf:'2027-01-01T10:00:00Z',windowMinutes:30,privacyBucket:5,catalogSize:1,countries:[{country:'Tunisia',activeMembers:count}]}:undefined},onViewMap:()=>{}}));
  assert.match(render(null),/Activity data unavailable/);
  assert.doesNotMatch(render(null),/0 active users/);
  assert.doesNotMatch(render(474),/474/,'catalog-only count cannot become live activity');
  assert.match(render(0,'city',true),/0 active users/);
  assert.match(render(null,'city',true),/Small group/);
  assert.match(render(5,'city',true),/5\+ active users/);
  assert.match(render(5,'city',true),/Countries by active users/);
  assert.match(render(null,'place'),/Place recommendation/);
});
test('Home never schedules D11 stub reads or enables a dead submission', () => {
  const home=readFileSync(new URL('../src/components/HomeTab.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(home,/pollWhileVisible\(loadFlash|fetchActiveFlashEvent\(\)|fetchFlashEvents\(\)/);
  assert.doesNotMatch(home,/suggestionEnabled=\{true\}/);
});
