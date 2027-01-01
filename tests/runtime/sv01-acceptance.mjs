import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';

const api=process.env.API_URL,db=process.env.DB_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY,app='http://127.0.0.1:3000';
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
const opts={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(api,service,opts),password='SV01-isolated-only-735!';
function ok(r,label){assert.equal(r.error,null,label+': '+(r.error?.message||''));return r.data;}
function sql(q){return execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',q],{encoding:'utf8'}).trim();}
async function eventually(fn,label){let err;for(let end=Date.now()+20000;Date.now()<end;){try{if(await fn())return;}catch(e){err=e.message;}await delay(150);}throw Error(label+' timed out '+(err||''));}
async function actor(handle){
 const email=handle+'@example.test',u=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{handle,display_name:handle}}),'create fixture').user;
 const c=createClient(api,anon,opts);ok(await c.auth.signInWithPassword({email,password}),'sign in');
 await eventually(async()=>!(await c.rpc('rpc_confirm_adult',{p_birth_date:'1990-01-01'})).error,'adult fixture');
 return {id:u.id,email,c,handle,profile:'usr_'+u.id};
}
let browser;
try{
 const A=await actor('sv01member'),B=await actor('sv01other'),D=await actor('sv01admin'),O=await actor('sv01organizer');
 sql("update public.profiles set account_type='pro' where id='"+O.profile+"'; insert into public.vq_admin_assignments(auth_user_id,profile_id,role,grant_reason) values('"+D.id+"','"+D.profile+"','platform_admin','isolated SV01 review fixture')");
 const venue='c01f0000-0000-4000-8000-000000000010',event='c01f0000-0000-4000-8000-000000000020';
 sql("insert into public.places(id,name,lat,lng,address) values('"+venue+"','SV01 fixture venue',34.74,10.76,'Fixture only')");
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 const page=await ctx.newPage();await page.goto(app);
 const entry=()=>page.getByRole('button',{name:'Suggest a Vibe',exact:true});
 const dialog=()=>page.getByRole('dialog',{name:'Suggest a Vibe',exact:true});
 const close=async()=>{await dialog().getByRole('button',{name:'Close Suggest Vibe'}).click();await dialog().waitFor({state:'hidden'});};
 async function signin(who){await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password);},{email:who.email,password});await page.getByText(who.handle,{exact:true}).first().waitFor();}
 async function signout(){await page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'});});}
 async function openForm(){await entry().click();await dialog().getByRole('button',{name:'Submit for review',exact:true}).waitFor();}
 async function fill(category,title,details){await dialog().getByLabel('Category').selectOption(category);await dialog().getByLabel('Title').fill(title);await dialog().getByLabel('Details').fill(details);}
 const submit=()=>dialog().getByRole('button',{name:'Submit for review',exact:true});
 async function history(){await page.getByRole('button',{name:'My suggestions',exact:true}).click();await dialog().waitFor();}
 const own=async who=>ok(await who.c.rpc('sv01_list_own',{p_actor:who.id}),'own receipts');
 // Guest affordance is enabled and opens the established account prompt, not a public writer.
 await entry().waitFor();assert.ok(await entry().isEnabled());
 await entry().focus();await page.keyboard.press('Enter');
 const prompt=page.getByRole('dialog',{name:'Join in with a free account',exact:true});await prompt.waitFor();
 assert.equal(await dialog().count(),0);await prompt.getByRole('button',{name:'Keep browsing',exact:true}).click();
 const profile=page.getByRole('dialog',{name:'Profile & Settings',exact:true});console.log('SV01 guest gate passed');
 await signin(A);
 // On actual failed submission, fields and intent survive. A successful commit with a
 // lost HTTP acknowledgement must reconcile to one persisted receipt on the same intent.
 await openForm();await fill('place','SV01 member place','A real isolated fixture suggestion, not a published place.');
 await ctx.route('**/rest/v1/rpc/sv01_submit',r=>r.abort('failed'),{times:1});
 await submit().click();
 await eventually(async()=>await dialog().getByLabel('Title').inputValue()==='SV01 member place' && await submit().isEnabled(),'failed submission retains fields');
 assert.equal((await own(A)).length,0);
 let lost=0;
 await ctx.route('**/rest/v1/rpc/sv01_submit',async r=>{const res=await r.fetch();assert.ok(res.ok(),await res.text());lost++;await r.abort('failed');},{times:1});
 await submit().click();
 await dialog().getByRole('heading',{name:'Suggestion submitted',exact:true}).waitFor();
 assert.equal(lost,1);const initial=await own(A);assert.equal(initial.length,1);assert.equal(initial[0].category,'place');assert.equal(initial[0].status,'pending');
 await close();console.log('SV01 failure and lost acknowledgement passed');await page.reload();await page.getByText(A.handle,{exact:true}).first().waitFor();await history();await dialog().getByText('SV01 member place',{exact:true}).waitFor();await dialog().getByText('Pending review',{exact:true}).first().waitFor();await close();
 // Featured official Event Alert still contains the same entry, without changing the event.
 const published=ok(await O.c.rpc('e01_publish_event',{p_actor:O.id,p_id:event,p_payload:{title:'SV01 featured event',description:'Fixture event',category:'MUSIC',place_id:venue,starts_at:new Date(Date.now()+20*60000).toISOString(),ends_at:new Date(Date.now()+3*3600000).toISOString(),max_capacity:20,admission_kind:'free',featured_alert:true}}),'publish fixture event');
 assert.equal(published.id,event);
 await page.reload();const alert=page.getByRole('region',{name:'Official Event Alert',exact:true});await alert.waitFor();
 await alert.getByRole('button',{name:'Suggest a Vibe',exact:true}).click();await fill('event','SV01 upcoming idea','A suggested concert idea, independent from official Events.');await submit().click();await dialog().getByRole('heading',{name:'Suggestion submitted',exact:true}).waitFor();await close();
 // Lose the committed response across a document reload, before the old UI can reconcile it.
 await openForm();await fill('vibe','SV01 vibe idea','A suggested local gathering mood or experience.');
 let commitSeen,releasePost;const committed=new Promise(r=>commitSeen=r),postGate=new Promise(r=>releasePost=r);
 await ctx.route('**/rest/v1/rpc/sv01_submit',async r=>{const res=await r.fetch();assert.ok(res.ok(),await res.text());commitSeen();await postGate;try{await r.abort('failed');}catch{}},{times:1});
 await submit().click();await Promise.race([committed,delay(15000).then(()=>{throw Error('reload commitment not observed');})]);
 await page.reload();releasePost();await page.getByText(A.handle,{exact:true}).first().waitFor();
 // Wait for the same real featured presentation to finish loading; don't act in a transient guest shell.
 await alert.waitFor();await alert.getByRole('button',{name:'Suggest a Vibe',exact:true}).click();
 try{await dialog().getByRole('heading',{name:'Suggestion submitted',exact:true}).waitFor();}catch(e){
 console.error('SV01 reload diagnostics',JSON.stringify({dialogs:await page.getByRole('dialog').allTextContents(),draftPresent:await page.evaluate(actor=>!!localStorage.getItem('vq:sv01:'+actor),A.id),saved:(await own(A)).map(x=>({category:x.category,status:x.status}))}));throw e;
 }await close();
 console.log('SV01 reload recovery and featured event entry passed');const all=await own(A);assert.equal(all.length,3);assert.deepEqual(new Set(all.map(x=>x.category)),new Set(['place','event','vibe']));
 // The private history is not an Event feed or a published Place.
 assert.equal(sql("select count(*) from public.places where name='SV01 member place'"),'0');assert.equal(sql("select count(*) from public.flash_events where title in ('SV01 upcoming idea','SV01 vibe idea')"),'0');
 // Delayed old-account history must not leak after session replacement.
 let release,started,finished;const gate=new Promise(r=>release=r),seen=new Promise(r=>started=r),done=new Promise(r=>finished=r);
 await ctx.route('**/rest/v1/rpc/sv01_list_own',async r=>{const p=r.request().postDataJSON();if(p?.p_actor!==A.id){await r.continue();return;}const res=await r.fetch();started();await gate;try{await r.fulfill({response:res});}catch{}finally{finished();}});
 await history();await Promise.race([seen,delay(15000).then(()=>{throw Error('old history not intercepted');})]);
 await signout();await signin(B);release();await Promise.race([done,delay(10000).then(()=>{throw Error('old history did not settle');})]);
 await eventually(async()=>await dialog().count()===0,'old account modal closed');
 await history();assert.equal(await dialog().getByText('SV01 member place',{exact:true}).count(),0);assert.equal((await own(B)).length,0);await close();
 console.log('SV01 session isolation passed');await signout();await signin(D);
 await page.getByRole('button',{name:'Profile Console & Settings'}).click();
 await profile.getByRole('button',{name:/Admin Dashboard/}).click();
 const consoleDialog=page.getByRole('dialog',{name:'Administrator'});await consoleDialog.getByRole('heading',{name:'Pending suggestions',exact:true}).waitFor();
 const row=consoleDialog.locator('li').filter({hasText:'SV01 member place'});
 await row.getByRole('button',{name:'Mark reviewed',exact:true}).click();
 await eventually(async()=>(await own(A)).find(x=>x.id===initial[0].id)?.status==='reviewed','saved review');
 await consoleDialog.getByRole('button',{name:'Close',exact:true}).click();
 await signout();await signin(A);await history();await dialog().getByText('SV01 member place',{exact:true}).waitFor();await dialog().getByText('Reviewed',{exact:true}).waitFor();await close();
 // Remove the fixture from the featured alert for subsequent independent acceptance scripts.
 sql("update public.flash_events set featured_alert=false where id='"+event+"'");
 console.log('SV01 REAL BROWSER PASSED: guest keyboard account prompt, actual failure retains fields, lost acknowledgement readback once, owner history after reload, all categories, featured Event entry, no publication, account switch and administrator review saved.');
}finally{await browser?.close();}
