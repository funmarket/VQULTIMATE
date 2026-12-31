import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';
register('./helpers/mock-loader.mjs', import.meta.url);
const dom = new JSDOM('', {url:'http://localhost/'});
Object.defineProperty(globalThis,'window',{configurable:true,value:dom.window});
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:dom.window.localStorage});
const {fetchNotifications,markNotificationRead}=await import('../src/domains/d23_notifications/api.ts');
const {mockState,resetMockState}=await import('./helpers/supabase-mock.mjs');
test.beforeEach(()=>{resetMockState();localStorage.clear()});
test('obsolete unscoped local notifications cannot enter the inbox',async()=>{
 localStorage.setItem('vq_notifications_local',JSON.stringify([{id:'private-A',title:'A private notice',message:'private',type:'system',read:false,created_at:'2026-01-01T00:00:00Z'}]));
 assert.deepEqual(await fetchNotifications(mockState.me),[]);
});
test('nonowned or missing notification cannot report successful read',async()=>{
 assert.equal(await markNotificationRead('missing',mockState.me),false);
});
