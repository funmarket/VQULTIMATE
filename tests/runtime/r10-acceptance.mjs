import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';
const api=process.env.API_URL,db=process.env.DB_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY;
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
const opts={auth:{persistSession:false,autoRefreshToken:false}};
const admin=createClient(api,service,opts);
const password='R10-isolated-only-791!';
function ok(r,label){assert.equal(r.error,null,label+': '+(r.error?.message||''));return r.data;}
function sql(q){return execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',q],{encoding:'utf8'}).trim();}
async function actor(handle){
 const email=handle+'@example.test';
 const user=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{handle,display_name:handle}}),'create fixture').user;
 const c=createClient(api,anon,opts);ok(await c.auth.signInWithPassword({email,password}),'sign in');
 ok(await c.rpc('rpc_confirm_adult',{p_birth_date:'1990-01-01'}),'adult fixture');
 return {id:user.id,email,c,profile:'usr_'+user.id};
}
let browser;
try{
 const A=await actor('r10alice'),B=await actor('r10bob'),venue='a1010000-0000-4000-8000-000000000070';
 sql("insert into public.places(id,name,lat,lng) values('"+venue+"','R10 Sfax venue',34.74,10.76)");
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await context.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 const page=await context.newPage();await page.goto('http://127.0.0.1:3000');
 await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password)},{email:A.email,password});
 const args={actor:A.id,profile:A.profile,venue};
 // Real selected image from canvas; the database commits, and the response is lost.
 await context.route('**/rest/v1/rpc/r10_finalize_media',async route=>{
  const response=await route.fetch();assert.ok(response.ok(),await response.text());await route.abort('failed');
 },{times:1});
 const created=await page.evaluate(async({profile,venue})=>{
  const {createPlaceMeetup}=await import('/src/domains/d10_activities/index.ts');
  const canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;canvas.getContext('2d').fillRect(0,0,4,4);
  return createPlaceMeetup({placeId:venue,hostUserId:profile,hostName:'r10alice',title:'R10 photo meetup',description:'',isLiveCheckin:true,photo_url:canvas.toDataURL('image/jpeg')});
 },args);
 assert.equal(created.success,true,created.error);assert.match(created.meetup.photo_url,/meetups\/r10\//);
 assert.equal(sql("select count(*) from public.place_meetups where title='R10 photo meetup'"),'1');
 assert.ok((await fetch(created.meetup.photo_url)).ok,'public photo accessible');
 await page.reload();
 const recovery=await page.evaluate(async({profile,venue})=>{const {recoverMeetupPublication}=await import('/src/domains/d10_activities/index.ts');return recoverMeetupPublication(profile,venue)},args);
 assert.equal(recovery.id,created.meetup.id,'reload recovers saved receipt');
 const guarded=sql("select path from private.r10_media_intents where id='"+created.meetup.id+"'");
 await A.c.storage.from('vibe-media').remove([guarded]);
 assert.equal(sql("select count(*) from storage.objects where name='"+guarded+"'"),'1','attached photo protected');
 // Private photo is attached by actual Guardian writer; never public.
 const guardian=await page.evaluate(async()=>{
  const {registerGuardian}=await import('/src/domains/d07_guardians/index.ts');
  const canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;
  const selfie=await new Promise(r=>canvas.toBlob(r,'image/jpeg'));
  return registerGuardian({guardianType:'local',city:'Sfax',bio:'R10 guardian fixture',linkedTrailIds:[],selfie});
 });
 assert.equal(guardian.city,'Sfax');
 const proof=sql("select private_storage_path from public.guardian_selfie_proofs where profile_id='"+A.profile+"'");
 assert.ok(proof);assert.ok((await A.c.storage.from('media').download(proof)).data);
 assert.ok((await B.c.storage.from('media').download(proof)).error);
 // Actual upload followed by definitive refusal across each owner. Storage compensation must complete.
 const failures=await page.evaluate(async({actor})=>{
  const {publishMediaIntent}=await import('/src/domains/d13_media/index.ts');
  const canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;
  const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg'));
  const result=[];
  for(const [domain,payload] of [['guardian',{profile_id:'missing',guardian_type:'local',city:'Sfax',bio:'test',linked_trail_ids:[]}],['meetup',{place_id:'missing',title:'refused',host_name:'test',description:'',starts_at:new Date().toISOString(),expires_at:new Date(Date.now()+600000).toISOString(),max_capacity:3}],['flash',{venue_name:'refused',title:'refused',description:'',vibe_type:'Flash Meetup',lat:100,lng:100,creator_name:'test',starts_at:new Date().toISOString(),expires_at:new Date(Date.now()+600000).toISOString(),entry_type:'Free',max_capacity:3}]]){
   try{await publishMediaIntent(actor,domain,'refusal',payload,blob);result.push(false)}catch{result.push(true)}
  }
  return result;
 },args);
 assert.deepEqual(failures,[true,true,true]);
 assert.equal(sql("select count(*) from private.r10_media_intents i join storage.objects o on o.name=i.path and o.bucket_id=i.bucket where i.actor='"+A.id+"' and i.state='cleaned'"),'0');
 assert.equal(sql("select count(*) from private.r10_media_intents where actor='"+A.id+"' and state='cleaned'"),'3');
 assert.equal(sql("select count(*) from public.guardian_selfie_proofs where private_storage_path='"+proof+"'"),'1');
 assert.equal(ok(await B.c.rpc('r10_media_status',{p_actor:B.id,p_id:created.meetup.id}),'nonowner status'),null);
 assert.ok((await B.c.rpc('r10_finalize_media',{p_actor:B.id,p_id:created.meetup.id,p_public_url:created.meetup.photo_url})).error);
 // A lost Storage acknowledgement recovers only the identical file.
 let uploadIntercepted=false;
 await context.route('**/storage/v1/object/vibe-media/vibe_flashes/r10/**',async route=>{
  if(route.request().method()!=='POST'||uploadIntercepted)return route.continue();
  uploadIntercepted=true;const response=await route.fetch();assert.ok(response.ok(),await response.text());await route.abort('failed');
 });
 const flash=await page.evaluate(async({profile,venue})=>{
  const {createVibeFlash}=await import('/src/domains/d18_challenges/index.ts');
  const canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;canvas.getContext('2d').fillRect(0,0,4,4);
  return createVibeFlash({creatorId:profile,creatorName:'r10alice',title:'R10 upload replay',description:'',placeId:venue,venueName:'R10 Sfax venue',lat:34.74,lng:10.76,photo_url:canvas.toDataURL('image/jpeg')});
 },args);
 assert.equal(flash.success,true,flash.error);assert.equal(uploadIntercepted,true);
 assert.equal(sql("select count(*) from public.vibe_flash_events where title='R10 upload replay'"),'1');
 assert.ok((await fetch(flash.flash.photo_url)).ok);
 // Cleanup can be retried after a Storage API failure, without losing the database claim.
 let removeBlocked=false;
 await context.route('**/storage/v1/object/media',async route=>{
  if(route.request().method()!=='DELETE'||removeBlocked)return route.continue();
  removeBlocked=true;await route.abort('failed');
 });
 const cancelled=await page.evaluate(async({actor})=>{
  const {publishMediaIntent,resumeMediaCleanup}=await import('/src/domains/d13_media/index.ts');
  const canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;
  const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg'));
  try{await publishMediaIntent(actor,'guardian','cleanup-retry',{profile_id:'missing',guardian_type:'local',city:'Sfax',bio:'test',linked_trail_ids:[]},blob)}catch{}
  await resumeMediaCleanup(actor);
  return true;
 },args);
 assert.equal(cancelled,true);assert.equal(removeBlocked,true);
 assert.equal(sql("select count(*) from private.r10_media_intents where actor='"+A.id+"' and state='cleaning'"),'0');
 // Existing Trail gallery still uses its original canonical owner and signed reads.
 sql("insert into public.vibe_trails(id,name,author_id,city) values('r10-trail','R10 Trail','"+A.profile+"','Sfax')");
 await page.evaluate(async()=>{
  const {uploadTrailPhotos}=await import('/src/domains/d06_trails/gallery.ts');
  const canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;
  const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg'));
  await uploadTrailPhotos('r10-trail',[new File([blob],'trail.jpg',{type:'image/jpeg'})]);
 });
 const trailPath=sql("select object_path from public.trail_media where trail_id='r10-trail'");
 assert.ok(trailPath);assert.ok((await B.c.storage.from('media').createSignedUrl(trailPath,60)).data?.signedUrl);
 // A real account switch cannot reuse the previous account's confirmed draft.
 await page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'})});
 await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password)},{email:B.email,password});
 const cross=await page.evaluate(async({actor,profile,venue})=>{
  const {recoverMeetupPublication}=await import('/src/domains/d10_activities/index.ts');
  try{return !(await recoverMeetupPublication(profile,venue))}catch{return true}
 },args);
 assert.equal(cross,true);
 assert.equal(sql("select count(*) from public.place_meetups where title='R10 photo meetup'"),'1');
 // Actual byte verification and actor-independent cleanup use real Storage and the
 // deployed-in-this-disposable-stack Edge Function. Same-length declared MIME is not enough.
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ1sAAAAASUVORK5CYII=','base64');
 const different=Buffer.from(image);different[different.length-1]^=1;
 const digest=b=>createHash('sha256').update(b).digest('hex');
 const p={place_id:venue,place_title:'R10 Sfax venue',title:'D13 unconfirmed bytes',description:'',starts_at:new Date().toISOString(),expires_at:new Date(Date.now()+600000).toISOString(),max_capacity:3};
 async function stage(expected){
  const id=randomUUID(),intent=ok(await A.c.rpc('r10_begin_media',{p_actor:A.id,p_id:id,p_domain:'meetup',p_payload:p,p_mime:'image/png',p_bytes:image.length,p_digest:expected}),'begin D13 intent');
  ok(await A.c.storage.from(intent.bucket).upload(intent.path,image,{contentType:'image/png',upsert:false}),'upload actual bytes');
  return intent;
 }
 const wrong=await stage(digest(different));
 const right=await stage(digest(image));
 assert.ok((await A.c.rpc('r10_finalize_media',{p_actor:A.id,p_id:wrong.id,p_public_url:A.c.storage.from(wrong.bucket).getPublicUrl(wrong.path).data.publicUrl})).error,'metadata-only finalization refused');
 assert.ok((await A.c.rpc('d13_attest_media',{p_actor:A.id,p_id:wrong.id,p_object_id:randomUUID(),p_digest:digest(different)})).error,'client attestation refused');
 assert.ok((await B.c.functions.invoke('d13-media',{body:{action:'verify',id:right.id}})).error,'nonowner verification refused');
 assert.equal(ok(await A.c.functions.invoke('d13-media',{body:{action:'verify',id:wrong.id}}),'byte mismatch result').verified,false);
 assert.equal(ok(await A.c.functions.invoke('d13-media',{body:{action:'verify',id:right.id}}),'byte attestation').verified,true);
 assert.equal(ok(await A.c.functions.invoke('d13-media',{body:{action:'verify',id:right.id}}),'attestation replay').verified,true);
 assert.ok((await A.c.storage.from(right.bucket).update(right.path,different,{contentType:'image/png'})).error,'verified object overwrite refused');
 const downloaded=ok(await A.c.storage.from(right.bucket).download(right.path),'download immutable object');
 assert.equal(digest(Buffer.from(await downloaded.arrayBuffer())),digest(image));
 assert.ok((await A.c.functions.invoke('d13-media',{body:{action:'cleanup'}})).error,'ordinary actor cleanup job refused');
 sql("update private.r10_media_intents set created_at=clock_timestamp()-interval '25 hours' where id='"+wrong.id+"'");
 const worker=ok(await admin.functions.invoke('d13-media',{body:{action:'cleanup'}}),'actor-independent cleanup');
 assert.ok(worker.cleaned>=1);
 assert.equal(sql("select state from private.r10_media_intents where id='"+wrong.id+"'"),'cleaned');
 assert.equal(sql("select count(*) from storage.objects where name='"+wrong.path+"'"),'0');
 assert.equal(sql("select count(*) from storage.objects where name='"+right.path+"'"),'1');
 assert.equal(sql("select count(*) from storage.objects where name='"+guarded+"'"),'1');
 console.log('D13 REAL STORAGE PASSED: matching MIME/size with wrong bytes refused, server-only exact attestation, overwrite refusal, session-independent cleanup and attached-image preservation.');
 console.log('R10 REAL BROWSER PASSED: saved-response recovery after reload, public photo, private Guardian proof, three failed publications compensated, attached image protected and nonowner refused.');
}finally{await browser?.close();}
