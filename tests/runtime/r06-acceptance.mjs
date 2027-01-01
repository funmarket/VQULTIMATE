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
const password='R06-isolated-only-783!';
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
 const A=await createActor('r06alice'), B=await createActor('r06bob');
 const venue='a0606000-0000-4000-8000-000000000070',meet='a0606000-0000-4000-8000-000000000071',missing='a0606000-0000-4000-8000-000000000072',flash='a0606000-0000-4000-8000-000000000073';
 sql("insert into public.places(id,name,lat,lng) values('"+venue+"','R06 Sfax venue',34.74,10.76); insert into public.place_meetups(id,place_id,place_title,host_user_id,host_name,title,description,lat,lng,starts_at,expires_at,max_capacity,attendee_ids) values ('"+meet+"','"+venue+"','Wrong venue','"+A.id+"','r06alice','R06 real Meetup','',36.8065,10.1815,now()-interval '1 hour',now()+interval '40 minutes',2,array['"+A.id+"'::uuid]),('"+missing+"','missing-r06','Venue missing','"+A.id+"','r06alice','R06 missing venue','',36.8065,10.1815,now(),now()+interval '1 hour',5,array['"+A.id+"'::uuid]); insert into public.vibe_flash_events(id,title,description,vibe_type,place_id,venue_name,lat,lng,creator_id,creator_name,starts_at,expires_at,max_capacity,going_ids) values ('"+flash+"','R06 real Flash','','Flash Meetup','"+venue+"','Wrong venue',36.8065,10.1815,'"+A.id+"','r06alice',now(),now()+interval '1 hour',5,array['"+A.id+"'::uuid])");
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844},geolocation:{latitude:34.74,longitude:10.76},permissions:['geolocation'],serviceWorkers:'block'});
 await context.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 const page=await context.newPage();await page.goto(app);
 const openExplore=async(who=B)=>{
  await page.getByText(who.email.split('@')[0],{exact:true}).first().waitFor();
  const nav=page.getByRole('button',{name:'Explore',exact:true});await nav.waitFor();
  if(await nav.getAttribute('aria-current')!=='page'){
   await page.locator('main').evaluate(el=>{el.scrollTop=0;});await page.locator('nav[data-scroll-hidden="false"]').waitFor();await nav.click();
  }
 };
 await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password)},{email:B.email,password});
 await openExplore();
 await page.getByText('VIBE FLASH BOARD',{exact:false}).first().waitFor();
 const data=await page.evaluate(async()=>{const {fetchActiveVibeFlashes}=await import('/src/domains/d18_challenges/index.ts');return (await fetchActiveVibeFlashes()).items});
 const row=data.find(x=>x.id==='meetup_'+meet);
 assert.equal(row.lat,34.74);assert.equal(row.lng,10.76);assert.equal(row.place_id,venue);assert.equal(row.vq_bounty,0);
 assert.equal(data.find(x=>x.id==='meetup_'+missing).lat,null);
 assert.equal(data.find(x=>x.id===flash).lat,34.74);
 await page.getByRole('heading',{name:'R06 real Meetup',exact:true}).first().click();
 let dialog=page.getByRole('dialog').last();
 assert.equal(await dialog.getByRole('button',{name:/Interested/}).count(),0);
 await dialog.getByRole('button',{name:/Verify GPS Arrival/}).click();
 await dialog.getByText(/Verified Inside 33m Zone/).waitFor();
 // Exercise R05's exact indistinguishable UUID-only request across the release boundary.
 const oldRsvp=()=>B.c.rpc('rpc_toggle_meetup_rsvp',{p_meetup_id:meet});
 const oldJoin=ok(await oldRsvp(),'legacy join or Interested');
 assert.equal(oldJoin.success,false);assert.match(oldJoin.error,/refresh/i);
 assert.equal(sql("select cardinality(attendee_ids) from public.place_meetups where id='"+meet+"'"),'1');
 // Browser geolocation is simulated; backend writes and reads use isolated real Supabase.
 await context.route('**/rest/v1/rpc/rpc_set_meetup_rsvp',async route=>{
  const response=await route.fetch();assert.ok(response.ok());assert.equal((await response.json()).success,true);await route.abort('failed');
 },{times:1});
 await dialog.getByRole('button',{name:/^Join/}).click();
 await eventually(async()=>sql("select cardinality(attendee_ids) from public.place_meetups where id='"+meet+"'")==='2','lost response committed');
 // Replaying the same intent cannot undo the RSVP.
 const replay=ok(await B.c.rpc('rpc_set_meetup_rsvp',{p_meetup_id:meet,p_actor:B.id,p_attending:true}),'join replay');
 assert.equal(replay.attendee_count,2);assert.equal(replay.is_attending,true);
 const oldLeave=ok(await oldRsvp(),'legacy leave or Interested');
 assert.equal(oldLeave.success,false);assert.match(oldLeave.error,/refresh/i);
 assert.equal(sql("select cardinality(attendee_ids) from public.place_meetups where id='"+meet+"'"),'2');
 await page.reload();await openExplore();
 await page.getByRole('heading',{name:'R06 real Meetup',exact:true}).first().click();
 dialog=page.getByRole('dialog').last();await dialog.getByRole('button',{name:/^Leave/}).click();
 await eventually(async()=>sql("select cardinality(attendee_ids) from public.place_meetups where id='"+meet+"'")==='1','leave saved');
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('heading',{name:'R06 missing venue',exact:true}).first().click();
 dialog=page.getByRole('dialog').last();await dialog.getByText('Venue location unavailable',{exact:true}).waitFor();
 assert.equal(await dialog.getByRole('button',{name:/Verify GPS Arrival/}).count(),0);
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('heading',{name:'R06 real Flash',exact:true}).first().click();
 dialog=page.getByRole('dialog').last();await dialog.getByRole('button',{name:/Interested/}).click();
 await eventually(async()=>sql("select cardinality(interested_ids) from public.vibe_flash_events where id='"+flash+"'")==='1','interest saved');
 await dialog.getByRole('button',{name:/Going/}).click();
 await eventually(async()=>sql("select cardinality(going_ids)||':'||cardinality(interested_ids) from public.vibe_flash_events where id='"+flash+"'")==='2:0','going saved');
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await page.getByRole('button',{name:'Create Flash',exact:false}).first().click();
 dialog=page.getByRole('dialog').last();
 await dialog.getByPlaceholder('e.g. Rooftop Sunset Synthwave Jam').fill('R06 explicit public point');
 await dialog.getByPlaceholder('e.g. Secret Rooftop Loft').fill('Sfax public venue');
 await dialog.getByRole('button',{name:'Use current location as public venue point'}).click();
 await dialog.getByText('Public venue location selected.',{exact:true}).waitFor();
 await dialog.getByRole('combobox',{name:'Choose nearby Place'}).selectOption(venue);
 // Switching from a selected Place to a public point must finish before venue label edits.
 await dialog.getByRole('button',{name:'Use current location as public venue point'}).click();
 await dialog.getByRole('status').filter({hasText:'Public venue location selected.'}).waitFor();
 assert.equal(await dialog.getByRole('combobox',{name:'Choose nearby Place'}).inputValue(),'');
 await dialog.getByPlaceholder('e.g. Secret Rooftop Loft').fill('Sfax public venue');
 await dialog.getByRole('button',{name:/Publish Vibe Flash Now/}).click();
 await eventually(async()=>sql("select lat||':'||lng from public.vibe_flash_events where title='R06 explicit public point' and place_id is null")==='34.74:10.76','real captured venue persisted');
 // Delayed saved response from B must not change A after account switch.
 await page.getByRole('heading',{name:'R06 real Flash',exact:true}).first().click();
 dialog=page.getByRole('dialog').last();
 let release,committed;
 const hold=new Promise(r=>release=r),saved=new Promise(r=>committed=r);
 await context.route('**/rest/v1/rpc/rpc_set_vibe_flash_rsvp',async route=>{
   const response=await route.fetch();assert.ok(response.ok());assert.equal((await response.json()).status,'none');
   committed();await hold;await route.fulfill({response});
 },{times:1});
 await dialog.getByRole('button',{name:/^Leave/}).click();
 await Promise.race([saved,delay(20000).then(()=>{throw Error('delayed RSVP not committed')})]);
 await page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'})});
 await page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'R06 real Flash',exact:true})}).waitFor({state:'hidden'});
 await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password)},{email:A.email,password});
 release();
 await openExplore(A);
 await page.getByRole('heading',{name:'R06 real Flash',exact:true}).first().click();
 dialog=page.getByRole('dialog').last();await dialog.getByRole('button',{name:/^Leave/}).waitFor();
 assert.equal(sql("select cardinality(going_ids) from public.vibe_flash_events where id='"+flash+"'"),'1');
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 // A genuine failed Meetup query does not suppress the separately loaded Flash.
 await context.route('**/rest/v1/place_meetups?**',route=>route.abort('failed'));
 await page.reload();
 await openExplore(A);
 await page.getByRole('heading',{name:'R06 real Flash',exact:true}).first().waitFor();
 await page.getByText('Meetups unavailable.',{exact:false}).first().waitFor();
 assert.equal((await guest.rpc('rpc_set_meetup_rsvp',{p_meetup_id:meet,p_actor:B.id,p_attending:true})).error!==null,true);
 console.log('R06 REAL BROWSER PASSED: non-Tunis location, simulated GPS, missing venue, Meetup RSVP retry and reload, independent Flash intent and real public point creation and delayed response across account switch.');
} finally {await browser?.close();}
