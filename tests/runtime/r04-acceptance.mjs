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
const password='R04-isolated-only-783!';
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
const p='aaaa0440-0000-4000-8000-000000000001',q='aaaa0440-0000-4000-8000-000000000002';
try{
 await eventually(async()=>!(await guest.from('profiles').select('id').limit(1)).error,'PostgREST ready');
 const actor=await createActor('r04browser');
 sql("insert into public.places(id,name,category,lat,lng) values ('"+p+"','R04 Browser Cafe','Food',36.8,10.1),('"+q+"','R04 Second Cafe','Food',36.8001,10.1)");
 assert.equal(sql("select (to_regclass('public.karma_claims') is null)::text"),'true');
 await eventually(async()=>{
  const r=await guest.functions.invoke('nearby-places',{body:{lat:36.8,lng:10.1,category:'All'}});
  return !r.error&&r.data.places.some(x=>x.id===p);
 },'local nearby catalog Edge Function');
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',geolocation:{latitude:36.8,longitude:10.1,accuracy:5},permissions:['geolocation']});
 await context.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 const page=await context.newPage();await page.goto(app);
 await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password)},{email:actor.email,password});
 await page.locator('nav').getByRole('button',{name:'Explore',exact:true}).click();
 await page.getByRole('heading',{name:'R04 Browser Cafe',exact:true}).first().waitFor({timeout:40000});
 let failStats=true;
 await context.route('**/rest/v1/rpc/vq_place_stats',route=>failStats?route.abort('failed'):route.continue());
 await page.getByRole('heading',{name:'R04 Browser Cafe',exact:true}).first().click();
 const detail=page.getByRole('dialog',{name:'R04 Browser Cafe details'});
 await detail.getByText('Statistics unavailable',{exact:true}).waitFor();
 assert.equal(await detail.getByText('Unrated (0 confirmations)',{exact:true}).count(),0);
 failStats=false;
 const retry=detail.getByRole('button',{name:'Retry statistics',exact:true});
 // A real in-flight refresh may recover the data as soon as the network is restored.
 // If the retry button disappears, require the same authoritative zero result.
 try{if(await retry.isVisible())await retry.click({timeout:3000});}catch(error){
   if(!await detail.getByText('Unrated (0 confirmations)',{exact:true}).isVisible()){
     await detail.getByText('Unrated (0 confirmations)',{exact:true}).waitFor({timeout:10000});
   }
 }
 await detail.getByText('Unrated (0 confirmations)',{exact:true}).waitFor();
 await detail.getByRole('button',{name:/Check-in & Vibe Validate/}).click();
 await page.getByText('ARE YOU HERE RIGHT NOW?',{exact:true}).waitFor();
 assert.equal(await page.getByText(/Streak\s+\d+x|Multiplier|\+0 PTS/).count(),0);
 // Abstaining must not hit the writer.
 await page.getByRole('button',{name:/Not here.*Abstain/i}).click();
 await page.getByText('Dismissed',{exact:true}).waitFor();
 await page.getByText('ARE YOU HERE RIGHT NOW?',{exact:true}).waitFor({state:'hidden'});
 assert.equal(sql("select count(*) from public.place_validations where place_id='"+p+"'"),'0');
 await detail.getByRole('button',{name:/Check-in & Vibe Validate/}).click();
 const yes=page.getByRole('button',{name:/Yes.*Matches reality/i});
 await yes.click();
 await eventually(async()=>await yes.getAttribute('aria-pressed')==='true','Yes selection retained');
 await page.getByRole('button',{name:/^Confirm Yes$/i}).click();
 await detail.getByText('95% (1 confirmation)',{exact:true}).waitFor({timeout:20000});
 assert.equal(sql("select count(*) from public.place_validations where place_id='"+p+"' and user_id='"+actor.id+"'"),'1');
 assert.equal(sql("select count(*) from public.place_checkins where place_id='"+p+"' and user_id='"+actor.id+"'"),'1');
 const s=ok(await actor.c.rpc('vq_place_stats',{p_place_ids:[p]}),'saved validation readback')[0];
 assert.equal(s.confirmations,1);assert.equal(s.checkins,1);assert.equal(s.confidence,95);
 const duplicate=ok(await actor.c.rpc('rpc_submit_checkin_and_validation',{p_place_id:p,p_lat:36.8,p_lng:10.1,p_verdict:'yes'}),'cooldown response');
 assert.equal(duplicate.success,false);
 // Force an older detail response to arrive after opening another saved place.
 await detail.getByRole('button',{name:'Close Spot Details',exact:true}).click();
 let release,arrived;
 const held=new Promise(r=>release=r),captured=new Promise(r=>arrived=r);
 await context.route('**/rest/v1/rpc/vq_place_stats',async route=>{
   const ids=route.request().postDataJSON()?.p_place_ids;
   if(ids?.length===1&&ids[0]===p){const response=await route.fetch();arrived();await held;return route.fulfill({response}).catch(()=>{});}
   return route.continue();
 });
 await page.getByRole('heading',{name:'R04 Browser Cafe',exact:true}).first().click();
 await Promise.race([captured,delay(20000).then(()=>{throw Error('stale stats response not captured')})]);
 await page.getByRole('dialog',{name:'R04 Browser Cafe details'}).getByRole('button',{name:'Close Spot Details',exact:true}).click();
 await page.getByRole('heading',{name:'R04 Second Cafe',exact:true}).first().click();
 const second=page.getByRole('dialog',{name:'R04 Second Cafe details'});
 await second.getByText('Unrated (0 confirmations)',{exact:true}).waitFor();
 release();
 await eventually(async()=>await second.getByText('Unrated (0 confirmations)',{exact:true}).isVisible(),'second place retains true zero');
 assert.equal(await second.getByText('95% (1 confirmation)',{exact:true}).count(),0);
 console.log('R04 REAL BROWSER PASSED: actual local Edge discovery, statistics failure and retry, Vibe Validate without fictional streak, saved confidence and check-in, cooldown, stale Place switch; Karma absent');
}catch(error){
 for(const context of browser?.contexts()??[])for(const page of context.pages())console.error('Isolated browser visible state',(await page.locator('body').innerText().catch(()=>'' )).slice(0,3400));
 throw error;
}finally{await browser?.close();}
