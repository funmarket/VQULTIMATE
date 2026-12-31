import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { JSDOM } from 'jsdom';
import { readTransferIntent, readExactTransferIntent, persistTransferIntent, acknowledgeTransferIntent } from '../src/domains/d20_vq_ledger/transferIntent.ts';

register('./helpers/vq-transfer-loader.mjs', import.meta.url);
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
const {PurseTab} = await import('../src/components/PurseTab.tsx');
const sender='b0230000-0000-4000-8000-000000000001';
const recipient='b0230000-0000-4000-8000-000000000002';
const other='b0230000-0000-4000-8000-000000000003';
const receiptId='b0230000-0000-4000-8000-000000000099';
const opaqueFor = id => id===recipient ? 'a'.repeat(64) : 'b'.repeat(64);
let actor, target, requests, loseResponse, callbacks, completed, lookups, receipts, debits, balance, retired, walletRead;
function setup() {
  localStorage.clear(); actor=sender; target=recipient; requests=[]; loseResponse=true; completed=[]; lookups=0;
  callbacks=new Set(); receipts=new Map(); debits=0; balance=50; retired=false; walletRead=null;
  supabase.auth.getUser=async()=>({data:{user:actor ? {id:actor} : null},error:null});
  supabase.auth.getSession=async()=>({data:{session:actor ? {user:{id:actor}} : null},error:null});
  supabase.auth.onAuthStateChange=cb=>{callbacks.add(cb);return {data:{subscription:{unsubscribe(){callbacks.delete(cb)}}}}};
  supabase.from=table=>{
    if(table==='profiles') return {select(){return this},or(){return this},limit:async()=>{lookups++;return {data:[{id:'usr_'+target,handle:'explorer'}],error:null}}};
    if(table==='vq_accounts') return {select(){return this},eq(){return this},maybeSingle:async()=>walletRead ? walletRead() : {data:{available_balance:actor===sender?balance:999,locked_balance:0},error:null}};
    if(table==='vq_transactions') return {select(){return this},or(){return this},order(){return this},limit:async()=>({data:actor===sender?[{id:'private-ledger',amount:11,to_user_id:sender,from_user_id:recipient,description:'Private A history',created_at:'2026-01-01T00:00:00Z',type:'transfer'}]:[],error:null})};
    throw new Error('unexpected table '+table);
  };
  supabase.rpc=async(name,args)=>{
    if(name==='rpc_vq_recipient')return {data:opaqueFor(args.p_profile_id.replace(/^usr_/,'')),error:null};
    assert.equal(name,'rpc_send_vq_intent');
    requests.push({...args});
    if(retired)return {data:{success:false,code:'retired_intent',error:'Already completed. No additional VQ was sent.'},error:null};
    let receipt=receipts.get(args.p_key);
    if(!receipt){
      debits++;balance-=args.p_amount;
      receipt={id:receiptId,recipient_ref:args.p_recipient_ref,amount:args.p_amount,type:args.p_type,description:args.p_note,created_at:'2026-01-01T00:00:00Z'};
      receipts.set(args.p_key,receipt);
    }
    // Simulate a committed command whose acknowledgement was lost, not just a generic error.
    if(loseResponse)return {data:null,error:{message:'connection lost'}};
    return {data:{success:true,receipt},error:null};
  };
}
async function emit(id) {
  await act(async()=>{actor=id;for(const cb of callbacks) cb(id?'SIGNED_IN':'SIGNED_OUT',id?{user:{id}}:null)});
}
async function mountPurse() {
  const host=document.createElement('div');document.body.appendChild(host);
  const root=createRoot(host);
  const user={id:'usr_'+actor,username:'sender',role:'member'};
  await act(async()=>root.render(React.createElement(PurseTab,{user})));
  return {host,async unmount(){await act(async()=>root.unmount());host.remove()}};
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
    assert.equal(debits,1);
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
    assert.equal(requests.length,1);assert.equal(requests[0].p_recipient_ref,opaqueFor(recipient));assert.equal(requests[0].p_profile_id,'usr_'+recipient);
    assert.equal(requests[0].p_type,'transfer');assert.equal(lookups,1);
    await emit(other);
    assert.doesNotMatch(m.host.textContent,/@explorer/);
    assert.equal(readTransferIntent(localStorage,other),null);
    assert.ok(readTransferIntent(localStorage,sender));
    assert.equal(requests.length,1);
  }finally{await m.unmount()}
});

