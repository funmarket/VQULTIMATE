import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {JSDOM} from 'jsdom';
register('./helpers/mock-loader.mjs',import.meta.url);
const dom=new JSDOM('<!doctype html><body></body>',{url:'http://localhost/'});
Object.defineProperty(globalThis,'window',{configurable:true,value:dom.window});
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:dom.window.localStorage});
for(const key of ['document','navigator','Element','HTMLElement','Node','Event','MutationObserver']) Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=await import('react');
const {act}=React;
const {createRoot}=await import('react-dom/client');
const {supabase,mockState,resetMockState,switchMockActor}=await import('./helpers/supabase-mock.mjs');
const {useGatheringReminder}=await import('../src/domains/d23_notifications/useGatheringReminder.ts');
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002';
const id='20000000-0000-4000-8000-000000000001';
const originalRPC=supabase.rpc;
let rows, calls, onRead, onWrite;
test.beforeEach(()=>{
 resetMockState();mockState.me=a;
 rows=new Map([[a,{enabled:false,eligible:true}],[b,{enabled:false,eligible:true}]]);
 calls=[];onRead=null;onWrite=null;
 supabase.rpc=async(name,args)=>{
  if(!name.startsWith('g02_'))return originalRPC(name,args);
  calls.push([name,args]);
  if(args.p_actor!==mockState.me)return {data:null,error:{message:'wrong actor'}};
  const row=rows.get(args.p_actor);
  if(name==='g02_get_reminder'){
   const snapshot={...row};
   if(onRead)await onRead(args);
   return {data:snapshot,error:null};
  }
  if(!args.p_enabled||row.eligible)row.enabled=args.p_enabled;
  const snapshot={...row};
  if(onWrite)await onWrite(args);
  return {data:snapshot,error:null};
 };
});
test.afterEach(()=>{supabase.rpc=originalRPC;});
function mount(){
 let current;
 const host=document.createElement('div');document.body.appendChild(host);
 const root=createRoot(host);
 function Harness({profile,revision='one'}){
  current=useGatheringReminder(profile,'activity',id,revision);
  return React.createElement('div',null,current.status+' '+String(current.value?.enabled));
 }
 return {render:(profile,revision)=>act(async()=>root.render(React.createElement(Harness,{profile,revision}))),state:()=>current,close:()=>{act(()=>root.unmount());host.remove();}};
}
test('no guest read, explicit desired state, withdrawal while ineligible, no implicit subscription',async()=>{
 const v=mount();
 try{
  mockState.me=null;await v.render(null);assert.equal(calls.length,0);
  await act(async()=>switchMockActor(a));await v.render('usr_'+a);
  assert.equal(v.state().status,'ready');assert.equal(v.state().value.enabled,false);
  assert.equal(calls.filter(([name])=>name==='g02_set_reminder').length,0);
  await act(async()=>v.state().toggle());assert.equal(v.state().value.enabled,true);
  rows.get(a).eligible=false;await v.render('usr_'+a,'left');
  assert.equal(v.state().value.eligible,false);assert.equal(v.state().value.enabled,true);
  await act(async()=>v.state().toggle());assert.equal(v.state().value.enabled,false);
  await act(async()=>v.state().toggle());assert.equal(calls.filter(([name])=>name==='g02_set_reminder').length,2);
  assert.deepEqual(calls.filter(([name])=>name==='g02_set_reminder').map(([,args])=>args.p_enabled),[true,false]);
 }finally{v.close();}
 assert.equal(mockState.authListeners.size,0);
});
test('committed reminder response lost, authoritative readback and no reversed retry',async()=>{
 const v=mount();
 try{
  await v.render('usr_'+a);
  onWrite=async()=>{throw Error('lost acknowledgement')};
  await act(async()=>v.state().toggle());assert.equal(v.state().status,'ready');assert.equal(v.state().value.enabled,true);
  assert.equal(calls.filter(([name])=>name==='g02_set_reminder').length,1);
  assert.equal(v.state().error,null);
  onRead=async()=>{throw Error('network unavailable')};
  await act(async()=>v.state().toggle());assert.equal(v.state().status,'unavailable');assert.equal(v.state().value,null);
  onRead=null;await act(async()=>v.state().refresh());assert.equal(v.state().value.enabled,false);
  assert.equal(calls.filter(([name])=>name==='g02_set_reminder').length,2);
 }finally{v.close();}
});
test('old actor write cannot reveal the old preference during account handoff',async()=>{
 const v=mount();let release;
 try{
  await v.render('usr_'+a);
  onWrite=()=>new Promise(r=>{release=r;});
  await act(async()=>{void v.state().toggle();});
  assert.ok(release);assert.equal(v.state().saving,true);
  await act(async()=>switchMockActor(b));assert.equal(v.state().value,null);
  await v.render('usr_'+b);
  assert.equal(v.state().value.enabled,false);
  await act(async()=>release());assert.equal(v.state().value.enabled,false);
  assert.equal(v.state().saving,false);
 }finally{v.close();}
});
test('profile temporarily unavailable with same actor retires obsolete read',async()=>{
 const v=mount();let release;
 try{
  onRead=()=>new Promise(r=>{release=r;});
  await v.render('usr_'+a);assert.equal(v.state().status,'loading');assert.ok(release);
  await v.render(null);assert.equal(v.state().value,null);
  rows.get(a).enabled=true;onRead=null;
  await v.render('usr_'+a);assert.equal(v.state().value.enabled,true);
  await act(async()=>release());assert.equal(v.state().value.enabled,true);
 }finally{v.close();}
});
