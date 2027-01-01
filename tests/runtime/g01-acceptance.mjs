import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';
const api=process.env.API_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY,db=process.env.DB_URL,app='http://127.0.0.1:3000';
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
const opts={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(api,service,opts),guest=createClient(api,anon,opts);
const password='G01-isolated-only-757!';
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
 const A=await actor('g01host'),B=await actor('g01member'),C=await actor('g01saved');
 const venue='a1400000-0000-4000-8000-000000000070',aid='a1400000-0000-4000-8000-000000000071',sid='a1400000-0000-4000-8000-000000000072',eid='a1400000-0000-4000-8000-000000000073';
 sql("update public.profiles set account_type='pro' where id='usr_"+A.id+"'; insert into public.places(id,name,lat,lng,address) values('"+venue+"','G01 Sfax venue',34.74,10.76,'Real fixture venue address')");
 const when=new Date(Date.now()+600000).toISOString(),end=new Date(Date.now()+7200000).toISOString();
 const payload={place_id:venue,title:'G01 group walk',description:'Real meetup',activity_category:'PHOTOGRAPHY',starts_at:when,expires_at:end,max_capacity:8};
 ok(await A.c.rpc('a01_publish_activity',{p_actor:A.id,p_id:aid,p_payload:payload}),'publish Activity');
 ok(await A.c.rpc('a01_publish_activity',{p_actor:A.id,p_id:sid,p_payload:{...payload,title:'G01 saved only'}}),'publish second Activity');
 ok(await A.c.rpc('e01_publish_event',{p_actor:A.id,p_id:eid,p_payload:{place_id:venue,title:'G01 official concert',description:'Actual program',category:'MUSIC',starts_at:when,ends_at:end,max_capacity:8,admission_kind:'free'}}),'publish Event');
 ok(await B.c.rpc('rpc_set_meetup_rsvp',{p_meetup_id:aid,p_actor:B.id,p_attending:true}),'join activity');
 ok(await B.c.rpc('a01_set_activity_saved',{p_actor:B.id,p_id:sid,p_saved:true}),'save only');
 ok(await B.c.rpc('e01_set_event_rsvp',{p_actor:B.id,p_id:eid,p_attending:true}),'event RSVP');
 ok(await C.c.rpc('e01_set_event_saved',{p_actor:C.id,p_id:eid,p_saved:true}),'saved Event only');
 browser=await chromium.launch({headless:true});
 async function open(who){
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await context.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
  const page=await context.newPage();await page.goto(app);
  await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password);},{email:who.email,password});
  await page.getByText(who.email.split('@')[0],{exact:true}).first().waitFor();
  return {context,page};
 }
 const host=await open(A),member=await open(B);
 const actRegion=p=>p.getByRole('region',{name:'Activities',exact:true});
 const eventRegion=p=>p.getByRole('region',{name:'Official Events',exact:true});
 const actCard=(p,title='G01 group walk')=>actRegion(p).getByRole('heading',{name:title,exact:true}).locator('xpath=../..');
 const eventCard=p=>eventRegion(p).getByRole('heading',{name:'G01 official concert',exact:true}).locator('xpath=../..');
 for(const p of [host.page,member.page]){await actRegion(p).getByRole('button',{name:'Upcoming Activities'}).click();}
 await actCard(member.page,'G01 saved only').waitFor();
 assert.equal(await actCard(member.page,'G01 saved only').getByRole('button',{name:'Group chat'}).count(),0);
 await actCard(host.page).getByRole('button',{name:'Group chat'}).click();
 await actCard(member.page).getByRole('button',{name:'Group chat'}).click();
 const activity=p=>p.getByRole('dialog',{name:'Activity group chat'});
 await activity(host.page).getByText('No messages yet.').waitFor();await activity(member.page).getByText('No messages yet.').waitFor();
 await activity(host.page).getByLabel('Message',{exact:true}).fill('Meet at the venue entrance');
 // Commit actually succeeds but first response is lost.
 await host.context.route('**/rest/v1/rpc/d14_send_gathering',async route=>{const response=await route.fetch();assert.ok(response.ok(),await response.text());await route.abort('failed');},{times:1});
 await activity(host.page).getByRole('button',{name:'Send message'}).click();
 await activity(member.page).getByText('Meet at the venue entrance',{exact:true}).waitFor({timeout:20000});
 await activity(host.page).getByText('Meet at the venue entrance',{exact:true}).waitFor({timeout:20000});
 assert.equal(sql("select count(*) from private.d14_gathering_messages where activity_id='"+aid+"'"),'1');
 await activity(member.page).getByLabel('Message',{exact:true}).fill('I am arriving');
 await activity(member.page).getByRole('button',{name:'Send message'}).click();
 await activity(host.page).getByText('I am arriving',{exact:true}).waitFor({timeout:20000});

 // More than one page: an actual Realtime signal refresh must retain the older page,
 // then a later moderation signal must remove even a message outside the newest fifty.
 sql("insert into private.d14_gathering_messages(id,activity_id,sender,sender_label,sender_profile_id,content,created_at) select gen_random_uuid(),'"+aid+"','"+A.id+"','g01host','usr_"+A.id+"','G01 history '||i,clock_timestamp()-make_interval(mins=>100-i) from generate_series(1,60) i");
 const memberChat=activity(member.page);
 await memberChat.getByText('G01 history 60',{exact:true}).waitFor({timeout:20000});
 assert.equal(await memberChat.getByText('G01 history 1',{exact:true}).count(),0);
 const historyLog=memberChat.getByRole('log'),loadEarlier=memberChat.getByRole('button',{name:'Load earlier messages'});
 await loadEarlier.scrollIntoViewIfNeeded();
 const scrollBefore=await historyLog.evaluate(el=>{const top=el.getBoundingClientRect().top;const first=Array.from(el.querySelectorAll('[data-gathering-message-id]')).find(row=>row.getBoundingClientRect().bottom>top);return {id:first.dataset.gatheringMessageId,offset:first.getBoundingClientRect().top-top};});
 await loadEarlier.click();
 await memberChat.getByText('G01 history 1',{exact:true}).waitFor();
 const scrollAfter=await historyLog.evaluate((el,id)=>Array.from(el.querySelectorAll('[data-gathering-message-id]')).find(row=>row.dataset.gatheringMessageId===id).getBoundingClientRect().top-el.getBoundingClientRect().top,scrollBefore.id);
 assert.ok(Math.abs(scrollAfter-scrollBefore.offset)<4,'loading earlier preserves scroll anchor');
 assert.equal(await memberChat.getByRole('log').locator('article').count(),62);
 await activity(host.page).getByLabel('Message',{exact:true}).fill('New arrival update');
 await activity(host.page).getByRole('button',{name:'Send message'}).click();
 await memberChat.getByText('New arrival update',{exact:true}).waitFor({timeout:20000});
 assert.equal(await memberChat.getByText('G01 history 1',{exact:true}).count(),1,'older loaded history retained on live refresh');
 assert.equal(await memberChat.getByRole('log').locator('article').count(),63);
 sql("update private.d14_gathering_messages set hidden_at=clock_timestamp() where activity_id='"+aid+"' and content='G01 history 2'");
 await eventually(async()=>await memberChat.getByText('G01 history 2',{exact:true}).count()===0,'moderated old history removed on signal');
 assert.equal(await memberChat.getByText('G01 history 1',{exact:true}).count(),1,'authorized older history still present');
 assert.equal(await memberChat.getByText('New arrival update',{exact:true}).count(),1);
 // Use a separate tab of the same signed-in browser to leave.
 const tab=await member.context.newPage();await tab.goto(app);
 // Wait for the persisted session/profile; Home remounts its account-scoped feeds on recovery.
 await tab.getByText('g01member',{exact:true}).first().waitFor();
 await actRegion(tab).getByRole('button',{name:'Upcoming Activities'}).click();
 await actCard(tab).getByRole('button',{name:'Leave',exact:true}).waitFor();await actCard(tab).getByRole('button',{name:'Leave',exact:true}).click();await actCard(tab).getByRole('button',{name:'Join',exact:true}).waitFor();
 await eventually(async()=>!(await activity(member.page).isVisible())||!(await activity(member.page).getByRole('button',{name:'Send message'}).isVisible()),'cross-tab access revoked');
 assert.ok((await B.c.rpc('d14_read_gathering',{p_actor:B.id,p_kind:'activity',p_id:aid})).error);
 await activity(host.page).getByRole('button',{name:'Close communication'}).click();
 if(await activity(member.page).isVisible())await activity(member.page).getByRole('button',{name:'Close communication'}).click();
 for(const p of [host.page,member.page]){await eventRegion(p).getByRole('button',{name:'Upcoming Events'}).click();await eventCard(p).getByRole('button',{name:'Announcements'}).click();}
 const announcement=p=>p.getByRole('dialog',{name:'Event announcements'});
 await announcement(member.page).getByText('Only the authorized organizer can post announcements.').waitFor();
 assert.equal(await announcement(member.page).getByRole('button',{name:'Post announcement'}).count(),0);
 await announcement(host.page).getByLabel('Announcement',{exact:true}).fill('Doors open on schedule');
 await announcement(host.page).getByRole('button',{name:'Post announcement'}).click();
 await announcement(member.page).getByText('Doors open on schedule',{exact:true}).waitFor({timeout:20000});
 assert.ok((await C.c.rpc('d14_read_gathering',{p_actor:C.id,p_kind:'event',p_id:eid})).error);
 assert.ok((await B.c.rpc('d14_send_gathering',{p_actor:B.id,p_kind:'event',p_id:eid,p_message_id:crypto.randomUUID(),p_content:'Not authorized'})).error);
 // A real account switch invalidates the open view even before profile recovery.
 await member.page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'});});
 await eventually(async()=>!(await announcement(member.page).isVisible())||!(await announcement(member.page).getByText('Doors open on schedule',{exact:true}).isVisible()),'old announcement hidden after logout');
 // Remove only this suite's synthetic public gatherings before existing regression suites run.
 await browser.close();browser=null;
 sql("delete from public.place_meetups where id in ('"+aid+"','"+sid+"'); delete from public.flash_events where id='"+eid+"';");
 console.log('G01 REAL BROWSER PASSED: same-host saved-only denial, cross-tab leave, live two-way Activity messages, preserved and reauthorized older history, lost acknowledgement and one stored message, organizer-only Event announcements, account isolation.');
}finally{await browser?.close();}
