import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {HomeEventsSection} from '../src/components/HomeEventsSection.tsx';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const row={id:'official-fixture',title:'Independent music event',description:'Real event description',category:'MUSIC',venue:'Concert hall',host:'Verified organizer',location:'Real venue',timeStatus:'Live Now',isLive:true,image:'',starts_at:'2020-01-01T00:00:00Z',ends_at:'2099-01-01T00:00:00Z',place_id:'p-real',lat:36.8,lng:10.18,organizer_name:'Verified organizer',venue_name:'Concert hall',venue_address:'Real venue',admission_kind:'free',attendee_count:3,max_capacity:20,is_attending:false,is_saved:false,can_manage:false,can_edit:false,gallery_urls:[],featured_alert:false};
test('official Events renders actual attendance, admission and a functional RSVP',()=>{
 const html=renderToStaticMarkup(React.createElement(HomeEventsSection,{feed:{status:'ready',data:[row]},authority:{status:'ready',data:{pro:true,businesses:[]}},onCreate:()=>{},onRsvp:()=>{},onSave:()=>{},onToast:()=>{},onNavigateTab:()=>{}})).replace(/<!--.*?-->/g,'');
 assert.match(html,/Independent music event/);
 assert.match(html,/3\s*\/\s*20/);
 assert.match(html,/Free admission/i);
 assert.doesNotMatch(html,/RSVP unavailable/);
 assert.match(html,/google\.com\/maps\/dir/);
});
test('official publication is connected to D11, not an unavailable form',()=>{
 const src=read('src/components/CreateEventModal.tsx');
 assert.match(src,/publishOfficialEvent/);
 assert.doesNotMatch(src,/Publish Event \(unavailable\)|Event publishing is unavailable/);
 const home=read('src/components/HomeTab.tsx');
 assert.doesNotMatch(home,/feed=\{D11_UNAVAILABLE\}/);
});
