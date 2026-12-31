import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';
register('./helpers/mock-loader.mjs', import.meta.url);
const dom = new JSDOM('<!doctype html><body></body>', {url:'http://localhost/'});
Object.defineProperty(globalThis,'window',{configurable:true,value:dom.window});
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:dom.window.localStorage});
for(const k of ['document','navigator','Element','HTMLElement','Node','Event','MutationObserver']) Object.defineProperty(globalThis,k,{configurable:true,value:dom.window[k]});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {fetchNotifications,markNotificationRead}=await import('../src/domains/d23_notifications/api.ts');
const {mockState,resetMockState,switchMockActor}=await import('./helpers/supabase-mock.mjs');
const React=await import('react');
const {createRoot}=await import('react-dom/client');
const {act}=React;
const {useNotificationInbox}=await import('../src/domains/d23_notifications/useNotificationInbox.ts');
test.beforeEach(()=>{resetMockState();localStorage.clear()});
test('obsolete unscoped local notifications cannot enter the inbox',async()=>{
 localStorage.setItem('vq_notifications_local',JSON.stringify([{id:'private-A',title:'A private notice',message:'private',type:'system',read:false,created_at:'2026-01-01T00:00:00Z'}]));
 assert.deepEqual(await fetchNotifications(mockState.me),[]);
});
test('nonowned or missing notification cannot report successful read',async()=>{
 assert.equal(await markNotificationRead('missing',mockState.me),false);
});

const row=(id,user_id)=>({id,user_id,title:id,message:id,type:'system',read:false,created_at:'2026-01-01T00:00:00Z'});
function mount(profile){
 let current;const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 function Harness({profile}){current=useNotificationInbox(profile,true);return React.createElement('div',null,current.status+' '+current.count+' '+current.items.map(x=>x.title).join(','))}
 const render=async profile=>{await act(async()=>root.render(React.createElement(Harness,{profile})))};
 return {render,current:()=>current,close:()=>{act(()=>root.unmount());host.remove()},host};
}
test('latest 50 and exact unread count, failure and recovery',async()=>{
 mockState.notifications=Array.from({length:55},(_,i)=>row('A'+i,'usr_me'));
 const view=mount();await view.render('usr_me');
 assert.equal(view.current().items.length,50);assert.equal(view.current().count,55);
 mockState.notificationError=true;await act(async()=>view.current().refresh(true));
 assert.equal(view.current().status,'unavailable');assert.equal(view.current().count,null);assert.equal(view.current().items.length,50);
 mockState.notificationError=false;mockState.notifications=[];await act(async()=>view.current().refresh(true));
 assert.equal(view.current().status,'ready');assert.equal(view.current().count,0);assert.deepEqual(view.current().items,[]);
 view.close();
});
test('auth change hides an open inbox before profile reload and ignores stale read/write responses',async()=>{
 mockState.notifications=[row('private-A','usr_me'),row('private-B','usr_other')];
 const view=mount();await view.render('usr_me');assert.match(view.host.textContent,/private-A/);
 let releaseRead,releaseWrite;
 mockState.notificationDelay=new Promise(r=>releaseRead=r);
 mockState.notificationWriteDelay=new Promise(r=>releaseWrite=r);
 await act(async()=>{void view.current().refresh(true)});
 await act(async()=>{void view.current().markRead('private-A')});
 mockState.notificationDelay=null;
 await act(async()=>switchMockActor(null));assert.doesNotMatch(view.host.textContent,/private-A/);
 await act(async()=>switchMockActor('usr_other'));assert.doesNotMatch(view.host.textContent,/private-A|private-B/);
 await view.render('usr_other');assert.match(view.host.textContent,/private-B/);
 await act(async()=>{releaseRead();releaseWrite()});
 assert.doesNotMatch(view.host.textContent,/private-A/);assert.equal(view.current().count,1);
 view.close();assert.equal(mockState.authListeners.size,0);
});
test('authoritative mark read, replay, nonowner and unknown refusal',async()=>{
 mockState.notifications=[row('A','usr_me'),row('B','usr_other')];
 assert.equal(await markNotificationRead('B','usr_me'),false);
 assert.equal(await markNotificationRead('A','usr_me'),true);
 assert.equal(await markNotificationRead('A','usr_me'),true);
 assert.equal(mockState.notifications[1].read,false);
});

test('pending Handshake and DM requests count once; guest performs no inbox read',async()=>{
 mockState.notifications=[row('ordinary','usr_me'),{...row('duplicate','usr_me'),type:'dm_request'}];
 mockState.handshakes=[{id:'hs',guardian_id:'usr_me',user_id:'usr_other',status:'pending'}];
 mockState.requests=[{id:'dm',recipient_id:'usr_me',requester_id:'usr_other',status:'pending'}];
 const view=mount();await view.render('usr_me');assert.equal(view.current().count,3);
 await act(async()=>switchMockActor(null));await view.render(undefined);assert.equal(view.current().status,'guest');
 const before=mockState.notificationReads;await act(async()=>view.current().refresh(true));assert.equal(mockState.notificationReads,before);
 view.close();
});
