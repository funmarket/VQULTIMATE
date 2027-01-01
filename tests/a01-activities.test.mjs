import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {register} from 'node:module';
register('./helpers/mock-loader.mjs',import.meta.url);
const {HomeActivitiesSection}=await import('../src/components/HomeActivitiesSection.tsx');

const read = p => fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const row={id:'a-fixture',title:'City photography walk',category:'ART & CULTURE',description:'Meet at the real venue',place_id:'p-fixture',place_title:'Museum',place_name:'Museum',host_name:'Host',creator_handle:'@Host',creator_id:'usr_test',host_user_id:'usr_test',starts_at:'2020-01-01T00:00:00Z',expires_at:'2099-01-01T00:00:00Z',attendee_count:2,max_attendees:5,is_attending:false,lat:36.8,lng:10.18,attendee_ids:[],attendee_handles:[]};
test('Home shows saved activities, actual attendance and an active create action',()=>{
 const view=renderToStaticMarkup(React.createElement(HomeActivitiesSection,{user:null,feed:{status:'ready',data:[row]},onNavigateTab:()=>{},onToast:()=>{},onCreate:()=>{},onRsvp:()=>{}}));
 assert.match(view,/City photography walk/);
 assert.match(view.replace(/<!--.*?-->/g,''),/2\s*\/\s*5/);
 assert.match(view,/Join/);
 assert.doesNotMatch(view,/images\.unsplash\.com/);
});
test('Home creation is connected to D10 and never uses simulated publish success',()=>{
 const source=read('src/components/CreateActivityModal.tsx');
 assert.match(source,/createPlaceMeetup/);
 assert.doesNotMatch(source,/setTimeout\(r, 800\)|act-\$\{Date\.now\(\)\}|Sidi Bou Said|images\.unsplash\.com/);
 const home=read('src/components/HomeActivitiesSection.tsx');
 assert.doesNotMatch(home,/Creating activities is not available yet|useState<ActivityItem\[\]>\(\[\]\)/);
});

test('Activity feed differentiates unknown from genuinely empty and exposes real directions',()=>{
 const render=feed=>renderToStaticMarkup(React.createElement(HomeActivitiesSection,{user:null,feed,onCreate:()=>{},onRsvp:()=>{}}));
 assert.match(render({status:'unavailable',data:[]}),/Activities unavailable/);
 assert.doesNotMatch(render({status:'unavailable',data:[]}),/No live activities/);
 assert.match(render({status:'ready',data:[]}),/No live activities/);
 assert.match(render({status:'ready',data:[row]}),/google\.com\/maps\/dir/);
 assert.doesNotMatch(render({status:'ready',data:[{...row,lat:null,lng:null}]}),/google\.com\/maps\/dir/);
 assert.doesNotMatch(render({status:'ready',data:[{...row,cancelled_at:'2025-01-01'}]}),/City photography walk/);
});
