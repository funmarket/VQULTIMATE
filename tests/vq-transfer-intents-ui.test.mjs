import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';
import { readTransferIntent, persistTransferIntent, acknowledgeTransferIntent } from '../src/domains/d20_vq_ledger/transferIntent.ts';

register('./helpers/mock-loader.mjs', import.meta.url);
const dom = new JSDOM('<!doctype html><html><body></body></html>', {url:'http://localhost/'});
for (const key of ['window','document','navigator','Element','HTMLElement','HTMLInputElement','SVGElement','Node','MutationObserver','getComputedStyle','localStorage','Event']) {
  Object.defineProperty(globalThis,key,{configurable:true,writable:true,value:dom.window[key]});
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = await import('react');
const {createRoot} = await import('react-dom/client');
const {act} = React;
const {supabase} = await import('./helpers/supabase-mock.mjs');
const {VqTransferForm} = await import('../src/domains/d20_vq_ledger/VqTransferForm.tsx');
const sender='b0230000-0000-4000-8000-000000000001';
const recipient='b0230000-0000-4000-8000-000000000002';
const other='b0230000-0000-4000-8000-000000000003';
const receiptId='b0230000-0000-4000-8000-000000000099';
let actor, target, requests, loseResponse, callback, completed, lookups;
function setup() {
  localStorage.clear(); actor=sender; target=recipient; requests=[]; loseResponse=true; completed=[]; lookups=0;
  supabase.auth.getUser=async()=>({data:{user:{id:actor}},error:null});
  supabase.auth.getSession=async()=>({data:{session:{user:{id:actor}}},error:null});
  supabase.auth.onAuthStateChange=cb=>{callback=cb;return {data:{subscription:{unsubscribe(){callback=null}}}}};
  supabase.from=()=>({select(){return this},or(){return this},limit:async()=>{lookups++;return {data:[{id:'usr_'+target,handle:'explorer'}],error:null}}});
  supabase.rpc=async(name,args)=>{
    if(name==='rpc_vq_recipient')return {data:args.p_profile_id.replace(/^usr_/,''),error:null};
    assert.equal(name,'rpc_send_vq_intent');
    requests.push({...args});
    if(loseResponse)return {data:null,error:{message:'connection lost'}};
    return {data:{success:true,receipt:{id:receiptId,recipient_id:args.p_recipient,amount:args.p_amount,type:args.p_type,description:args.p_note,created_at:'2026-01-01T00:00:00Z'}},error:null};
  };
}
async function mount(props={}) {
  const host=document.createElement('div');document.body.appendChild(host);
  const root=createRoot(host);
  await act(async()=>root.render(React.createElement(VqTransferForm,{
    senderProfileId:'usr_'+actor,onClose(){},onComplete:(receipt,intent)=>completed.push({receipt,intent}),...props
  })));
  return {host,async unmount(){await act(async()=>root.unmount());host.remove()}};
}
async function click(m,label,double=false) {
  const button=[...m.host.querySelectorAll('button')].find(b=>b.textContent===label);
  assert.ok(button,label);assert.equal(button.disabled,false,label+' disabled');
  await act(async()=>{button.click();if(double)button.click()});
}
async function input(element,value) {
  await act(async()=>{
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(element,value);
    element.dispatchEvent(new window.Event('input',{bubbles:true}));
  });
}

test('profile tip: lost acknowledgement and remount retry reuse one confirmed payload', async()=>{
  setup();
  let m=await mount({recipient:{id:'usr_'+recipient,username:'original'}});
  try {
    await click(m,'Review transfer');
    assert.equal(requests.length,0);
    await click(m,'Confirm and send VQ',true);
    assert.equal(requests.length,1);
    assert.equal(requests[0].p_type,'tip');
    assert.equal(requests[0].p_amount,50);
    const saved=readTransferIntent(localStorage,sender);
    assert.equal(saved.id,requests[0].p_key);
    assert.match(m.host.textContent,/Retry transfer/);
    await m.unmount();
    target=other;loseResponse=false;
    m=await mount({recipient:{id:'usr_'+other,username:'changed'}});
    assert.match(m.host.textContent,/@original/);
    await click(m,'Retry transfer');
    assert.deepEqual(requests[1],requests[0]);
    assert.match(m.host.textContent,new RegExp(receiptId));
    await click(m,'Done');
    assert.equal(completed[0].receipt.id,receiptId);
    assert.equal(readTransferIntent(localStorage,sender),null);
  }finally{await m.unmount()}
});

test('Purse: resolve handle before confirmation, freeze its destination, isolate signed-out account',async()=>{
  setup();
  const m=await mount();
  try {
    const fields=m.host.querySelectorAll('input');
    await input(fields[0],'explorer');await input(fields[1],'50');
    await click(m,'Review transfer');
    assert.equal(lookups,1);
    target=other;
    await click(m,'Confirm and send VQ',true);
    assert.equal(requests.length,1);assert.equal(requests[0].p_recipient,recipient);
    assert.equal(requests[0].p_type,'transfer');assert.equal(lookups,1);
    await act(async()=>{actor=other;callback('SIGNED_IN',{user:{id:other}})});
    assert.doesNotMatch(m.host.textContent,/@explorer/);
    assert.equal(readTransferIntent(localStorage,other),null);
    assert.ok(readTransferIntent(localStorage,sender));
    assert.equal(requests.length,1);
  }finally{await m.unmount()}
});

test('storage rejects overwrites, preserves per-account intent, and acknowledges only the matching ID',()=>{
  setup();
  const intent={id:receiptId,actor:sender,recipient,username:'original',amount:50,type:'tip',note:'x'};
  assert.deepEqual(persistTransferIntent(localStorage,intent),intent);
  assert.deepEqual(persistTransferIntent(localStorage,{...intent,id:other,recipient:other}),intent);
  acknowledgeTransferIntent(localStorage,{...intent,id:other});
  assert.deepEqual(readTransferIntent(localStorage,sender),intent);
  assert.equal(readTransferIntent(localStorage,other),null);
  acknowledgeTransferIntent(localStorage,intent);
  assert.equal(readTransferIntent(localStorage,sender),null);
});
