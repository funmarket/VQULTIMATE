import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';
const api=process.env.API_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY,db=process.env.DB_URL,app='http://127.0.0.1:3000';
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
const opts={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(api,service,opts),guest=createClient(api,anon,opts);
const password='D04-isolated-only-757!';
function ok(r,label){assert.equal(r.error,null,label+': '+(r.error?.message||''));return r.data;}
function sql(q){return execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',q],{encoding:'utf8'}).trim();}
async function eventually(fn,label){let error;for(let end=Date.now()+20000;Date.now()<end;){try{if(await fn())return;}catch(e){error=e.message;}await delay(250);}throw Error(label+' timed out '+(error||''));}
async function actor(handle){
 const email=handle+'@example.test',u=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{handle,display_name:handle}}),'create isolated actor').user;
 const c=createClient(api,anon,opts);ok(await c.auth.signInWithPassword({email,password}),'sign in');
 await eventually(async()=>!(await c.rpc('rpc_confirm_adult',{p_birth_date:'1990-01-01'})).error,'adult fixture');
 return {id:u.id,email,c};
}
let browser;
try {
 await eventually(async()=>!(await guest.from('profiles').select('id').limit(1)).error,'database API');
 const actors=await Promise.all(Array.from({length:6},(_,i)=>actor('d04member'+i)));
 const [A,B,...others]=actors;
 sql("insert into public.city_pulses(id,city,region,country,active_pulses,metric_label,image_url,latitude,longitude) values('d04-sfax','D04 Sfax','Sfax','D04 Tunisia',474,'active pulses','',34.74,10.76),('d04-tunis','D04 Tunis','Tunis','D04 Tunisia',99,'active pulses','',36.80,10.18)");
 browser=await chromium.launch({headless:true,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 const makeContext=async(deny=false)=>{
  const context=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',geolocation:{latitude:36.80,longitude:10.18},permissions:deny?[]:['geolocation'],serviceWorkers:'block'});
  if(deny) await context.addInitScript(()=>{
   const error={code:1,PERMISSION_DENIED:1,POSITION_UNAVAILABLE:2,TIMEOUT:3};
   navigator.geolocation.getCurrentPosition=(_ok,fail)=>fail(error);
   navigator.geolocation.watchPosition=(_ok,fail)=>{fail(error);return 1;};
   navigator.geolocation.clearWatch=()=>{};
  });
  await context.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
  return context;
 };
 const consent=p=>p.getByRole('region',{name:'Pulse participation',exact:true});
 // The auth/profile transition can replace the Home subtree. Require exactly one real
 // consent region and one visible exact state, not an arbitrary first matching node.
 async function waitConsentState(p,text){
  const region=p.locator('section[aria-label="Pulse participation"]');
  const state=region.locator('p[role="status"]').filter({hasText:text});
  try{
   await eventually(async()=>await region.count()===1&&await state.count()===1&&await state.isVisible()&&await state.innerText()===text,'single Pulse consent state '+text);
  }catch(error){
   const detail=await region.evaluateAll(nodes=>nodes.map(node=>({parent:node.parentElement?.className,root:node.closest('#root')?.id,statuses:Array.from(node.querySelectorAll('p[role="status"]')).map(p=>p.textContent)})));
   throw Error(String(error)+'; actual consent DOM: '+JSON.stringify(detail));
  }
  assert.equal(await region.count(),1,'exactly one consent region after auth transition');
  assert.equal(await state.count(),1,'exactly one consent status after auth transition');
  assert.equal(await p.getByRole('region',{name:'Activities',exact:true}).count(),1,'exactly one Home Activities region after account transition');
 }
 const pulse=p=>p.getByRole('region',{name:'Vibe Pulses',exact:true});
 const signIn=async(page,who)=>{
  await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password);},{email:who.email,password});
  await page.getByText(who.email.split('@')[0],{exact:true}).first().waitFor();
  await waitConsentState(page,'City activity sharing is off.');
 };
 const count=async()=>ok(await guest.rpc('d04_pulse_summary'),'public aggregate');
 const city=async id=>(await count()).cities.find(c=>c.id===id);
 const context=await makeContext(),page=await context.newPage();await page.goto(app);
 await signIn(page,A);
 assert.equal(sql("select count(*) from private.d04_pulse_participation"),'0','login does not record implicit participation');
 await pulse(page).getByRole('button',{name:'In this city',exact:true}).click();
 await pulse(page).getByRole('combobox',{name:'Browse Pulse city'}).selectOption('d04-sfax');
 await pulse(page).getByText('D04 Sfax',{exact:true}).first().waitFor();
 assert.equal(sql("select count(*) from private.d04_pulse_participation"),'0','browse selection does not confer consent');
 await consent(page).getByRole('combobox',{name:'Confirm your reported city'}).selectOption('d04-sfax');
 await consent(page).getByRole('button',{name:'Share selected city in Pulse'}).click();
 await waitConsentState(page,'City activity sharing is on.');
 assert.equal(sql("select city_id from private.d04_pulse_participation where actor='"+A.id+"'"),'d04-sfax');
 assert.equal((await city('d04-sfax')).active_members,null,'one member remains suppressed');
 for(const actor of others)ok(await actor.c.rpc('d04_pulse_set_city',{p_actor:actor.id,p_city_id:'d04-sfax'}),'fixture consent');
 assert.equal((await city('d04-sfax')).active_members,5);
 assert.equal((await count()).countries.find(r=>r.country==='D04 Tunisia').active_members,5);
 assert.equal((await city('d04-tunis')).active_members,0);
 await pulse(page).getByRole('button',{name:'Refresh Pulse activity'}).click();
 await pulse(page).getByText('5+ active users',{exact:true}).first().waitFor();
 assert.doesNotMatch(await pulse(page).innerText(),/474/);

 // No renewal at page load: a real subsequent foreground interaction renews a stale record.
 sql("update private.d04_pulse_participation set last_interaction_at=clock_timestamp()-interval '31 minutes' where actor='"+A.id+"'");
 await page.reload();await waitConsentState(page,'City activity sharing is on.');
 assert.equal(sql("select (last_interaction_at<clock_timestamp()-interval '30 minutes') from private.d04_pulse_participation where actor='"+A.id+"'"),'t');
 await pulse(page).getByRole('button',{name:'Refresh Pulse activity'}).click();
 await eventually(()=>sql("select (last_interaction_at>clock_timestamp()-interval '1 minute') from private.d04_pulse_participation where actor='"+A.id+"'")==='t','foreground renewal');

 async function browseMap(p){
  await pulse(p).getByRole('button',{name:'In this city',exact:true}).click();
  await pulse(p).getByRole('combobox',{name:'Browse Pulse city'}).selectOption('d04-sfax');
  const boundsRequest=p.waitForRequest(req=>{
   if(!new URL(req.url()).pathname.endsWith('/nearby-places'))return false;
   try{const b=req.postDataJSON()?.bounds;return b&&Math.abs((b.minLat+b.maxLat)/2-34.74)<.05&&Math.abs((b.minLng+b.maxLng)/2-10.76)<.05;}catch{return false;}
  },{timeout:60000});
  await pulse(p).getByRole('button',{name:'View map: D04 Sfax',exact:true}).first().click();
  await p.getByText('Viewing D04 Sfax, D04 Tunisia',{exact:true}).waitFor();
  await boundsRequest;
 }
 await browseMap(page);
 // The user expressly invokes My Location; a resulting viewport must center at the actual fixture device (Tunis).
 const gpsRequest=page.waitForRequest(req=>{
  if(!new URL(req.url()).pathname.endsWith('/nearby-places'))return false;
  try{const b=req.postDataJSON()?.bounds;return b&&Math.abs((b.minLat+b.maxLat)/2-36.80)<.05&&Math.abs((b.minLng+b.maxLng)/2-10.18)<.05;}catch{return false;}
 },{timeout:60000});
 await page.getByTitle('Recenter on My Location').click();await gpsRequest;
 await page.getByText('Viewing D04 Sfax, D04 Tunisia',{exact:true}).waitFor({state:'hidden'});

 const denied=await makeContext(true),guestPage=await denied.newPage();await guestPage.goto(app);
 await browseMap(guestPage);await denied.close();

 await page.locator('main').evaluate(el=>el.scrollTo({top:0}));
 await page.getByRole('button',{name:'Home',exact:true}).click();
 await consent(page).getByRole('button',{name:'Stop sharing city activity'}).click();
 await waitConsentState(page,'City activity sharing is off.');
 assert.equal(sql("select count(*) from private.d04_pulse_participation where actor='"+A.id+"'"),'0');
 assert.equal((await city('d04-sfax')).active_members,null);
 await page.evaluate(async()=>{const {signOutUser}=await import('/src/domains/d01_auth/api.ts');await signOutUser();});
 await consent(page).waitFor({state:'hidden'});
 await signIn(page,B);
 assert.equal(sql("select count(*) from private.d04_pulse_participation where actor='"+B.id+"'"),'0');
 assert.ok((await B.c.rpc('d04_pulse_set_city',{p_actor:A.id,p_city_id:'d04-tunis'})).error);
 for(const actor of actors)ok(await actor.c.rpc('d04_pulse_set_city',{p_actor:actor.id,p_city_id:null}),'fixture revoke');
 sql("delete from public.city_pulses where id in ('d04-sfax','d04-tunis')");
 console.log('D04 REAL BROWSER PASSED: explicit consent; no implicit login/browse/GPS opt-in; small groups suppressed and real five-member/country counts; foreground-only renewal; city map bounds with GPS and denial; My Location override; withdrawal/account isolation.');
} finally {await browser?.close()}
