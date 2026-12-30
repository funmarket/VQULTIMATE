import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';

register('./helpers/mock-loader.mjs', import.meta.url);
const dom = new JSDOM('<!doctype html><html><body></body></html>', {url:'http://localhost/'});
for (const key of ['window','document','navigator','Element','HTMLElement','HTMLInputElement','SVGElement','Node','MutationObserver','getComputedStyle','localStorage','Event']) {
  Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:dom.window[key]});
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react');
const { createRoot } = await import('react-dom/client');
const { act } = React;
const { supabase } = await import('./helpers/supabase-mock.mjs');
const { useDriftAnnouncement } = await import('../src/components/drift/useDriftAnnouncement.ts');
const { useDriftModeration } = await import('../src/components/drift/useDriftModeration.ts');
const { DriftAdminPinModal } = await import('../src/components/drift/DriftAdminPinModal.tsx');

const original = { from:supabase.from, channel:supabase.channel, removeChannel:supabase.removeChannel, rpc:supabase.rpc };
const room = {id:'chill',name:'Chill Vibes',color:'teal',description:'test',pinned_announcement:'cached'};
let saved, failed, callbacks, deferRead;
function mockRoom() {
  saved='saved'; failed=false; callbacks=new Set(); deferRead=null;
  supabase.from=() => ({
    select(){return this},eq(){return this},
    maybeSingle: async () => {
      if(deferRead) return deferRead();
      return failed ? {data:null,error:{message:'offline'}} : {data:{pinned_announcement:saved},error:null};
    }
  });
  supabase.channel=()=>({
    on(_event,_options,cb){this.callback=cb;return this},
    subscribe(cb){callbacks.add(this.callback);cb('SUBSCRIBED');return this}
  });
  supabase.removeChannel=channel=>{callbacks.delete(channel.callback);return Promise.resolve()};
}
function Probe({id}) {
  const state=useDriftAnnouncement(room);
  return React.createElement('output',{'data-probe':id}, state.pinnedAnnouncement ?? '(none)');
}
async function mount(element) {
  const host=document.createElement('div');document.body.appendChild(host);
  const root=createRoot(host);
  await act(async()=>root.render(element));
  return {host,async unmount(){await act(async()=>root.unmount());host.remove()}};
}
const value = (id) => document.querySelector('[data-probe="'+id+'"]').textContent;
async function invalidate(text) {
  await act(async()=>{for(const cb of callbacks) cb({new:{pinned_announcement:text}})});
}
test.afterEach(()=>Object.assign(supabase,original));

test('two room views read saved text, retain it on failure, clear on saved null, and ignore stale responses',async()=>{
  mockRoom();
  const m=await mount(React.createElement(React.Fragment,null,React.createElement(Probe,{id:'one'}),React.createElement(Probe,{id:'two'})));
  try {
    assert.equal(value('one'),'saved');assert.equal(value('two'),'saved');
    saved='newly saved';await invalidate('not the saved text');
    assert.equal(value('one'),'newly saved');assert.equal(value('two'),'newly saved');
    failed=true;await invalidate(null);
    assert.equal(value('one'),'newly saved');assert.equal(value('two'),'newly saved');
    failed=false;
    const pending=[];deferRead=()=>new Promise(resolve=>pending.push(resolve));
    await invalidate('old');assert.equal(pending.length,2);
    deferRead=null;saved=null;await invalidate('forged');
    assert.equal(value('one'),'(none)');assert.equal(value('two'),'(none)');
    await act(async()=>{for(const resolve of pending)resolve({data:{pinned_announcement:'stale'},error:null})});
    assert.equal(value('one'),'(none)');assert.equal(value('two'),'(none)');
  } finally { await m.unmount(); }
  assert.equal(callbacks.size,0);
});

test('the real admin modal keeps the draft on refusal and closes only after server confirmation',async()=>{
  mockRoom();
  let closed=0;const toasts=[];const applied=[];
  supabase.rpc=async()=>({data:null,error:{message:'forbidden'}});
  function AdminProbe(){
    const mods=useDriftModeration(room.id,'usr_admin',room.name,m=>toasts.push(m),v=>applied.push(v));
    return React.createElement(DriftAdminPinModal,{room,initialMessageText:'my draft',isPlatformAdmin:true,onConfirmPin:mods.adminSetAnnouncement,onConfirmUnpin:mods.adminUnpinAnnouncement,onClose:()=>closed++});
  }
  const m=await mount(React.createElement(AdminProbe));
  try{
    const submit=m.host.querySelector('button[type="submit"]');assert.ok(submit);
    await act(async()=>submit.click());
    assert.equal(closed,0);assert.deepEqual(applied,[]);assert.equal(m.host.querySelector('textarea').value,'my draft');
    assert.match(m.host.textContent,/Announcement was not saved/);
    supabase.rpc=async()=>({data:{updated_count:1,announcement:'actual saved'},error:null});
    await act(async()=>submit.click());
    assert.equal(closed,1);assert.deepEqual(applied,['actual saved']);
    assert.equal(toasts.length,1);
  } finally {await m.unmount();}
});
