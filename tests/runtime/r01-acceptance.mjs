import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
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
const clients=[];
const pass='R01-isolated-only-783!';
// Real pixel bytes, stored as PNG. Legacy object names reflect the historical uploader.
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAFElEQVR4nGOUm5bCgBsw4ZEbwdIAXfsBLO+kSf8AAAAASUVORK5CYII=','base64');
const photo=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAKAAoDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDLooorM+NP/9k=','base64');
const legacyShare='drift_uploads/photo_123_share.jpg', legacyDrift='drift_uploads/photo_123_drift.jpg';
const urlFor=path=>'https://fixture.invalid/storage/v1/object/public/drift_media/'+path;
function ok(result,label) { assert.equal(result.error,null,label+': '+(result.error?.message??'')); return result.data; }
function sql(query) { return execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',query],{encoding:'utf8'}).trim(); }
function migrate(name) { return execFileSync('psql',[db,'-X','-q','-v','ON_ERROR_STOP=1','-f','supabase/migrations/'+name],{encoding:'utf8',stdio:['ignore','pipe','pipe']}); }
async function eventually(action,label,ms=20000) {
  const end=Date.now()+ms; let last;
  while(Date.now()<end) { try {const value=await action(); if(value) return value;}catch(e){last=e.message;} await delay(300); }
  throw Error(label+' timed out'+(last?': '+last:''));
}
async function actor(name) {
  const email=name+'@example.test';
  const u=ok(await admin.auth.admin.createUser({email,password:pass,email_confirm:true,user_metadata:{handle:name,display_name:name}}),'create '+name).user;
  const c=createClient(api,anon,opts); clients.push(c);
  const session=ok(await c.auth.signInWithPassword({email,password:pass}),'auth '+name);
  assert.equal(session.user.id,u.id);
  await eventually(async()=> {const x=await c.rpc('rpc_confirm_adult',{p_birth_date:'1990-01-01'}); if(x.error) {lastError=x.error.message;return false;} return true;},'adult '+name);
  return {c,id:u.id,profile:'usr_'+u.id,email};
}
let lastError='';
async function write(a,action,data) {return ok(await a.c.rpc('rpc_drift_write',{p_action:action,p_data:{expected_actor:a.profile,...data}}),action);}
async function read(a,kind,room=null,thread=null) {return ok(await a.c.rpc('rpc_drift_read',{p_kind:kind,p_room:room,p_thread:thread}),kind);}
async function signer(c,body) {return ok(await c.functions.invoke('drift-media',{body}), 'edge sign').urls;}
function localSigned(value) {
  const u=new URL(value);
  assert.ok(['127.0.0.1','localhost','kong','supabase_kong_'+process.env.LOCAL_PROJECT_ID].includes(u.hostname)||u.hostname.startsWith('supabase_kong_'),'nonlocal signed host');
  assert.match(u.pathname,/^\/storage\/v1\/object\/sign\//);
  return api+u.pathname+u.search;
}
async function bytes(url,expected,label) {const res=await fetch(url); assert.ok(res.ok,label+' status '+res.status); assert.deepEqual(Buffer.from(await res.arrayBuffer()),expected,label);}
async function denied(url,label) {const res=await fetch(url,{cache:'no-store'});assert.ok(!res.ok,label+' unexpectedly '+res.status);}
async function join(a,room,handle) {ok(await a.c.from('drift_aliases').insert({room_id:room,user_id:a.profile,handle}),'alias');}
function watch(c,table,filter) {
  const events=[], systems=[]; const ch=c.channel('r01-'+randomUUID());
  ch.on('system',{},p=>{systems.push(p); console.log('Realtime system',JSON.stringify(p));});
  for(const event of ['INSERT','UPDATE','DELETE']) ch.on('postgres_changes',{event,schema:'public',table,...(filter?{filter}:{})},p=>events.push(p));
  const ready=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Realtime subscribe timeout '+table)),20000);ch.subscribe((state,error)=>{if(state==='SUBSCRIBED'){clearTimeout(timer);resolve();}else if(state==='CHANNEL_ERROR'||state==='TIMED_OUT'){clearTimeout(timer);reject(Error('Realtime '+table+' '+state+' '+(error?.message??'')));}});});
  return {events,ch,ready,systems};
}
let browser;
try {
  await eventually(async()=>!(await guest.from('vibe_posts').select('id').limit(1)).error,'PostgREST baseline schema');
  const A=await actor('r01alice'), B=await actor('r01bob'), C=await actor('r01charlie');
  // No production data: fixtures are created via real GoTrue, PostgREST and Storage.
  sql("insert into public.drift_rooms(id,name,description,color) values ('chill','Chill Vibes','isolated fixture','teal'),('sweat','Sweat Vibes','isolated fixture','red')");
  for(const [a,handle] of [[A,'@r01alice'],[B,'@r01bob'],[C,'@r01charlie']]) {await join(a,'chill',handle);await join(a,'sweat',handle+'2');}
  for(const path of [legacyShare,legacyDrift]) ok(await A.c.storage.from('drift_media').upload(path,photo,{contentType:'image/jpeg',cacheControl:'0'}),'legacy upload');
  const publicDrift=api+'/storage/v1/object/public/drift_media/'+legacyDrift, publicShare=api+'/storage/v1/object/public/drift_media/'+legacyShare;
  await bytes(publicDrift,photo,'before cutover raw Drift');
  await bytes(publicShare,photo,'before cutover raw Share');
  ok(await A.c.from('vibe_posts').insert({id:'r01legacyshare',user_id:A.profile,username:'r01alice',caption:'R01 legacy Share fixture',image_url:urlFor(legacyShare)}),'legacy Share');
  const old=ok(await A.c.from('drift_messages').insert({room_id:'chill',sender_user_id:A.profile,alias_handle:'@r01alice',content:'R01 legacy Drift fixture',media_url:urlFor(legacyDrift),media_type:'photo'}).select('id').single(),'legacy raw writer');
  const oldRead=ok(await B.c.from('drift_messages').select('sender_user_id').eq('id',old.id).single(),'legacy reader');assert.equal(oldRead.sender_user_id,A.profile);
  // Keep already-open legacy public AND private subscriptions alive across the cutover.
  const legacyThread=ok(await A.c.from('drift_private_threads').insert({room_id:'chill',user_1_id:A.profile,user_2_id:B.profile,alias_1_handle:'@r01alice',alias_2_handle:'@r01bob'}).select('id').single(),'legacy private thread');
  await B.c.realtime.setAuth(ok(await B.c.auth.getSession(),'legacy session').session.access_token);
  const oldPublic=watch(B.c,'drift_messages','room_id=eq.chill');
  const oldPrivate=watch(B.c,'drift_private_messages','thread_id=eq.'+legacyThread.id);
  await Promise.all([oldPublic.ready,oldPrivate.ready]);
  await eventually(()=>[oldPublic,oldPrivate].every(w=>w.systems.some(p=>p.status==='ok'&&p.extension==='postgres_changes')),'legacy actual CDC ready',12000);
  ok(await A.c.from('drift_messages').insert({room_id:'chill',sender_user_id:A.profile,alias_handle:'@r01alice',content:'R01 old public positive control'}),'old public control');
  ok(await A.c.from('drift_private_messages').insert({thread_id:legacyThread.id,sender_user_id:A.profile,sender_alias_handle:'@r01alice',content:'R01 old private positive control'}),'old private control');
  await eventually(()=>oldPublic.events.length&&oldPrivate.events.length,'old public and private subscriptions received baseline WAL');
  assert.ok(oldPublic.events.some(p=>p.new?.sender_user_id===A.profile));
  assert.ok(oldPrivate.events.some(p=>p.new?.sender_user_id===A.profile));
  oldPublic.events.length=0;oldPrivate.events.length=0;
  // Rehearse the real migration sequence on a populated provider-managed database.
  migrate('20261230230000_drift_private_lifecycle.sql');
  migrate('20261230231000_drift_anonymous_projection.sql');
  migrate('20261230232000_drift_private_media.sql');
  ok(await A.c.from('vibe_posts').insert({id:'r01ambiguous',user_id:A.profile,username:'r01alice',caption:'synthetic overlap',image_url:urlFor(legacyDrift)}),'ambiguous fixture');
  let refusal=false;
  try {migrate('20261230233000_drift_release_hardening.sql');} catch(e) {assert.match(String(e.stderr),/Ambiguous legacy Drift\/Share media ownership/);refusal=true;}
  assert.ok(refusal,'ambiguous migration unexpectedly succeeded');
  assert.equal(sql("select public from storage.buckets where id='drift_media'"),'t');
  await bytes(publicDrift,photo,'failed migration rolled back');
  ok(await A.c.from('vibe_posts').delete().eq('id','r01ambiguous'),'remove only synthetic overlap');
  migrate('20261230233000_drift_release_hardening.sql');
  sql("notify pgrst, 'reload schema'");
  await eventually(async()=>{const x=await B.c.rpc('rpc_drift_read',{p_kind:'messages',p_room:'chill'});return !x.error&&x.data?.some(m=>m.id===old.id);},'candidate RPC cache');
  assert.ok((await B.c.from('drift_messages').select('*')).error,'old direct read must fail closed');
  assert.ok((await A.c.from('drift_messages').insert({room_id:'chill',sender_user_id:A.profile,alias_handle:'@r01alice',content:'old writer'})).error,'old direct write must fail closed');
  assert.ok((await A.c.storage.from('drift_media').upload('drift_uploads/photo_124_old.jpg',photo,{contentType:'image/jpeg'})).error,'old upload must fail closed');
  await denied(publicDrift,'legacy public Drift after cutover'); await denied(publicShare,'legacy public Share after cutover');
  console.log('PASS cutover: populated real storage, rollback on overlap, old clients fail closed, original rows preserved');

  // Actual Edge Runtime and Storage endpoints, including public vs owner vs participant.
  const legacy=(await read(B,'messages','chill')).find(m=>m.id===old.id);
  assert.equal(legacy.media_url,'drift-legacy:'+legacyDrift);assert.match(legacy.sender_user_id,/^drift:/);
  let links=await signer(B.c,{legacyPaths:[legacyDrift,legacyShare]});assert.deepEqual(links.map(x=>x.path),[legacyDrift]);
  await bytes(localSigned(links[0].signedUrl),photo,'authorized legacy Drift');
  links=await signer(guest,{sharePaths:[legacyDrift,legacyShare]});assert.deepEqual(links.map(x=>x.path),[legacyShare]);
  await bytes(localSigned(links[0].signedUrl),photo,'authorized guest legacy Share');
  assert.ok((await guest.functions.invoke('drift-media',{body:{legacyPaths:[legacyDrift]}})).error,'anonymous Drift signer');
  assert.ok((await B.c.functions.invoke('drift-media',{body:{paths:['../secret']}})).error,'malformed path');
  const wrongOrigin=await fetch(api+'/functions/v1/drift-media',{method:'POST',headers:{apikey:anon,Authorization:'Bearer '+anon,'Content-Type':'application/json',Origin:'https://invalid.example'},body:JSON.stringify({sharePaths:[legacyShare]})});assert.equal(wrongOrigin.status,403);
  const newPath=randomUUID()+'.png';ok(await A.c.storage.from('drift-private-media').upload(newPath,pixel,{contentType:'image/png',cacheControl:'0'}),'private upload');
  await denied(api+'/storage/v1/object/public/drift-private-media/'+newPath,'private public bypass');
  assert.ok((await B.c.storage.from('drift-private-media').download(newPath)).error,'foreign direct read');
  assert.deepEqual(await signer(B.c,{paths:[newPath]}),[],'unattached media signer');
  assert.ok((await B.c.rpc('rpc_drift_write',{p_action:'message',p_data:{room_id:'chill',media_url:'drift-private:'+newPath,media_type:'photo'}})).error,'foreign attachment');
  const thread=ok(await B.c.rpc('rpc_open_drift_thread',{p_room_id:'chill',p_peer_id:legacy.sender_user_id,p_my_handle:'@r01bob',p_peer_handle:'@r01alice'}),'thread');
  const threadId=thread.id;
  const refA=legacy.sender_user_id;
  const failures=[];
  // Reused populated threads predate the new read-signal relation; establish a real candidate write before measuring its next revision.
  await write(A,'private_message',{thread_id:threadId,content:'R01 candidate private signal seed'});
  for(const a of [A,B,C]) {const session=ok(await a.c.auth.getSession(),'session').session;await a.c.realtime.setAuth(session.access_token);}
  const member=watch(B.c,'drift_read_signals','scope=eq.thread:'+threadId), outsider=watch(C.c,'drift_read_signals','scope=eq.thread:'+threadId), barrier=watch(C.c,'drift_read_signals','scope=eq.room:chill');
  const control=watch(B.c,'drift_read_signals');
  let privateWritten=false;
  const privateWrite=async()=>{await write(A,'private_message',{thread_id:threadId,content:'R01 private runtime secret',media_url:'drift-private:'+newPath,media_type:'photo'});privateWritten=true;};
  try {
    await Promise.all([member.ready,outsider.ready,barrier.ready,control.ready]);
    await eventually(()=>[member,outsider,barrier,control].every(w=>w.systems.some(p=>p.status==='ok'&&p.extension==='postgres_changes')),'Postgres Changes ready',12000);
    const currentSignal=ok(await B.c.from('drift_read_signals').select('revision').eq('scope','thread:'+threadId).single(),'member signal before WAL');
    await write(A,'message',{room_id:'chill',content:'R01 public WAL control'});
    await eventually(()=>barrier.events.length,'public WAL control');
    const beforeBarrier=barrier.events.length;
    await privateWrite();
    const changedSignal=ok(await B.c.from('drift_read_signals').select('revision').eq('scope','thread:'+threadId).single(),'member signal after WAL');
    assert.ok(Number(changedSignal.revision)>Number(currentSignal.revision),'private signal revision did not advance');
    await eventually(()=>member.events.length,'member WAL event');
    const signal=member.events.at(-1);assert.deepEqual(Object.keys(signal.new).sort(),['revision','scope']);assert.equal(signal.new.scope,'thread:'+threadId);assert.ok(!JSON.stringify(signal).includes(A.id));
    await write(A,'message',{room_id:'chill',content:'R01 WAL barrier'});
    await eventually(()=>barrier.events.length>beforeBarrier,'outsider public WAL barrier');
    assert.equal(outsider.events.length,0,'private event leaked to nonmember');
    assert.deepEqual(Object.keys(barrier.events.at(-1).new).sort(),['revision','scope']);
    assert.ok(!sql("select tablename from pg_publication_tables where pubname='supabase_realtime'").split('\n').some(t=>['drift_messages','drift_private_messages','drift_bottles','drift_room_presence','drift_reveal_requests','drift_message_reactions'].includes(t)));
    assert.equal(threadId,legacyThread.id,'eligible legacy thread was not preserved');
    for(const event of [...oldPublic.events,...oldPrivate.events]) {
      assert.ok(!JSON.stringify(event).includes(A.id)&&!JSON.stringify(event).includes(B.id),'legacy active subscription received protected identity after cutover');
    }
    await B.c.removeChannel(oldPublic.ch);await B.c.removeChannel(oldPrivate.ch);
    console.log('PASS old active subscriptions: positive controls, mixed-client cutover, no post-cutover identity disclosure');
    console.log('PASS Realtime: actual WAL delivery, identity-free payload, nonmember denied after public barrier');
  } catch(e) {
    failures.push('Realtime: '+e.message);console.error('FAIL Realtime',e.message);
    console.log('Realtime event counts',JSON.stringify([member,outsider,barrier,control].map(w=>w.events.length)));
    console.log('Realtime active subscriptions and slots',sql("select count(*) from realtime.subscription; select slot_name,active,plugin from pg_replication_slots;"));
  }
  if(!privateWritten)await privateWrite();
  links=await signer(B.c,{paths:[newPath]});assert.equal(links.length,1);const issued=localSigned(links[0].signedUrl);await bytes(issued,pixel,'participant signed bytes');
  assert.deepEqual(await signer(C.c,{paths:[newPath]}),[],'nonparticipant signer');
  assert.deepEqual(await read(C,'private_messages',null,threadId),[]);assert.deepEqual(ok(await C.c.from('drift_read_signals').select('*').eq('scope','thread:'+threadId),'nonmember signal read'),[]);
  console.log('PASS Storage + Edge: participant signed bytes, guest and nonmember denial, public and foreign bypass rejection');
  // Real browser, real app and real local HTTP/WAL. External endpoints are blocked.
  try {
  browser=await chromium.launch({headless:true});
  async function open(a) {
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
    await context.route('**/*',route=>{
      const u=new URL(route.request().url());
      if(u.hostname==='127.0.0.1'||u.hostname==='localhost')return route.continue();
      if(u.hostname==='kong'||u.hostname.startsWith('supabase_kong_'))return route.continue({url:api+u.pathname+u.search});
      return route.abort();
    });
    const page=await context.newPage();
    page.on('pageerror',e=>console.error('Browser page error',e.message));
    page.on('console',m=>{if(m.type()==='error')console.error('Browser console',m.text().slice(0,500));});
    await page.goto(app);
    await signIn(page,a);
    return {context,page};
  }
  async function signIn(page,a) {
    const accountReady=page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/rpc_my_account')&&r.ok(),{timeout:20000});
    await page.evaluate(async ({email,password,profile})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');const user=await signInWithEmail(email,password);if(user.id!==profile)throw Error('Unexpected authenticated profile');},{email:a.email,password:pass,profile:a.profile});
    await accountReady;
  }
  async function openVibe(page) {await page.getByRole('button',{name:'Vibe',exact:true}).click();await page.getByRole('tab',{name:'DRIFT',exact:true}).waitFor({timeout:20000});}
  async function room(page,a) {
    await page.getByRole('tab',{name:'DRIFT',exact:true}).click();
    await page.getByText('Chill Vibes',{exact:true}).click();
    const composer=page.getByPlaceholder('Message anonymously...'), alias=page.getByPlaceholder('e.g. @velvet_nomad');
    await composer.or(alias).first().waitFor({timeout:20000});
    if(await alias.isVisible()) {await alias.fill('@'+a.email.split('@')[0]);await page.getByRole('button',{name:'Apply Drift Identity'}).click();}
    await composer.waitFor({timeout:20000});
  }
  const av=await open(A), bv=await open(B);
  await openVibe(av.page);await openVibe(bv.page);
  await bv.page.getByText('R01 legacy Share fixture',{exact:true}).waitFor({timeout:20000});
  await eventually(()=>bv.page.getByAltText('Scene').first().evaluate(el=>el.complete&&el.naturalWidth>0),'browser legacy Share image');
  await room(av.page,A);await room(bv.page,B);
  await bv.page.getByText('R01 legacy Drift fixture',{exact:true}).waitFor({timeout:20000});
  await eventually(()=>bv.page.getByAltText('Drift snapshot').first().evaluate(el=>el.complete&&el.naturalWidth>0),'browser legacy Drift image');
  await av.page.getByPlaceholder('Message anonymously...').fill('R01 browser real message');
  await av.page.getByRole('button',{name:'Send',exact:true}).click();
  await bv.page.getByText('R01 browser real message',{exact:true}).waitFor({timeout:30000});
  await av.page.locator('input[type=file]').first().setInputFiles({name:'r01.png',mimeType:'image/png',buffer:pixel});
  await eventually(async()=>await bv.page.getByAltText('Drift snapshot').count()>=2,'browser photo received');
  await eventually(()=>bv.page.getByAltText('Drift snapshot').last().evaluate(el=>el.complete&&el.naturalWidth>0),'browser uploaded image loaded');
  // Existing private thread reopens via the real UI and carries its authorized history.
  await bv.page.getByTitle('Action for @r01alice').first().click();
  await bv.page.getByText('Send Private Drift',{exact:true}).click();
  await bv.page.getByText('R01 private runtime secret',{exact:true}).waitFor({timeout:20000});
  await bv.page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'});});
  await signIn(bv.page,C);
  await bv.page.getByText('R01 private runtime secret',{exact:true}).waitFor({state:'detached',timeout:20000});
  assert.equal(await bv.page.getByText('R01 private runtime secret',{exact:true}).count(),0);
  await room(bv.page,C);
  assert.equal(await bv.page.getByText('R01 private runtime secret',{exact:true}).count(),0);
  console.log('PASS browser: actual legacy Share and Drift images, two-account message/photo delivery, private view cleared on account switch');
  await av.context.close();await bv.context.close();
  } catch(e) {failures.push('Browser: '+e.message);console.error('FAIL Browser',e.message);for(const context of browser?.contexts()??[])for(const page of context.pages())console.error('Browser visible state', (await page.locator('body').innerText().catch(()=>'' )).slice(0,2000));}
  finally {await browser?.close();browser=undefined;}

  // Block and report behavior with actual HTTP signing. Already-issued links are bearer tokens until expiry.
  ok(await B.c.rpc('rpc_report',{p_type:'drift_message',p_id:old.id,p_reason:'spam',p_details:'synthetic acceptance'}),'report');
  ok(await B.c.rpc('rpc_set_block',{p_person:refA,p_kind:'block',p_label:'@r01alice'}),'block');
  assert.deepEqual(await signer(B.c,{paths:[newPath]}),[],'blocked renewed signer');
  assert.deepEqual(await signer(B.c,{legacyPaths:[legacyDrift]}),[],'blocked legacy signer');
  assert.deepEqual(await signer(B.c,{sharePaths:[legacyShare]}),[],'blocked Share signer');
  assert.ok((await A.c.rpc('rpc_drift_write',{p_action:'private_message',p_data:{thread_id:threadId,content:'blocked'}})).error,'blocked private write');
  // Wait for the actual issued token to expire, not a mocked clock or claim alone.
  const jwt=new URL(issued).searchParams.get('token');assert.ok(jwt);
  const exp=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url')).exp;assert.ok(Number.isFinite(exp));
  await eventually(async()=>{if(Date.now()<exp*1000+1000)return false;const res=await fetch(issued,{cache:'no-store'});return !res.ok;},'real signed URL expiry',75000);
  console.log('PASS Storage + Edge: bytes, direct denial, anonymous and nonmember refusals, block reauthorization and actual signed URL expiry');
  assert.deepEqual(failures,[],'Independent acceptance failures');
  console.log('R01 ISOLATED ACCEPTANCE PASSED');
} finally {
  await browser?.close();
  await Promise.allSettled(clients.map(c=>c.removeAllChannels()));
}
