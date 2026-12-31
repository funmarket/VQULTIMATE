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
const password='R07-isolated-only-783!';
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
 const A=await createActor('r07alice'), B=await createActor('r07bob');
 sql("insert into public.profiles(id,handle,display_name) values('r07legacy','r07legacy','Legacy explorer')");
 sql("insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs) values ('"+A.id+"','r07legacy','r07legacy','test','[]')");
 sql("insert into public.notifications(id,title,message,type,user_id,read,created_at) select 'r07-a-'||i,'A private notice '||i,'A private body','system','r07legacy',false,'2026-01-01'::timestamptz from generate_series(1,55)i");
 sql("insert into public.notifications(id,title,message,type,user_id,read) values('r07-b','B private notice','B private body','system','"+B.profile+"',false),('r07-dm','Message request','Someone sent you a message request.','dm_request','"+A.profile+"',false),('r07-ownerless','Ownerless secret','x','system',null,false)");
 sql("insert into public.dm_requests(id,requester_id,recipient_id,pair_lo,pair_hi,status) values ('r07-request','"+B.profile+"','"+A.profile+"',least('"+A.id+"','"+B.id+"'),greatest('"+A.id+"','"+B.id+"'),'pending')");
 sql("insert into public.handshakes(id,user_id,guardian_id,action_type,status) values('r07-hs','"+B.profile+"','r07legacy','handshake','pending')");
 sql("update public.notifications set action_label='View request',action_url='requests' where id='r07-dm'");
 await eventually(async()=>!(await A.c.rpc('rpc_notification_inbox',{p_actor:A.id})).error,'R07 RPC ready');
 const initial=ok(await A.c.rpc('rpc_notification_inbox',{p_actor:A.id}),'actor A inbox');
 assert.equal(initial.items.length,50);assert.equal(initial.unread_count,55);
 assert.ok(initial.owner_ids.includes('r07legacy'));
 assert.equal(ok(await B.c.rpc('rpc_notification_mark_read',{p_actor:B.id,p_id:'r07-a-1'}),'nonowner refusal'),null);
 assert.ok((await B.c.rpc('rpc_notification_inbox',{p_actor:A.id})).error);
 assert.ok((await guest.rpc('rpc_notification_inbox',{p_actor:A.id})).error);
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await context.route('**/*',route=>{const u=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(u.hostname)?route.continue():route.abort()});
 const page=await context.newPage();
 await page.goto(app);
 await page.evaluate(()=>localStorage.setItem('vq_notifications_local',JSON.stringify([{id:'old',title:'Legacy private cache',message:'not this account',type:'system',read:false,created_at:'2026-01-01'}])));
 async function signIn(a){
  await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password)},{email:a.email,password});
 }
 await signIn(A);
 await page.getByRole('button',{name:'Notifications (57)',exact:true}).waitFor({timeout:20000});
 await page.getByRole('button',{name:'Notifications (57)',exact:true}).click();
 await page.getByRole('button',{name:'Accept',exact:true}).waitFor({timeout:20000});
 await page.getByRole('button',{name:'Accept',exact:true}).click();
 await page.getByRole('button',{name:'Notifications (56)',exact:true}).waitFor({timeout:20000});
 assert.equal(sql("select status from public.handshakes where id='r07-hs'"),'active');
 await page.getByText('A private notice 9',{exact:true}).waitFor({timeout:20000});
 assert.equal(await page.getByText('Legacy private cache',{exact:true}).count(),0);
 assert.equal(await page.getByText('B private notice',{exact:true}).count(),0);
 // The existing DM filter must include request notices and preserve navigation.
 await page.getByRole('button',{name:/^DMs/}).click();
 await page.getByRole('button',{name:/View request/}).click();
 await page.getByRole('button',{name:'Requests',exact:true}).waitFor({timeout:20000});
 await page.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('button',{name:'Notifications (56)',exact:true}).click();
 // Failure of a request count does not erase the saved inbox or fabricate a badge.
 let countFail=true;
 await context.route('**/rest/v1/rpc/rpc_count_incoming_dm_requests',route=>countFail?route.abort('failed'):route.continue());
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.getByText('Request count unavailable.',{exact:false}).waitFor({timeout:20000});
 assert.equal(await page.getByRole('button',{name:'Notifications (count unavailable)',exact:true}).count(),1);
 await page.getByText('A private notice 9',{exact:true}).waitFor({timeout:20000});
 countFail=false;
 await page.getByRole('button',{name:'Retry count',exact:true}).click();
 await page.getByRole('button',{name:'Notifications (56)',exact:true}).waitFor({timeout:20000});
 // Error versus empty, keeping only the same account's loaded list.
 let fail=true;
 await context.route('**/rest/v1/rpc/rpc_notification_inbox',route=>fail?route.abort('failed'):route.continue());
 await page.evaluate(()=>window.dispatchEvent(new Event('online')));
 await page.getByText('Notifications unavailable.',{exact:false}).waitFor({timeout:20000});
 assert.equal(await page.getByRole('button',{name:'Notifications (count unavailable)',exact:true}).count(),1);
 fail=false;
 await page.getByRole('button',{name:'Retry',exact:true}).click();
 await page.getByRole('button',{name:'Notifications (56)',exact:true}).waitFor({timeout:20000});
 // Pause a successful A mark-read HTTP response after the actual commit.
 let release,committed;
 const hold=new Promise(r=>release=r), saved=new Promise(r=>committed=r);
 await context.route('**/rest/v1/rpc/rpc_notification_mark_read',async route=>{
   const response=await route.fetch();assert.ok(response.ok());assert.equal((await response.json()).read,true);
   committed();await hold;await route.fulfill({response}).catch(()=>{});
 });
 await page.getByText('A private notice 9',{exact:true}).click();
 await Promise.race([saved,delay(20000).then(()=>{throw Error('mark-read response did not arrive')})]);
 assert.equal(sql("select read from public.notifications where id='r07-a-9'"),'t');
 await page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'})});
 await page.getByText('Sign in to see your notifications.',{exact:true}).waitFor({timeout:20000});
 assert.equal(await page.getByText('A private notice 9',{exact:true}).count(),0);
 await signIn(B);
 await page.getByText('B private notice',{exact:true}).waitFor({timeout:20000});
 await page.getByRole('button',{name:'Notifications (1)',exact:true}).waitFor({timeout:20000});
 release();
 await eventually(async()=>await page.getByText('B private notice',{exact:true}).isVisible(),'B inbox after old mark response');
 assert.equal(await page.getByText('A private notice 9',{exact:true}).count(),0);
 assert.equal(sql("select read from public.notifications where id='r07-b'"),'f');
 await page.getByRole('button',{name:'Close Notifications'}).click();
 await page.getByTitle('Profile Console & Settings').click();
 await page.getByText('1 NEW',{exact:true}).waitFor({timeout:20000});
 console.log('R07 REAL BROWSER PASSED: exact unread count, legacy scope, pending DM dedup, legacy-recipient Handshake acceptance, DM filter/navigation, independent request-count recovery, failed read recovery, guest and account switch, committed delayed mark-read response, common Profile badge');
} catch(error) {
 for(const context of browser?.contexts()??[])for(const page of context.pages())console.error('Isolated browser visible state',(await page.locator('body').innerText().catch(()=>'' )).slice(0,2200));
 throw error;
} finally {await browser?.close();}
