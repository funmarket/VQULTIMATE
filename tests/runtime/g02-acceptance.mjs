import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';
const api=process.env.API_URL,db=process.env.DB_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY,app='http://127.0.0.1:3000';
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
const opts={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(api,service,opts),password='G02-isolated-only-735!';
function ok(r,label){assert.equal(r.error,null,label+': '+(r.error?.message||''));return r.data;}
function sql(q){return execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',q],{encoding:'utf8'}).trim();}
async function eventually(fn,label){let err;for(let end=Date.now()+20000;Date.now()<end;){try{if(await fn())return;}catch(e){err=e.message;}await delay(150);}throw Error(label+' timed out '+(err||''));}
async function actor(handle){
 const email=handle+'@example.test',u=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{handle,display_name:handle}}),'create fixture').user;
 const c=createClient(api,anon,opts);ok(await c.auth.signInWithPassword({email,password}),'sign in');
 await eventually(async()=>!(await c.rpc('rpc_confirm_adult',{p_birth_date:'1990-01-01'})).error,'adult fixture');
 return {id:u.id,email,c,handle,profile:'usr_'+u.id};
}
const venue='c02f0000-0000-4000-8000-000000000010',aid='c02f0000-0000-4000-8001-000000000090',eid='c02f0000-0000-4000-8002-000000000090';
let browser;
try{
 const A=await actor('g02host'),B=await actor('g02member'),C=await actor('g02stranger');
 sql("update public.profiles set account_type='pro' where id='"+A.profile+"'; insert into public.places(id,name,lat,lng,address) values('"+venue+"','G02 fixture venue',34.74,10.76,'Fixture only')");
 const pub=(kind,id,title,minutes)=>kind==='activity'?
  "perform public.a01_publish_activity(auth.uid(),'"+id+"',jsonb_build_object('place_id','"+venue+"','title','"+title+"','activity_category','SOCIAL','starts_at',now()+make_interval(mins=>"+minutes+"),'expires_at',now()+interval '3 hours','max_capacity',100));":
  "perform public.e01_publish_event(auth.uid(),'"+id+"',jsonb_build_object('place_id','"+venue+"','title','"+title+"','category','MUSIC','starts_at',now()+make_interval(mins=>"+minutes+"),'ends_at',now()+interval '3 hours','max_capacity',100,'admission_kind','free'));";
 const hostSql=body=>sql("begin;set local role authenticated;set local request.jwt.claim.sub='"+A.id+"';do $$ begin "+body+" end $$;commit;");
 hostSql(pub('activity',aid,'G02 exact activity',40)+pub('event',eid,'G02 exact event',45));
 assert.equal(ok(await B.c.rpc('rpc_set_meetup_rsvp',{p_meetup_id:aid,p_actor:B.id,p_attending:true}),'join activity').success,true);
 assert.equal(ok(await B.c.rpc('e01_set_event_rsvp',{p_actor:B.id,p_id:eid,p_attending:true}),'join event').success,true);
 for(const [kind,id] of [['activity',aid],['event',eid]])assert.deepEqual(ok(await B.c.rpc('g02_get_reminder',{p_actor:B.id,p_kind:kind,p_id:id}),'initial preference'),{enabled:false,eligible:true});
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 const page=await ctx.newPage();await page.goto(app);
 async function signin(who){await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password);},{email:who.email,password});await page.getByText(who.handle,{exact:true}).first().waitFor();}
 async function nav(name){const button=page.getByRole('navigation').getByRole('button',{name,exact:true});await button.focus();await page.keyboard.press('Enter');}
 async function bell(){await page.getByRole('button',{name:/^Notifications(?: \(|$)/}).click();}
 const dialog=(title)=>page.getByRole('dialog',{name:title+' details',exact:true});
 const toggle=title=>dialog(title).getByRole('button',{name:'Remind me',exact:true});
 await signin(B);await nav('Home');
 const activities=page.getByRole('region',{name:'Activities',exact:true}),events=page.getByRole('region',{name:'Official Events',exact:true});
 await activities.getByRole('button',{name:'Upcoming Activities',exact:true}).click();
 await activities.getByRole('button',{name:'G02 exact activity',exact:true}).click();
 await eventually(async()=>await toggle('G02 exact activity').getAttribute('aria-pressed')==='false','activity default off');
 // Commit the actual request then lose only its acknowledgement. Readback must
 // show the saved result, without a second write or accidental inversion.
 let lost=0;
 await ctx.route('**/rest/v1/rpc/g02_set_reminder',async route=>{const response=await route.fetch();assert.ok(response.ok(),await response.text());lost++;await route.abort('failed');},{times:1});
 await toggle('G02 exact activity').click();
 await eventually(async()=>await toggle('G02 exact activity').getAttribute('aria-pressed')==='true','lost response recovered');
 assert.equal(lost,1);
 await toggle('G02 exact activity').click();
 await eventually(async()=>await toggle('G02 exact activity').getAttribute('aria-pressed')==='false','withdrawn');
 await toggle('G02 exact activity').click();await eventually(async()=>await toggle('G02 exact activity').getAttribute('aria-pressed')==='true','opted back in');
 await page.getByRole('button',{name:'Close activity details'}).click();
 await events.getByRole('button',{name:'Upcoming Events',exact:true}).click();
 await events.getByRole('button',{name:'G02 exact event',exact:true}).click();
 await eventually(async()=>await toggle('G02 exact event').getAttribute('aria-pressed')==='false','event default off');
 await toggle('G02 exact event').click();await eventually(async()=>await toggle('G02 exact event').getAttribute('aria-pressed')==='true','event opt in');
 await page.getByRole('button',{name:'Close event details'}).click();
 assert.equal(sql('select private.g02_deliver_reminders()'),'2');assert.equal(sql('select private.g02_deliver_reminders()'),'0');
 assert.equal(sql("select count(*) from public.notifications where id like 'g02:%' and user_id='"+B.id+"'"),'2');
 // Put targets behind the first discovery page, not merely beyond the visible strip.
 let body='';for(let i=1;i<=35;i++){const suffix=String(i).padStart(12,'0');body+=pub('activity','c02f0000-0000-4000-8001-'+suffix,'G02 other activity '+i,10)+pub('event','c02f0000-0000-4000-8002-'+suffix,'G02 other event '+i,10);}
 hostSql(body);
 await page.reload();await page.getByText(B.handle,{exact:true}).first().waitFor();await activities.getByRole('button',{name:'Upcoming Activities',exact:true}).click();await events.getByRole('button',{name:'Upcoming Events',exact:true}).click();
 await activities.getByRole('button',{name:'Load more activities'}).waitFor();await events.getByRole('button',{name:'Load more events'}).waitFor();
 assert.equal(await activities.getByRole('button',{name:'G02 exact activity',exact:true}).count(),0);
 assert.equal(await events.getByRole('button',{name:'G02 exact event',exact:true}).count(),0);
 await nav('Share');await page.getByRole('heading',{name:'Share Good Vibes'}).waitFor();await bell();
 await page.getByRole('button',{name:'View activity',exact:true}).click();await dialog('G02 exact activity').waitFor();
 await eventually(async()=>sql("select read from public.notifications where action_url='activity:"+aid+"' and user_id='"+B.id+"'")==='t','activity reminder marked read');
 await page.getByRole('button',{name:'Close activity details'}).click();
 await nav('Vibe');await page.getByRole('tablist',{name:'Vibe sections'}).waitFor();await bell();
 await page.getByRole('button',{name:'View event',exact:true}).click();await dialog('G02 exact event').waitFor();
 await page.getByRole('button',{name:'Close event details'}).click();
 // No generic recipient fallback; typed DM actions resolve an actual D02 profile.
 sql("insert into public.notifications(id,title,message,type,user_id,read,action_label,action_url) values('g02-test-dm','G02 DM','Fixture DM','dm','"+B.profile+"',false,'Open fixture DM','dm:"+A.profile+"'),('g02-test-unknown','G02 invalid','Unknown destination','system','"+B.profile+"',false,'Invalid destination','"+A.profile+"')");
 await bell();await page.getByText('G02 invalid',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'Invalid destination'}).count(),0);
 await page.getByRole('button',{name:'Open fixture DM',exact:true}).click();await page.getByRole('heading',{name:'PULSE DMS'}).waitFor();
 await page.getByRole('button',{name:'Back to Feed'}).waitFor();await page.getByRole('button',{name:'Close',exact:true}).click();
 // A destination that loses visibility must not reopen from previous feed data.
 sql("update public.flash_events set hidden_at=clock_timestamp() where id='"+eid+"'");
 await bell();await page.getByRole('button',{name:'View event',exact:true}).click();await page.getByRole('dialog',{name:'Event unavailable'}).waitFor();
 await page.getByRole('dialog',{name:'Event unavailable'}).getByRole('button',{name:'Close',exact:true}).click();
 sql("update public.flash_events set hidden_at=null where id='"+eid+"'");
 // Hold the real exact-ID response, then change account before delivering it.
 let release,started;let finish;const gate=new Promise(r=>release=r),seen=new Promise(r=>started=r),completed=new Promise(r=>finish=r);
 await ctx.route('**/rest/v1/rpc/e01_list_events',async route=>{
  const data=route.request().postDataJSON();
  if(data?.p_event_id!==eid){await route.continue();return;}
  const response=await route.fetch();started();await gate;try{await route.fulfill({response});}catch{/* account teardown may abort the old request */}finally{finish();}
 });
 await bell();await page.getByRole('button',{name:'View event',exact:true}).click();await Promise.race([seen,delay(20000).then(()=>{throw Error('Exact event read not intercepted');})]);
 await page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'});});
 await signin(C);release();await Promise.race([completed,delay(10000).then(()=>{throw Error('Old read did not settle');})]);
 await eventually(async()=>await dialog('G02 exact event').count()===0,'no stale account details');
 await bell();await page.getByText('No notifications in this filter',{exact:true}).waitFor();assert.equal(await page.getByRole('button',{name:'View event',exact:true}).count(),0);
 console.log('G02 REAL BROWSER PASSED: explicit opt-in/out, lost response readback, two actual notices and dedup, exact-ID beyond first page from Share/Vibe, typed DM, invalid destination, hidden event, account-switch during exact read.');
}finally{await browser?.close();}