test('storage rejects overwrites, preserves per-account intent, and acknowledges only the matching ID',()=>{
  setup();
  const intent={id:receiptId,actor:sender,recipientProfileId:'usr_'+recipient,recipientRef:opaqueFor(recipient),username:'original',amount:50,type:'tip',note:'x'};
  assert.deepEqual(persistTransferIntent(localStorage,intent),intent);
  assert.deepEqual(persistTransferIntent(localStorage,{...intent,id:other,recipientProfileId:'usr_'+other,recipientRef:opaqueFor(other)}),intent);
  acknowledgeTransferIntent(localStorage,{...intent,id:other});
  assert.deepEqual(readTransferIntent(localStorage,sender),intent);
  assert.equal(readTransferIntent(localStorage,other),null);
  acknowledgeTransferIntent(localStorage,intent);
  assert.equal(readTransferIntent(localStorage,sender),null);
});

test('Purse entry: lost committed response, actual remount, same receipt at zero balance, signout hides wallet',async()=>{
  setup();
  let m=await mountPurse();
  try {
    assert.match(m.host.textContent,/Private A history/);
    await click(m,'Send');
    const fields=m.host.querySelectorAll('input');
    await input(fields[0],'explorer');await input(fields[1],'50');
    await click(m,'Review transfer');await click(m,'Confirm and send VQ',true);
    assert.equal(balance,0);assert.equal(debits,1);
    assert.match(m.host.textContent,/Retry transfer/);
    await m.unmount();target=other;loseResponse=false;
    m=await mountPurse();
    assert.match(m.host.querySelector('h1').textContent,/0 VQ/);
    await click(m,'Send');
    assert.match(m.host.textContent,/@explorer/);
    await click(m,'Retry transfer');
    assert.deepEqual(requests[1],requests[0]);assert.equal(debits,1);
    await click(m,'Done');
    assert.equal(readTransferIntent(localStorage,sender),null);
    await emit(null);
    assert.doesNotMatch(m.host.textContent,/Private A history/);
    assert.match(m.host.querySelector('h1').textContent,/— VQ/);
    assert.doesNotMatch(m.host.textContent,/Successfully sent/);
  }finally{await m.unmount()}
});

test('Purse suppresses late account reads after account switch',async()=>{
  setup();
  let release;
  walletRead=()=>new Promise(resolve=>{release=resolve});
  const m=await mountPurse();
  try{
    assert.ok(release,'wallet read started');
    await emit(other);
    await act(async()=>release({data:{available_balance:123456,locked_balance:88},error:null}));
    assert.doesNotMatch(m.host.textContent,/123456|Private A history|Locked \(Staked/);
    assert.match(m.host.querySelector('h1').textContent,/— VQ/);
  }finally{await m.unmount()}
});

test('A session switch during initial actor resolution never exposes the stored intent',async()=>{
  setup();
  persistTransferIntent(localStorage,{id:receiptId,actor:sender,recipientProfileId:'usr_'+recipient,recipientRef:opaqueFor(recipient),username:'private-recipient',amount:50,type:'tip',note:'private note'});
  let release;
  supabase.auth.getSession=()=>new Promise(resolve=>{release=resolve});
  const m=await mount();
  try {
    assert.ok(release);
    await emit(other);
    await act(async()=>release({data:{session:{user:{id:sender}}},error:null}));
    assert.doesNotMatch(m.host.textContent,/private-recipient|private note|Retry transfer/);
    assert.ok(readTransferIntent(localStorage,sender));
  }finally{await m.unmount()}
});

test('two tabs observing an empty queue cannot overwrite each other: each exact intent survives',()=>{
  setup();
  const first={id:receiptId,actor:sender,recipientProfileId:'usr_'+recipient,recipientRef:opaqueFor(recipient),username:'original',amount:50,type:'tip',note:'x'};
  const second={...first,id:other,recipientProfileId:'usr_'+other,recipientRef:opaqueFor(other)};
  let interleaved=false;
  const tabA={
    getItem:key=>localStorage.getItem(key),setItem:(key,value)=>localStorage.setItem(key,value),removeItem:key=>localStorage.removeItem(key),
    key:i=>localStorage.key(i),get length(){if(!interleaved){interleaved=true;persistTransferIntent(localStorage,second);return 0;}return localStorage.length;}
  };
  assert.deepEqual(persistTransferIntent(tabA,first),first);
  assert.deepEqual(readExactTransferIntent(localStorage,sender,first.id),first);
  assert.deepEqual(readExactTransferIntent(localStorage,sender,second.id),second);
  acknowledgeTransferIntent(localStorage,first);
  assert.deepEqual(readTransferIntent(localStorage,sender),second);
});

test('retired intent is visibly terminal and can be acknowledged without another debit',async()=>{
  setup();
  let closed=0;
  const m=await mount({recipient:{id:'usr_'+recipient,username:'original'},onClose:()=>closed++});
  try {
    await click(m,'Review transfer');await click(m,'Confirm and send VQ');
    retired=true;await click(m,'Retry transfer');
    assert.match(m.host.textContent,/Already completed/);
    await click(m,'Acknowledge and close');
    assert.equal(readTransferIntent(localStorage,sender),null);assert.equal(debits,1);assert.equal(closed,1);
  }finally{await m.unmount()}
});
