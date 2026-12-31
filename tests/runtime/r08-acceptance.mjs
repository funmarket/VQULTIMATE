import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { chromium } from 'playwright';
const api=process.env.API_URL, db=process.env.DB_URL, anon=process.env.ANON_KEY, service=process.env.SERVICE_ROLE_KEY;
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
const opts={auth:{persistSession:false,autoRefreshToken:false}};
const admin=createClient(api,service,opts), guest=createClient(api,anon,opts);
const password='R08-isolated-only-784!';
function ok(r,label){assert.equal(r.error,null,label+': '+(r.error?.message??''));return r.data}
function sql(query){return execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',query],{encoding:'utf8'}).trim()}
async function eventually(fn,label,ms=20000){const end=Date.now()+ms;let last;while(Date.now()<end){try{if(await fn())return}catch(e){last=e.message}await delay(200)}throw Error(label+' timed out '+(last??''))}
async function actor(handle){const email=handle+'@example.test';
 const user=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{handle,display_name:handle,bio:'Original bio',city:'Sfax'}}),'actor').user;
 const c=createClient(api,anon,opts);ok(await c.auth.signInWithPassword({email,password}),'signed in');
 return {id:user.id,pid:'usr_'+user.id,email,c};}
let browser;
try{
 await eventually(async()=>!(await guest.from('profiles').select('id').limit(1)).error,'PostgREST ready');
 const A=await actor('r08alice'), B=await actor('r08bob');
 sql("create function public.r08_test_refuse() returns trigger language plpgsql as $$begin if new.telegram_handle='r08_refuse' then raise exception 'forced preference refusal' using errcode='23514';end if;return new;end$$;create trigger r08_test_refuse before update on public.profile_preferences for each row execute function public.r08_test_refuse();");
 browser=await chromium.launch({headless:true});const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 await ctx.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 const page=await ctx.newPage();await page.goto('http://127.0.0.1:3000');
 async function login(a){await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/index.ts');await signInWithEmail(email,password)},{email:a.email,password})}
 async function logout(){await page.evaluate(async()=>{const {signOutUser}=await import('/src/domains/d01_auth/index.ts');await signOutUser()})}
 const readPhoto=()=>sql("select coalesce(photo_url,'') from public.profiles where id='"+A.pid+"'");
 const count=()=>Number(sql("select count(*) from storage.objects where bucket_id='avatars' and name like '"+A.id+"/%'"));
 const edit=async(edits,avatar=false)=>page.evaluate(async({edits,avatar})=>{
  const {getCurrentUserProfile,updateExistingProfile}=await import('/src/domains/d01_auth/index.ts');
  const profile=await getCurrentUserProfile();
  if(avatar){const bytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/ncAAAAASUVORK5CYII='),c=>c.charCodeAt(0));edits.avatarFile=new File([bytes],'r08.png',{type:'image/png'});}
  try{return {ok:true,profile:await updateExistingProfile(profile,edits)}}catch(e){return {ok:false,message:e.message}}
 },{edits,avatar});
 await login(A);
 let result=await edit({displayName:'Alice saved',telegramHandle:'alice',contactMethod:'telegram',cozyDiaryMode:true},true);
 assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.profile.full_name,'Alice saved');assert.equal(result.profile.telegramHandle,'alice');
 const legacy=await A.c.from('profiles').update({display_name:'Legacy partial edit'}).eq('id',A.pid);
 assert.ok(legacy.error,'old split edit must be refused');
 const legacyAvatar=await A.c.from('profiles').update({photo_url:'https://example.test/legacy-photo'}).eq('id',A.pid);
 assert.ok(legacyAvatar.error,'old early attachment must be refused');
 const old=readPhoto(), before=count();assert.ok(old.includes('/avatars/'+A.id+'/'));assert.equal(before,1);
 result=await edit({displayName:'Must roll back',telegramHandle:'r08_refuse'},true);
 assert.equal(result.ok,false);assert.match(result.message,/forced preference refusal/);
 assert.equal(readPhoto(),old);assert.equal(sql("select display_name from public.profiles where id='"+A.pid+"'"),'Alice saved');
 await eventually(()=>count()===before,'definitive refusal removes only staged avatar');
 // Refusal at storage never changes old avatar.
 await ctx.route('**/storage/v1/object/avatars/**',r=>r.fulfill({status:400,contentType:'application/json',body:'{"message":"forced upload refusal"}'}),{times:1});
 result=await edit({displayName:'Upload refused'},true);assert.equal(result.ok,false);assert.equal(readPhoto(),old);
 // Lose the actual successful edit response, then read back authoritative values.
 await ctx.route('**/rest/v1/rpc/rpc_save_profile',async r=>{const response=await r.fetch();assert.ok(response.ok());await r.abort('failed')},{times:1});
 result=await edit({displayName:'Recovered Alice'},true);assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.profile.full_name,'Recovered Alice');assert.notEqual(readPhoto(),old);
 assert.equal(count(),before+1,'committed avatars are not deleted');
 // Actual selected upload is held after Storage success; switching accounts must not attach it.
 let release,seen;const held=new Promise(r=>release=r),reached=new Promise(r=>seen=r);
 await ctx.route('**/storage/v1/object/avatars/**',async r=>{const response=await r.fetch();assert.ok(response.ok());seen();await held;await r.fulfill({response})},{times:1});
 const last=readPhoto();const pending=edit({displayName:'Obsolete upload'},true);
 await Promise.race([reached,delay(20000).then(()=>{throw Error('upload did not reach Storage')})]);
 await logout();await login(B);release();assert.equal((await pending).ok,false);assert.equal(readPhoto(),last);
 assert.equal(sql("select display_name from public.profiles where id='"+B.pid+"'"),'r08bob');
 // Use actual rendered profile editor. Keep its committed response pending while switching.
 await logout();await login(A);
 await eventually(()=>count()===before+1,'original actor retries exact staged cleanup');
 await page.getByTitle('Profile Console & Settings').click();
 await page.getByRole('button',{name:'Edit Profile',exact:true}).click();
 const name=page.getByPlaceholder('e.g. Dr. Walter');await name.fill('Alice editor saved');
 let releaseSave,seenSave;const heldSave=new Promise(r=>releaseSave=r),reachedSave=new Promise(r=>seenSave=r);
 await ctx.route('**/rest/v1/rpc/rpc_save_profile',async r=>{const response=await r.fetch();assert.ok(response.ok());seenSave();await heldSave;await r.fulfill({response})},{times:1});
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await Promise.race([reachedSave,delay(20000).then(()=>{throw Error('save did not reach server')})]);
 await logout();await login(B);
 // Open/current panel remains on B; release A's obsolete result.
 releaseSave();
 await eventually(async()=>await page.getByPlaceholder('e.g. Dr. Walter').inputValue()==='r08bob','B editor current');
 assert.equal(sql("select display_name from public.profiles where id='"+A.pid+"'"),'Alice editor saved');
 // A committed current-account edit shows success during the existing feedback timer.
 // Switch accounts while that owned completion is pending; do not close the new panel.
 await page.getByPlaceholder('e.g. Dr. Walter').fill('Bob editor saved');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();
 await page.getByText('Your profile changes were saved.',{exact:true}).waitFor();
 await logout();await login(A);
 await eventually(async()=>await page.getByPlaceholder('e.g. Dr. Walter').inputValue()==='Alice editor saved','new editor after deferred completion');
 assert.equal(sql("select display_name from public.profiles where id='"+B.pid+"'"),'Bob editor saved');
 // Verify pending signup avatar survives until the verified owner signs in and attaches once.
 await logout();
 await page.evaluate(async(actor)=>{const {queuePendingProfileAvatar}=await import('/src/domains/d01_auth/profileAvatar.ts');
 const bytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j/ncAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
 await queuePendingProfileAvatar(actor,new File([bytes],'signup.png',{type:'image/png'}));},B.id);
 await login(B);
 await eventually(()=>sql("select photo_url from public.profiles where id='"+B.pid+"'").includes('/avatars/'+B.id+'/'),'verified signup pending avatar attached');
 const bCount=sql("select count(*) from storage.objects where bucket_id='avatars' and name like '"+B.id+"/%'");
 await page.evaluate(async()=>{const {getCurrentUserProfile}=await import('/src/domains/d01_auth/index.ts');await getCurrentUserProfile();});
 assert.equal(sql("select count(*) from storage.objects where bucket_id='avatars' and name like '"+B.id+"/%'"),bCount);
 // StrictMode real React effect lifecycle, test one standalone and one provider/guest path.
 await logout();
 const strict=await page.evaluate(async()=>{
  const ctxSource=await (await fetch('/src/contexts/UserContext.tsx')).text(), entry=await (await fetch('/src/main.tsx')).text();
  const reactUrl=ctxSource.match(/"([^"]*\/react\.js\?[^"]+)"/)?.[1],domUrl=entry.match(/"([^"]*\/react-dom_client\.js\?[^"]+)"/)?.[1];
  if(!reactUrl||!domUrl)throw Error('Could not resolve the actual Vite React imports');
  const reactModule=await import(reactUrl),domModule=await import(domUrl);const React=reactModule.default??reactModule,Dom=domModule.default??domModule;
  const {supabase}=await import('/src/lib/supabase.ts');const {UserProvider,useUser}=await import('/src/contexts/UserContext.tsx');
  let live=0;const orig=supabase.auth.onAuthStateChange.bind(supabase.auth);
  supabase.auth.onAuthStateChange=(cb)=>{const v=orig(cb);live++;const sub=v.data.subscription,unsub=sub.unsubscribe.bind(sub);sub.unsubscribe=()=>{live--;unsub()};return v};
  const results=[];
  try{
   for(const provider of [false,true]){
    const el=document.createElement('div');document.body.append(el);const root=Dom.createRoot(el);
    const Probe=()=>{const value=useUser();return React.createElement('span',null,value.loading?'loading':value.user?.id??'guest')};
    root.render(React.createElement(React.StrictMode,null,provider?React.createElement(UserProvider,null,React.createElement(Probe)):React.createElement(Probe)));
    const end=Date.now()+5000;while(Date.now()<end&&el.textContent!=='guest')await new Promise(r=>setTimeout(r,25));
    results.push([el.textContent,live]);root.unmount();el.remove();results.push(live);
   }
  }finally{supabase.auth.onAuthStateChange=orig;}
  return results;
 });
 assert.deepEqual(strict,[['guest',1],0,['guest',1],0]);
 console.log('R08 REAL BROWSER PASSED: atomic profile edit, real Storage rollback cleanup, lost response readback, pending upload/save account switch, and StrictMode subscription cleanup.');
} finally {await browser?.close()}
