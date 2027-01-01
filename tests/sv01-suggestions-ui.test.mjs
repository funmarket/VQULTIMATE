import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
register('./helpers/mock-loader.mjs',import.meta.url);
const dom=new JSDOM('<!doctype html><body></body>',{url:'http://localhost/'});
Object.defineProperty(globalThis,'window',{configurable:true,value:dom.window});
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:dom.window.localStorage});
const {supabase,mockState,resetMockState,switchMockActor}=await import('./helpers/supabase-mock.mjs');
const {normalizeSuggestion,submitSuggestion,recoverSuggestion,acknowledgeSuggestion,fetchOwnSuggestions,fetchSuggestionReviewQueue,reviewSuggestion}=await import('../src/domains/d11_events/suggestions.ts');
const a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002';
const input={category:'event',title:'Local jazz night',details:'A genuine upcoming event for private review.'};
const originalRPC=supabase.rpc;
let rows,attempts,fail,lose,hideRead,refused;
test.beforeEach(()=>{
 resetMockState();mockState.me=a;localStorage.clear();
 rows=new Map();attempts=[];fail=false;lose=false;hideRead=false;refused=false;
 supabase.rpc=async(name,args)=>{
  if(!name.startsWith('sv01_'))return originalRPC(name,args);
  if(args.p_actor!==mockState.me)return {data:null,error:{message:'wrong actor'}};
  const key=args.p_actor+':'+args.p_intent;
  if(name==='sv01_get_own')return hideRead?{data:null,error:{message:'lost read'}}:{data:rows.get(key)||null,error:null};
  if(name==='sv01_submit'){
   attempts.push(args);
   if(refused)return {data:null,error:{message:'not permitted',code:'42501'}};
   if(fail)return {data:null,error:{message:'not saved'}};
   if(!rows.has(key))rows.set(key,{id:crypto.randomUUID(),intent_id:args.p_intent,category:args.p_category,title:args.p_title,details:args.p_details,status:'pending',created_at:'2027-01-01T12:00:00.000Z',reviewed_at:null});
   return lose?{data:null,error:{message:'lost ack'}}:{data:rows.get(key),error:null};
  }
  if(name==='sv01_list_own')return {data:[...rows.entries()].filter(([k])=>k.startsWith(args.p_actor+':')).map(([,r])=>r),error:null};
  if(name==='sv01_review_queue'){
   if(args.p_actor!==b)return {data:null,error:{message:'admin only'}};
   return {data:[...rows.values()].filter(r=>r.status==='pending'),error:null};
  }
  if(name==='sv01_review'){
   if(args.p_actor!==b)return {data:null,error:{message:'admin only'}};
   const row=[...rows.values()].find(r=>r.id===args.p_id);
   row.status=args.p_decision;row.reviewed_at='2027-01-02T12:00:00.000Z';return {data:row,error:null};
  }
  throw Error('unexpected rpc '+name);
 };
});
test.afterEach(()=>{supabase.rpc=originalRPC;});
test('validated private submission retries same actor intent and retains draft across reload until saved',async()=>{
 assert.throws(()=>normalizeSuggestion({...input,title:'  x '}));
 assert.equal(normalizeSuggestion({...input,title:'  Local jazz night  '}).title,input.title);
 fail=true;
 await assert.rejects(submitSuggestion('usr_'+a,a,input));
 assert.equal(attempts.length,1);
 const intent=attempts[0].p_intent;
 const recovered=await recoverSuggestion('usr_'+a,a);
 assert.equal(recovered.draft.intent,intent);
 assert.deepEqual(recovered.draft.input,input);
 await assert.rejects(submitSuggestion('usr_'+a,a,{...input,title:'Changed title'}));
 assert.equal(attempts.length,1);
 fail=false;lose=true;
 const receipt=await submitSuggestion('usr_'+a,a,input);
 assert.equal(receipt.status,'pending');assert.equal(receipt.intent_id,intent);assert.equal(rows.size,1);
 assert.equal(attempts[1].p_intent,intent);
 const after=await recoverSuggestion('usr_'+a,a);
 assert.equal(after.draft,null);assert.equal(after.receipt.id,receipt.id);
 assert.equal((await recoverSuggestion('usr_'+a,a)).receipt.id,receipt.id,'receipt remains recoverable before user acknowledgement');
 await acknowledgeSuggestion('usr_'+a,a,receipt);
 assert.equal((await recoverSuggestion('usr_'+a,a)).receipt,null);
});
test('explicit first-request refusal plus exact absence retires intent and allows editable retry',async()=>{
 refused=true;
 await assert.rejects(submitSuggestion('usr_'+a,a,input),/Suggestion was refused/);
 assert.equal(rows.size,0);assert.equal((await recoverSuggestion('usr_'+a,a)).draft,null);
 const old=attempts[0].p_intent;refused=false;
 const receipt=await submitSuggestion('usr_'+a,a,{...input,title:'Edited jazz night'});
 assert.notEqual(receipt.intent_id,old);assert.equal(receipt.title,'Edited jazz night');assert.equal(rows.size,1);
});
test('normal saved response remains recoverable through reload until explicit receipt acknowledgement',async()=>{
 const receipt=await submitSuggestion('usr_'+a,a,input);
 assert.equal(rows.size,1);assert.equal(attempts.length,1);
 const after=await recoverSuggestion('usr_'+a,a);
 assert.equal(after.receipt.id,receipt.id);assert.equal(after.draft,null);
 const replay=await submitSuggestion('usr_'+a,a,input);
 assert.equal(replay.id,receipt.id);assert.equal(attempts.length,1);
 switchMockActor(b);await assert.rejects(acknowledgeSuggestion('usr_'+a,a,receipt));
 switchMockActor(a);assert.equal((await recoverSuggestion('usr_'+a,a)).receipt.id,receipt.id);
 await acknowledgeSuggestion('usr_'+a,a,receipt);
 assert.deepEqual(await recoverSuggestion('usr_'+a,a),{draft:null,receipt:null});
 const second=await submitSuggestion('usr_'+a,a,{...input,title:'New jazz venue'});
 assert.notEqual(second.intent_id,receipt.intent_id);
 await acknowledgeSuggestion('usr_'+a,a,receipt);assert.equal((await recoverSuggestion('usr_'+a,a)).receipt.id,second.id,'stale acknowledgement cannot erase a newer draft');
});
test('lost write and read acknowledgements recover exact receipt on next open',async()=>{
 lose=true;hideRead=true;
 await assert.rejects(submitSuggestion('usr_'+a,a,input));
 assert.equal(rows.size,1);
 const unavailable=await recoverSuggestion('usr_'+a,a);
 assert.equal(unavailable.unavailable,true);assert.equal(unavailable.draft.intent,attempts[0].p_intent);
 hideRead=false;
 const recovered=await recoverSuggestion('usr_'+a,a);
 assert.equal(recovered.receipt.intent_id,attempts[0].p_intent);assert.equal(recovered.draft,null);assert.equal(attempts.length,1);
 assert.equal((await recoverSuggestion('usr_'+a,a)).receipt.id,recovered.receipt.id);
 await acknowledgeSuggestion('usr_'+a,a,recovered.receipt);
 assert.equal((await recoverSuggestion('usr_'+a,a)).receipt,null);
});
test('wrong account does not read its predecessor draft, and review returns only canonical decision',async()=>{
 fail=true;await assert.rejects(submitSuggestion('usr_'+a,a,input));switchMockActor(b);
 await assert.rejects(recoverSuggestion('usr_'+a,b));
 assert.equal((await recoverSuggestion('usr_'+b,b)).draft,null);assert.deepEqual(await fetchOwnSuggestions('usr_'+b,b),[]);
 switchMockActor(a);fail=false;
 const receipt=await submitSuggestion('usr_'+a,a,input);
 await assert.rejects(fetchSuggestionReviewQueue(a));
 switchMockActor(b);assert.equal((await fetchSuggestionReviewQueue(b))[0].id,receipt.id);
 const reviewed=await reviewSuggestion(b,receipt.id,'reviewed');assert.equal(reviewed.status,'reviewed');
 switchMockActor(a);assert.equal((await fetchOwnSuggestions('usr_'+a,a))[0].status,'reviewed');
});
test('confirmed account erasure clears only the captured actor draft; logout and deletion failure preserve it',async()=>{
 const {deleteMyAccount}=await import('../src/domains/d21_safety/api.ts');
 fail=true;await assert.rejects(submitSuggestion('usr_'+a,a,input));switchMockActor(b);
 await assert.rejects(submitSuggestion('usr_'+b,b,input));
 switchMockActor(a);
 const originalSession=supabase.auth.getSession,originalFunctions=supabase.functions;
 try{
  supabase.auth.getSession=async()=>({data:{session:{user:{id:mockState.me},access_token:'test-token-'+mockState.me}}});
  supabase.functions={invoke:async()=>({data:null,error:{context:{status:500}}})};
  assert.equal((await deleteMyAccount()).success,false);
  assert.ok(localStorage.getItem('vq:sv01:'+a));switchMockActor(null);
  assert.ok(localStorage.getItem('vq:sv01:'+a));
  switchMockActor(a);
  supabase.functions={invoke:async(name,options)=>{
   assert.equal(name,'delete-account');assert.equal(options.headers.Authorization,'Bearer test-token-'+a);
   switchMockActor(b);
   return {data:{deleted:true},error:null};
  }};
  assert.equal((await deleteMyAccount()).success,true);
  assert.equal(localStorage.getItem('vq:sv01:'+a),null);assert.ok(localStorage.getItem('vq:sv01:'+b));
 }finally{supabase.auth.getSession=originalSession;if(originalFunctions===undefined)delete supabase.functions;else supabase.functions=originalFunctions;}
});
test('both Home discovery branches expose Suggest and My suggestions, with real modal and bounded review queue',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const panel=read('src/components/HomeFlashDiscoveryPanel.tsx'),modal=read('src/components/SuggestVibeModal.tsx');
 assert.match(panel,/aria-label="Suggest a Vibe"/);assert.match(panel,/askForAccount\(\)/);
 assert.equal((panel.match(/\{suggestionModal\}/g)||[]).length,2);
 assert.equal((panel.match(/\{suggestionAction\}/g)||[]).length,2);
 assert.equal((panel.match(/\{historyAction\}/g)||[]).length,2);
 assert.match(modal,/submitSuggestion\(profileId,actor,input\)/);
 assert.match(modal,/Suggestion submitted/);assert.match(modal,/My suggestions/);
 assert.match(modal,/useDialogKeyboard\(close\)/);
 assert.match(modal,/acknowledgeSuggestion\(profileId,actor,receipt\)/);
 assert.match(read('src/components/admin/SuggestionReviewPanel.tsx'),/fetchSuggestionReviewQueue\(actor/);
 assert.match(read('src/components/AdminModal.tsx'),/<SuggestionReviewPanel \/>/);
});
