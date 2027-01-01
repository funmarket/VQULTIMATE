import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HomeActivitiesSection } from '../src/components/HomeActivitiesSection.tsx';

const read = p => fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const row={id:'a-fixture',title:'City photography walk',category:'ART & CULTURE',description:'Meet at the real venue',place_id:'p-fixture',place_title:'Museum',place_name:'Museum',host_name:'Host',creator_handle:'@Host',creator_id:'usr_test',host_user_id:'usr_test',starts_at:'2020-01-01T00:00:00Z',expires_at:'2099-01-01T00:00:00Z',attendee_count:2,max_attendees:5,is_attending:false,lat:36.8,lng:10.18,attendee_ids:[],attendee_handles:[]};
test('Home shows saved activities, actual attendance and an active create action',()=>{
 const view=renderToStaticMarkup(React.createElement(HomeActivitiesSection,{user:null,feed:{status:'ready',data:[row]},onNavigateTab:()=>{},onToast:()=>{},onCreate:()=>{},onRsvp:()=>{}}));
 assert.match(view,/City photography walk/);
 assert.match(view,/2\s*\/\s*5/);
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
