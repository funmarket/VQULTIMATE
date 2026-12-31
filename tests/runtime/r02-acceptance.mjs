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
const password='R02-isolated-only-783!';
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
try{
  await eventually(async()=>!(await guest.from('profiles').select('id').limit(1)).error,'PostgREST schema ready');
  const A=await createActor('r02alice'), B=await createActor('r02bob'), C=await createActor('r02charlie');
  sql("insert into public.profiles(id,handle,display_name) values('r02_browser_legacy','r02legacy','Legacy explorer')");
  sql("insert into public.s00_test_identity_links(auth_user_id,legacy_profile_id,handle,cohort_id,source_refs) values ('"+B.id+"','r02_browser_legacy','r02legacy','test','[]')");
  sql("update public.vq_accounts set available_balance=case when user_id='"+A.id+"' then 50 when user_id='"+B.id+"' then 0 else 777 end where user_id in ('"+A.id+"','"+B.id+"','"+C.id+"')");
  await eventually(async()=>!(await A.c.rpc('rpc_vq_recipient',{p_actor:A.id,p_profile_id:'r02_browser_legacy'})).error,'R02 RPC cache ready');

  browser=await chromium.launch({headless:true});
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    return ['127.0.0.1','localhost'].includes(u.hostname)?route.continue():route.abort();
  });
  const page=await context.newPage();
  page.on('pageerror',error=>console.error('Browser page error',error.message));
  await page.goto(app);
  async function signIn(a){
    const ready=page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/rpc_my_account')&&r.ok(),{timeout:20000});
    await page.evaluate(async({email,password,profile})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');const u=await signInWithEmail(email,password);if(u.id!==profile)throw Error('Wrong browser account')},{email:a.email,password,profile:a.profile});
    await ready;
  }
  async function openPurse(){
    if(await page.getByText('Total VQ Token Balance',{exact:true}).isVisible())return;
    await page.getByTitle('Profile Console & Settings').click();
    await page.getByRole('button',{name:/^purse$/i}).click();
    await page.getByText('Total VQ Token Balance',{exact:true}).waitFor({timeout:20000});
  }
  await signIn(A);await openPurse();
  const balance=()=>page.locator('h1').filter({hasText:'VQ'}).innerText();
  await eventually(async()=>/^50\s*VQ$/.test(await balance()),'initial balance 50');

  const requests=[];let firstReceipt;
  await context.route('**/rest/v1/rpc/rpc_send_vq_intent',async route=>{
    if(route.request().method()!=='POST')return route.continue();
    const body=route.request().postDataJSON();
    requests.push(body);
    // The actual database commits; only the HTTP acknowledgement is discarded.
    const response=await route.fetch();
    assert.ok(response.ok(),'real transfer HTTP response');
    const data=await response.json();
    assert.ok(data.success,'real transfer success');
    if(requests.length===1){firstReceipt=data.receipt;await route.abort('failed');}
    else{assert.deepEqual(data.receipt,firstReceipt);await route.fulfill({response});}
  });
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await page.getByPlaceholder('e.g. tariq').fill('r02legacy');
  await page.getByRole('spinbutton').fill('50');
  await page.getByPlaceholder('Great exploration vibe!').fill('R02 browser private note');
  await page.getByRole('button',{name:'Review transfer'}).click();
  await page.getByRole('button',{name:'Confirm and send VQ'}).click();
  await page.getByRole('button',{name:'Retry transfer'}).waitFor({timeout:20000});
  assert.equal(requests.length,1);assert.match(requests[0].p_recipient_ref,/^[0-9a-f]{64}$/);
  assert.equal(requests[0].p_profile_id,'r02_browser_legacy');
  assert.equal(firstReceipt.recipient_ref,requests[0].p_recipient_ref);assert.ok(!('recipient_id' in firstReceipt));
  assert.equal(sql("select available_balance::int from public.vq_accounts where user_id='"+A.id+"'"),'0');
  assert.equal(sql("select available_balance::int from public.vq_accounts where user_id='"+B.id+"'"),'50');
  assert.equal(sql("select count(*) from public.vq_transactions where from_user_id='"+A.id+"'"),'1');

  // Real page reload with the same browser storage, a reassigned handle must not change the confirmed command.
  sql("update public.profiles set handle='r02legacy_old' where id='r02_browser_legacy'; update public.profiles set handle='r02legacy' where id='"+C.profile+"'");
  const reloadedAccount=page.waitForResponse(r=>r.url().includes('/rest/v1/rpc/rpc_my_account')&&r.ok(),{timeout:20000});
  await page.reload();await reloadedAccount;
  await openPurse();await eventually(async()=>/^0\s*VQ$/.test(await balance()),'zero balance after reload');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await page.getByRole('button',{name:'Retry transfer'}).click();
  await page.getByText('Transfer completed. Receipt:',{exact:false}).waitFor({timeout:20000});
  assert.equal(requests.length,2);assert.deepEqual(requests[1],requests[0]);
  assert.equal(sql("select count(*) from public.vq_transactions where from_user_id='"+A.id+"'"),'1');
  await page.getByRole('button',{name:'Done',exact:true}).click();
  await page.getByText('Transfer to @r02legacy: R02 browser private note',{exact:true}).waitFor({timeout:20000});
  await page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'})});
  await page.getByText('Sign in to view your transaction ledger.',{exact:true}).waitFor({timeout:20000});
  assert.equal(await page.getByText('Transfer to @r02legacy: R02 browser private note',{exact:true}).count(),0);
  assert.match(await balance(),/—/);
  await signIn(C);await openPurse();await eventually(async()=>/^777\s*VQ$/.test(await balance()),'other account wallet');
  assert.equal(await page.getByText('Transfer to @r02legacy: R02 browser private note',{exact:true}).count(),0);
  console.log('R02 REAL BROWSER PASSED: opaque legacy target, committed response lost, reload, same receipt at zero balance, exactly one debit/credit, account isolation');
} catch(error) {
  for(const context of browser?.contexts()??[])for(const page of context.pages())console.error('Isolated browser visible state',(await page.locator('body').innerText().catch(()=>'' )).slice(0,1800));
  throw error;
} finally {await browser?.close();}
