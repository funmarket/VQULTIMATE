import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';

const api=process.env.API_URL, anon=process.env.ANON_KEY, service=process.env.SERVICE_ROLE_KEY, db=process.env.DB_URL;
const app='http://127.0.0.1:3000';
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
assert.ok(anon && service);
const opts={auth:{persistSession:false,autoRefreshToken:false}};
const admin=createClient(api,service,opts), guest=createClient(api,anon,opts);
const password='R03-isolated-only-783!';
function ok(result,label){assert.equal(result.error,null,label+': '+(result.error?.message??''));return result.data}
function sql(query){return execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',query],{encoding:'utf8'}).trim()}
async function eventually(action,label,ms=20000){
  const end=Date.now()+ms;let last;
  while(Date.now()<end){try{if(await action())return}catch(e){last=e.message}await delay(250)}
  throw Error(label+' timed out'+(last?': '+last:''));
}
async function createActor(handle){
  const email=handle+'@example.test';
  const user=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{handle,display_name:handle}}),'create synthetic account').user;
  const c=createClient(api,anon,opts);
  ok(await c.auth.signInWithPassword({email,password}),'synthetic auth');
  await eventually(async()=>!(await c.rpc('rpc_confirm_adult',{p_birth_date:'1990-01-01'})).error,'adult fixture');
  return {id:user.id,profile:'usr_'+user.id,email,c};
}
let browser;
try{
 await eventually(async()=>!(await guest.from('profiles').select('id').limit(1)).error,'PostgREST ready');
 const A=await createActor('r03alice'),B=await createActor('r03bob'),C=await createActor('r03carl');
 sql("insert into public.profiles(id,handle,display_name) values('r03legacy','r03legacy','R03 Legacy Bob')");
 sql("insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs) values ('"+B.id+"','r03legacy','r03legacy','test','[]')");
 sql("insert into public.guardian_profiles(profile_id,guardian_type,city,bio,selfie_captured_at) values ('"+A.profile+"','local','Tunis','Synthetic A',now()),('r03legacy','local','Tunis','Synthetic B',now())");
 await eventually(async()=>!(await A.c.rpc('rpc_handshake_pair',{p_actor:A.id,p_profile:A.profile,p_other:'r03legacy'})).error,'R03 RPC ready');
 browser=await chromium.launch({headless:true});
 async function open(actor){
   const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
   await context.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
   const page=await context.newPage();await page.goto(app);await signIn(page,actor);
   return {context,page};
 }
 async function signIn(page,a){await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password)},{email:a.email,password});}
 async function guardian(page,name){await page.getByRole('heading',{name,exact:true}).first().click();await page.getByText('GUARDIAN PROFILE',{exact:true}).waitFor();}
 const one=await open(A),two=await open(B);const p=one.page,q=two.page;
 await p.evaluate(()=>localStorage.setItem('vq_handshakes_store',JSON.stringify([{id:'fake',user_id:'wrong',guardian_id:'r03legacy',status:'active'}])));
 // Hold the initial review list responses until after the real review write.
 let releaseLists,holdLists=true,heldReads=0;
 const listGate=new Promise(r=>releaseLists=r);
 await one.context.route('**/rest/v1/guardian_reviews?*',async route=>{
   if(route.request().method()!=='GET'||!holdLists)return route.continue();
   const response=await route.fetch();heldReads++;await listGate;await route.fulfill({response}).catch(()=>{});
 });
 await guardian(p,'R03 Legacy Bob');
 // Commit the request on the real server, then intentionally lose the acknowledgement.
 await one.context.route('**/rest/v1/rpc/rpc_handshake_request',async route=>{
   const response=await route.fetch();assert.ok(response.ok());await route.abort('failed');
 },{times:1});
 await p.getByRole('button',{name:'HANDSHAKE',exact:true}).click();
 await p.getByRole('button',{name:'PENDING',exact:true}).waitFor();
 assert.equal(sql("select count(*) from public.handshakes where user_id='"+A.profile+"' and guardian_id='r03legacy' and status='pending'"),'1');
 const request=sql("select id from public.handshakes where user_id='"+A.profile+"' and guardian_id='r03legacy' and status='pending'");
 await guardian(q,'r03alice');
 await q.getByRole('button',{name:'Accept',exact:true}).click();
 await q.getByRole('button',{name:'HANDSHAKEN',exact:true}).waitFor();
 assert.equal(sql("select status from public.handshakes where id='"+request+"'"),'active');
 await p.evaluate(()=>window.dispatchEvent(new Event('online')));
 await p.getByRole('button',{name:'HANDSHAKEN',exact:true}).waitFor();
 await p.getByPlaceholder('Share your verified encounter experience (max 111 chars)...').fill('R03 synthetic mutual review');
 await p.getByRole('button',{name:'Post Review',exact:true}).click();
 await eventually(()=>sql("select count(*) from public.guardian_reviews where handshake_id='"+request+"' and user_id='"+A.profile+"'")==='1','review persisted while list delayed');
 assert.ok(heldReads>0,'no old review response was captured');holdLists=false;releaseLists();
 await p.getByText('You already shared a review for this Guardian.',{exact:true}).waitFor({timeout:20000});
 await p.locator('p').filter({hasText:'R03 synthetic mutual review'}).waitFor({timeout:20000});
 assert.equal(sql("select count(*) from public.guardian_reviews where handshake_id='"+request+"' and user_id='"+A.profile+"'"),'1');
 let fail=true;
 await one.context.route('**/rest/v1/rpc/rpc_handshake_pair',r=>fail?r.abort('failed'):r.continue());
 await p.evaluate(()=>window.dispatchEvent(new Event('online')));
 await p.getByText('Handshake unavailable. Last confirmed status shown if available.').waitFor();
 assert.equal(await p.getByRole('button',{name:'HANDSHAKEN',exact:true}).count(),1);
 assert.equal(await p.getByRole('button',{name:'Post Review',exact:true}).count(),0);
 fail=false;await p.evaluate(()=>window.dispatchEvent(new Event('online')));
 await eventually(async()=>!(await p.getByText('Handshake unavailable. Last confirmed status shown if available.').count()),'reconnect refresh');
 let release,arrived;const held=new Promise(r=>release=r),captured=new Promise(r=>arrived=r);
 await one.context.route('**/rest/v1/rpc/rpc_handshake_pair',async route=>{
  const response=await route.fetch();
  const payload=route.request().postDataJSON();
  if(payload.p_actor===A.id){arrived();await held;}
  await route.fulfill({response}).catch(()=>{});
 });
 await p.evaluate(()=>window.dispatchEvent(new Event('online')));
 await Promise.race([captured,delay(20000).then(()=>{throw Error('old read did not arrive')})]);
 await p.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'});});
 await eventually(async()=>!(await p.getByRole('button',{name:'HANDSHAKEN',exact:true}).count()),'logout hides accepted snapshot');
 await signIn(p,C);release();
 if(!(await p.getByText('GUARDIAN PROFILE',{exact:true}).count()))await guardian(p,'R03 Legacy Bob');
 await p.getByRole('button',{name:'HANDSHAKE',exact:true}).waitFor();
 assert.equal(await p.getByRole('button',{name:'HANDSHAKEN',exact:true}).count(),0);
 assert.equal(await p.getByRole('button',{name:'Post Review',exact:true}).count(),0);
 // A committed C request whose response arrives after switching back to A must not change A's accepted state.
 let releaseWrite,writeArrived;const holdWrite=new Promise(r=>releaseWrite=r),written=new Promise(r=>writeArrived=r);
 await one.context.route('**/rest/v1/rpc/rpc_handshake_request',async route=>{
   const response=await route.fetch();assert.ok(response.ok());writeArrived();await holdWrite;await route.fulfill({response}).catch(()=>{});
 },{times:1});
 await p.getByRole('button',{name:'HANDSHAKE',exact:true}).click();
 await Promise.race([written,delay(20000).then(()=>{throw Error('C request did not commit')})]);
 assert.equal(sql("select count(*) from public.handshakes where user_id='"+C.profile+"' and guardian_id='r03legacy' and status='pending'"),'1');
 await p.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'});});
 await signIn(p,A);releaseWrite();
 if(!(await p.getByText('GUARDIAN PROFILE',{exact:true}).count()))await guardian(p,'R03 Legacy Bob');
 await p.getByRole('button',{name:'HANDSHAKEN',exact:true}).waitFor();
 assert.equal(await p.getByRole('button',{name:'PENDING',exact:true}).count(),0);
 console.log('R03 REAL BROWSER PASSED: immediate mutual acceptance, linked recipient, persisted review, lost request response, stale display, reconnect, logout/account switch with delayed read and write');
}catch(error){
 for(const context of browser?.contexts()??[])for(const page of context.pages())console.error('Isolated browser visible state',(await page.locator('body').innerText().catch(()=>'' )).slice(0,2400));
 throw error;
}finally{await browser?.close();}
