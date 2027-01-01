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
  const render=(count,type='city')=>renderToStaticMarkup(React.createElement(VibePulsesCarousel,{summary:{cities:[{id:'one',type,city:'Sfax',lat:34.7,lng:10.7,imageUrl:'',activePulses:count,metricLabel:'active pulses'}],totalCities:1,totalLiveVibes:count,source:type==='city'?'city_catalog':'real_places_catalog',status:'ready'},onViewMap:()=>{}}));
  assert.match(render(null),/Activity data unavailable/);
  assert.doesNotMatch(render(null),/0 total live vibes/);
  assert.match(render(0),/0 active pulses/);
  assert.match(render(0),/0 total live vibes/);
  assert.match(render(null,'place'),/Place recommendation/);
});
test('Home never schedules D11 stub reads or enables a dead submission', () => {
  const home=readFileSync(new URL('../src/components/HomeTab.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(home,/pollWhileVisible\(loadFlash|fetchActiveFlashEvent\(\)|fetchFlashEvents\(\)/);
  assert.doesNotMatch(home,/suggestionEnabled=\{true\}/);
});
