import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';
const api=process.env.API_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY,db=process.env.DB_URL,app='http://127.0.0.1:3000';
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
const opts={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(api,service,opts),guest=createClient(api,anon,opts);
const password='A01-isolated-only-755!';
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
try{
 await eventually(async()=>!(await guest.from('profiles').select('id').limit(1)).error,'database API');
 const A=await actor('a01host'),B=await actor('a01member');
 const venue='a0100000-0000-4000-8000-000000000070';
 sql("insert into public.places(id,name,lat,lng,address) values('"+venue+"','A01 Sfax venue',34.74,10.76,'Real fixture meeting point')");
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await context.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 const page=await context.newPage();await page.goto(app);
 const signIn=async who=>{await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password);},{email:who.email,password});await page.getByText(who.email.split('@')[0],{exact:true}).first().waitFor();};
 const signOut=async()=>{await page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'});});};
 const home=async()=>{await page.getByRole('button',{name:'Home',exact:true}).waitFor();await page.getByRole('button',{name:'Home',exact:true}).click();};
 const name='A01 city photography walk';
 const card=()=>page.getByRole('region',{name:'Activities',exact:true}).getByRole('heading',{name,exact:true}).locator('xpath=../..');
 await signIn(A);await home();
 await page.getByRole('button',{name:'+ Create Activity',exact:true}).click();
 let dialog=page.getByRole('dialog',{name:'Create activity'});
 await dialog.getByLabel('Activity Title').fill(name);
 await dialog.getByLabel('Description').fill('Real place and real time');
 await dialog.getByLabel('Category',{exact:true}).selectOption('PHOTOGRAPHY');
 await dialog.getByLabel('Capacity').fill('3');
 await dialog.getByLabel('Search Places').fill('A01');
 await dialog.getByLabel('Choose Place').selectOption(venue);
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64');
 await dialog.getByLabel('Activity photos').setInputFiles([{name:'one.png',mimeType:'image/png',buffer:png},{name:'two.png',mimeType:'image/png',buffer:png}]);
 // Real Storage attachments; deliberately lose the final database acknowledgement.
 await context.route('**/rest/v1/rpc/a01_finalize_activity_gallery',async route=>{const response=await route.fetch();assert.ok(response.ok());await route.abort('failed');},{times:1});
 await dialog.getByRole('button',{name:'Post Activity'}).click();
 await card().waitFor();
 const id=sql("select id from public.place_meetups where title='"+name+"'");
 assert.match(id,/^[0-9a-f-]{36}$/);assert.equal(sql("select cardinality(gallery_urls)||':'||lat||':'||lng from public.place_meetups where id='"+id+"'"),'2:34.74:10.76');
 const urls=JSON.parse(sql("select to_json(gallery_urls) from public.place_meetups where id='"+id+"'"));
 for(const url of urls){const image=await fetch(url);assert.ok(image.ok);}
 await page.reload();await card().waitFor();
 assert.equal(sql("select count(*) from public.place_meetups where title='"+name+"'"),'1');
 await signOut();await signIn(B);await home();
 await card().getByRole('button',{name:'Join',exact:true}).click();
 await card().getByRole('button',{name:'Leave',exact:true}).waitFor();
 await card().getByRole('button',{name:'Save',exact:true}).click();
 await card().getByRole('button',{name:'Saved',exact:true}).waitFor();
 await page.reload();await card().getByRole('button',{name:'Saved',exact:true}).waitFor();
 await card().getByRole('button',{name:'A01 Sfax venue',exact:true}).click();
 dialog=page.getByRole('dialog',{name:'A01 Sfax venue details'});
 await dialog.getByRole('tab',{name:/Meetups/}).click();
 await dialog.getByRole('heading',{name,exact:true}).waitFor();
 await dialog.getByRole('button',{name:'Leave',exact:true}).click();
 await eventually(()=>sql("select cardinality(attendee_ids) from public.place_meetups where id='"+id+"'")==='1','Place leave saved');
 await page.reload();await card().getByRole('button',{name:'Join',exact:true}).waitFor();
 await signOut();await signIn(A);await home();
 await card().getByRole('button',{name:'Edit',exact:true}).click();
 dialog=page.getByRole('dialog',{name:'Edit activity'});await dialog.getByLabel('Description').fill('Edited real description');
 await dialog.getByRole('button',{name:'Save changes'}).click();
 await card().getByText('Edited real description',{exact:true}).waitFor();
 await page.screenshot({path:'/tmp/a01-home.png',fullPage:true});
 await card().getByRole('button',{name:'Cancel activity'}).click();
 await page.getByRole('dialog',{name:'Cancel activity'}).getByRole('button',{name:'Confirm cancellation'}).click();
 await eventually(()=>sql("select cancelled_at is not null from public.place_meetups where id='"+id+"'")==='t','Cancellation persisted');
 await card().waitFor({state:'hidden'});
 const refused=ok(await B.c.rpc('rpc_set_meetup_rsvp',{p_actor:B.id,p_meetup_id:id,p_attending:true}),'cancelled RSVP');
 assert.equal(refused.success,false);
 assert.equal(sql("select count(*) from public.place_meetups where id='"+id+"'"),'1');
 await page.locator('main').evaluate(el=>{el.scrollTop=0;});await page.locator('nav[data-scroll-hidden="false"]').waitFor();
 await page.getByRole('button',{name:'Share',exact:true}).click();
 await page.getByRole('button',{name:'+ Create Activity',exact:true}).click();
 dialog=page.getByRole('dialog',{name:'Create activity'});
 const future='A01 scheduled activity without photo';
 await dialog.getByLabel('Activity Title').fill(future);
 await dialog.getByLabel('Category',{exact:true}).selectOption('SOCIAL');
 await dialog.getByLabel('Search Places').fill('A01');
 await dialog.getByLabel('Choose Place').selectOption(venue);
 await dialog.getByLabel('Activity status').selectOption('scheduled');
 await context.route('**/rest/v1/rpc/a01_publish_activity',async route=>{const response=await route.fetch();assert.ok(response.ok());await route.abort('failed');},{times:1});
 await dialog.getByRole('button',{name:'Post Activity'}).click();
 await page.getByRole('button',{name:'Upcoming Activities',exact:true}).click();
 await page.getByRole('region',{name:'Activities',exact:true}).getByRole('heading',{name:future,exact:true}).waitFor();
 assert.equal(sql("select count(*) from public.place_meetups where title='"+future+"' and photo_url is null and starts_at>clock_timestamp()"),'1');
 console.log('A01 REAL BROWSER PASSED: Home publication and two-photo Storage, lost acknowledgement, reload, guest/member isolation, RSVP and Save, same Place leave, edit, cancellation.');
}finally{await browser?.close();}
