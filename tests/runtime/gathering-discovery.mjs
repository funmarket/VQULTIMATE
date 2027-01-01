import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';
const api=process.env.API_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY,db=process.env.DB_URL,app='http://127.0.0.1:3000';
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
const opts={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(api,service,opts);
const password='Discovery-isolated-only-756!';
function ok(r,label){assert.equal(r.error,null,label+': '+(r.error?.message||''));return r.data;}
function sql(q){return execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',q],{encoding:'utf8'}).trim();}
async function eventually(fn,label){let error;for(let end=Date.now()+20000;Date.now()<end;){try{if(await fn())return;}catch(e){error=e.message;}await delay(250);}throw Error(label+' timed out '+(error||''));}
async function actor(handle){
 const email=handle+'@example.test',u=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{handle,display_name:handle}}),'create isolated actor').user;
 const c=createClient(api,anon,opts);ok(await c.auth.signInWithPassword({email,password}),'sign in');
 await eventually(async()=>!(await c.rpc('rpc_confirm_adult',{p_birth_date:'1990-01-01'})).error,'adult fixture');
 return {id:u.id,email,c};
}
const venue='c0df0000-0000-4000-8000-000000000010';
const aid='c0df0000-0000-4000-8001-000000000205',eid='c0df0000-0000-4000-8002-000000000205';
let browser;
try{
 const A=await actor('discoverhost'),B=await actor('discovermember');
 sql("update public.profiles set account_type='pro' where id='usr_"+A.id+"'; insert into public.places(id,name,lat,lng,address) values('"+venue+"','Discovery Sfax venue',34.74,10.76,'Real discovery fixture')");
 sql("begin;set local role authenticated;set local request.jwt.claim.sub='"+A.id+"';do $$ declare i int; id uuid; begin for i in 1..205 loop "+
 "id:=('c0df0000-0000-4000-8001-'||lpad(i::text,12,'0'))::uuid;perform public.a01_publish_activity(auth.uid(),id,jsonb_build_object('place_id','"+venue+"','title','Activity discovery '||i,'activity_category','SOCIAL','starts_at',now()+interval '2 hours','expires_at',now()+interval '3 hours','max_capacity',10));"+
 "id:=('c0df0000-0000-4000-8002-'||lpad(i::text,12,'0'))::uuid;perform public.e01_publish_event(auth.uid(),id,jsonb_build_object('place_id','"+venue+"','title','Event discovery '||i,'category','MUSIC','starts_at',now()+interval '2 hours','ends_at',now()+interval '3 hours','max_capacity',10,'admission_kind','free'));end loop;end $$;commit;");
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await context.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 const page=await context.newPage();await page.goto(app);
 const activities=page.getByRole('region',{name:'Activities',exact:true}),events=page.getByRole('region',{name:'Official Events',exact:true});
 await activities.getByRole('button',{name:'Upcoming Activities',exact:true}).click();
 await events.getByRole('button',{name:'Upcoming Events',exact:true}).click();
 await activities.getByRole('button',{name:'Load more activities'}).waitFor();
 await events.getByRole('button',{name:'Load more events'}).waitFor();
 await activities.getByRole('button',{name:'Load more activities'}).click();
 await events.getByRole('button',{name:'Load more events'}).click();
 // Exact ID outside both first pages, through the same browser domain APIs used by controllers.
 const res=await page.evaluate(async({venue,aid,eid})=>{
  const {fetchMeetupPage,fetchMeetupById}=await import('/src/domains/d10_activities/index.ts');
  const {fetchOfficialEventsPage,fetchOfficialEvent}=await import('/src/domains/d11_events/index.ts');
  async function walk(fetchPage){
   const ids=[];let cursor=null;
   do{const p=await fetchPage(cursor);if(p.rows.length>30)throw Error('Unbounded page');ids.push(...p.rows.map(r=>r.id));cursor=p.next;}while(cursor);
   return ids;
  }
  const [a,e,oneA,oneE]=await Promise.all([
   walk(cursor=>fetchMeetupPage({placeId:venue,phase:'upcoming',cursor,profileId:null})),
   walk(cursor=>fetchOfficialEventsPage({placeId:venue,phase:'upcoming',cursor,profileId:null})),
   fetchMeetupById(aid,null),fetchOfficialEvent(eid,null)
  ]);return {a,e,oneA,oneE};
 },{venue,aid,eid});
 assert.equal(res.a.length,205);assert.equal(new Set(res.a).size,205);assert.equal(res.a.at(-1),aid);
 assert.equal(res.e.length,205);assert.equal(new Set(res.e).size,205);assert.equal(res.e.at(-1),eid);
 assert.equal(res.oneA.id,aid);assert.deepEqual(res.oneA.attendee_ids,[]);assert.equal(res.oneA.is_attending,false);assert.equal(res.oneE.id,eid);assert.equal(res.oneE.is_attending,false);
 // A selected row opens through the authoritative exact-ID endpoint, not a cached list.
 const heading=events.getByRole('heading',{name:/Event discovery/}).first();
 await heading.waitFor();
 const title=await heading.innerText();
 await heading.getByRole('button').click();
 await page.getByRole('dialog',{name:title+' details'}).waitFor();
 await page.getByRole('button',{name:'Close event details'}).click();
 // Point projections include legitimate own attendance for the signed-in recipient.
 assert.equal(ok(await B.c.rpc('rpc_set_meetup_rsvp',{p_meetup_id:aid,p_actor:B.id,p_attending:true}),'join late-page Activity').success,true);
 assert.equal(ok(await B.c.rpc('e01_set_event_rsvp',{p_actor:B.id,p_id:eid,p_attending:true}),'RSVP late-page Event').success,true);
 await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password);},{email:B.email,password});
 await page.getByText('discovermember',{exact:true}).first().waitFor();
 const member=await page.evaluate(async({aid,eid,profile})=>{
  const {fetchMeetupById}=await import('/src/domains/d10_activities/index.ts');
  const {fetchOfficialEvent}=await import('/src/domains/d11_events/index.ts');return [await fetchMeetupById(aid,profile),await fetchOfficialEvent(eid,profile)];
 },{aid,eid,profile:'usr_'+B.id});
 assert.equal(member[0].is_attending,true);assert.equal(member[1].is_attending,true);
 ok(await B.c.rpc('rpc_set_block',{p_person:A.id,p_kind:'block',p_label:'discoveryhost'}),'block organizer');
 const hidden=await page.evaluate(async({aid,eid,profile})=>{
  const {fetchMeetupById}=await import('/src/domains/d10_activities/index.ts');
  const {fetchOfficialEvent}=await import('/src/domains/d11_events/index.ts');return [await fetchMeetupById(aid,profile),await fetchOfficialEvent(eid,profile)];
 },{aid,eid,profile:'usr_'+B.id});
 assert.deepEqual(hidden,[null,null]);
 console.log('GATHERING DISCOVERY REAL BROWSER PASSED: 205 same-time rows per domain, bounded keyset pages, exact-ID, guest/member and blocked reads.');
}finally{await browser?.close();}
