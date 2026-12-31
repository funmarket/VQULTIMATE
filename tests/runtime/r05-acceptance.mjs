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
const password='R05-isolated-only-783!';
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
try {
 await eventually(async()=>!(await guest.from('profiles').select('id').limit(1)).error,'PostgREST ready');
 const A=await createActor('r05alice'),B=await createActor('r05bob'),C=await createActor('r05carl');
 sql("insert into public.profiles(id,handle,display_name) values('r05legacy','r05legacy','R05 Legacy Bob'); insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs) values ('"+B.id+"','r05legacy','r05legacy','test','[]')");
 await eventually(async()=>!(await A.c.rpc('rpc_matching_pair',{p_profile:A.profile,p_other:'r05legacy'})).error,'R05 RPC ready');
 browser=await chromium.launch({headless:true});
 async function open(actor){
   const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
   await context.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
   const page=await context.newPage();await page.goto(app);await signIn(page,actor);
   await page.getByRole('button',{name:'Vibe',exact:true}).click();
   await page.getByText('Active Crew & Guardians',{exact:false}).waitFor();
   return {context,page};
 }
 async function signIn(page,a){await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password)},{email:a.email,password});}
 async function profile(page,name){await page.getByRole('heading',{name,exact:true}).first().click();await page.getByRole('button',{name:'Close Profile Card'}).waitFor();}
 const one=await open(A),two=await open(B),p=one.page,q=two.page;
 await profile(p,'R05 Legacy Bob');
 // Commit then lose acknowledgement. The card must re-read the saved, directed request.
 await one.context.route('**/rest/v1/rpc/rpc_send_connection_pull',async route=>{
   const response=await route.fetch();assert.ok(response.ok());assert.equal((await response.json()).success,true);await route.abort('failed');
 },{times:1});
 await p.getByRole('button',{name:'PULL',exact:true}).click();
 await p.getByRole('button',{name:'PULLED',exact:true}).waitFor();
 const request=sql("select id from public.connection_pulls where sender_id='"+A.profile+"' and recipient_id='r05legacy' and status='pending'");
 assert.ok(request);
 await p.getByRole('button',{name:'Close Profile Card'}).click();
 // B is linked to the legacy profile, but sees the same pending request when using a different form.
 const reverse=ok(await B.c.rpc('rpc_send_connection_pull',{p_sender:B.profile,p_recipient:A.profile,p_reason:'reverse'}),'reciprocal request result');
 assert.equal(reverse.success,false);
 assert.equal(sql("select count(*) from public.connection_pulls where id='"+request+"' and status='pending'"),'1');
 await q.getByRole('button',{name:/^PULLS\b/}).click();
 await q.locator('h4').filter({hasText:/^r05alice$/}).waitFor();
 // A genuine fetch error stays distinct from an empty inbox.
 await two.context.route('**/rest/v1/rpc/rpc_matching_snapshot',route=>route.abort('failed'));
 await q.evaluate(()=>window.dispatchEvent(new Event('online')));
 await q.getByText('Pulls unavailable. Last saved view shown.',{exact:false}).waitFor();
 assert.equal(await q.getByRole('heading',{name:'No pending connection pulls'}).count(),0);
 await two.context.unroute('**/rest/v1/rpc/rpc_matching_snapshot');
 await q.getByRole('button',{name:'Retry',exact:true}).click();
 // A decision acknowledgement may also be lost after the atomic write.
 await two.context.route('**/rest/v1/rpc/rpc_respond_connection_pull',async route=>{
   const response=await route.fetch();assert.ok(response.ok());assert.equal((await response.json()).success,true);await route.abort('failed');
 },{times:1});
 await q.getByRole('button',{name:'ACCEPT',exact:true}).click();
 await q.getByText('Pull accepted. You now have a confirmed Vibe.',{exact:true}).waitFor();
 await q.getByRole('heading',{name:'No pending connection pulls'}).waitFor();
 assert.equal(sql("select status from public.connection_pulls where id='"+request+"'"),'accepted');
 assert.equal(sql("select count(*) from public.confirmed_vibes where origin_pull_id='"+request+"'"),'1');
 await q.getByRole('button',{name:/^VIBES\b/}).click();
 await q.locator('h4').filter({hasText:/^r05alice$/}).waitFor();
 await p.getByRole('button',{name:/^VIBES\b/}).click();
 await p.locator('h4').filter({hasText:/^R05 Legacy Bob$/}).waitFor();
 assert.equal(await p.getByText('95% Vibe',{exact:false}).count(),0);
 const saved=ok(await B.c.rpc('rpc_respond_connection_pull',{p_pull_id:request,p_accept:true,p_recipient:B.profile}),'accept replay');
 assert.equal(saved.vibeId,sql("select id from public.confirmed_vibes where origin_pull_id='"+request+"'"));
 assert.ok((await B.c.rpc('rpc_respond_connection_pull',{p_pull_id:request,p_accept:false})).error,'old client stale decision must be an error');
 assert.ok((await C.c.rpc('rpc_respond_connection_pull',{p_pull_id:request,p_accept:true})).error,'outsider refused');
 assert.equal(ok(await C.c.rpc('rpc_matching_snapshot',{p_profile:C.profile}),'outsider inbox').vibes.length,0);
 // Reload in the real app; the confirmed relationship is not a local flag.
 await p.reload();await p.getByRole('button',{name:'Vibe',exact:true}).click();await p.getByRole('button',{name:/^VIBES\b/}).click();
 await p.locator('h4').filter({hasText:/^R05 Legacy Bob$/}).waitFor();
 // D14 remains independently authoritative: accepted Vibe skips; no invented Echo.
 const message=await A.c.from('direct_messages').insert({id:'r05-runtime-dm',sender_id:A.profile,recipient_id:'r05legacy',content:'synthetic confirmed message'});
 assert.equal(message.error,null);
 assert.equal(ok(await A.c.rpc('rpc_dm_pair_state',{p_other:'r05legacy'}),'DM state').state,'open');
 assert.equal(sql("select count(*) from public.follows where follower_id='"+A.profile+"' and following_id='r05legacy'"),'0');
 console.log('R05 REAL BROWSER PASSED: actual Pull create, lost acknowledgement, reciprocal refusal, linked inbox, read failure, accepted Vibe readback, reload, legacy decision error, outsider refusal and D14');
} catch(error) {
 for(const context of browser?.contexts()??[])for(const page of context.pages())console.error('Isolated browser visible state',(await page.locator('body').innerText().catch(()=>'' )).slice(0,3500));
 throw error;
} finally {await browser?.close();}
