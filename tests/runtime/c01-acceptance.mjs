import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';
const api=process.env.API_URL,anon=process.env.ANON_KEY,service=process.env.SERVICE_ROLE_KEY,app='http://127.0.0.1:3000';
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const opts={auth:{persistSession:false,autoRefreshToken:false}},admin=createClient(api,service,opts),password='C01-isolated-only-735!';
function ok(r,label){assert.equal(r.error,null,label+': '+(r.error?.message||''));return r.data}
async function actor(handle){
 const email=handle+'@example.test',u=ok(await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{handle,display_name:handle}}),'fixture').user;
 const c=createClient(api,anon,opts);ok(await c.auth.signInWithPassword({email,password}),'sign in');ok(await c.rpc('rpc_confirm_adult',{p_birth_date:'1990-01-01'}),'adult');return {id:u.id,email,c};
}
const A=await actor('c01browserowner'),B=await actor('c01browserjoiner');
const browser=await chromium.launch({headless:true});
let page;
try{
 const ctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
 await ctx.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
 page=await ctx.newPage();await page.goto(app);
 const nav=name=>page.locator('nav').getByRole('button',{name,exact:true});
 const circles=async()=>{await nav(/circles/i).click();await page.getByRole('heading',{name:'Circles & Communities',exact:true}).waitFor()};
 async function signin(who){await page.evaluate(async({email,password})=>{const {signInWithEmail}=await import('/src/domains/d01_auth/api.ts');await signInWithEmail(email,password)},{email:who.email,password});}
 const signout=()=>page.evaluate(async()=>{const {supabase}=await import('/src/lib/supabase.ts');await supabase.auth.signOut({scope:'local'})});
 assert.equal(await page.locator('nav button').count(),5);
 await circles();await page.getByRole('button',{name:'Create',exact:true}).click();
 const prompt=page.getByRole('dialog',{name:'Join in with a free account',exact:true});await prompt.waitFor();await prompt.getByRole('button',{name:'Keep browsing',exact:true}).click();
 await signin(A);await nav(/home/i).click();await circles();
 await page.getByRole('heading',{name:'Circles & Communities',exact:true}).waitFor();
 await page.getByRole('button',{name:'Create',exact:true}).click();
 await page.getByRole('heading',{name:'Create a community'}).waitFor();
 await page.getByLabel('Name',{exact:true}).fill('C01 weekend hikers');
 await page.getByLabel(/Unique @handle/).fill('c01_weekend_hikers');
 await page.getByLabel('Mission',{exact:true}).fill('Walk together and explore the coastal trails.');
 await page.getByRole('radio',{name:/private/i}).check();
 let captured=0;
 await ctx.route('**/rest/v1/rpc/c01_create',async route=>{const r=await route.fetch();assert.ok(r.ok(),await r.text());captured++;await route.abort('failed')},{times:1});
 await page.getByRole('button',{name:'Create Community',exact:true}).click();
 await page.getByRole('alert').first().waitFor();
 assert.equal(captured,1);
 await page.reload();await circles();await page.getByRole('button',{name:'Create',exact:true}).click();
 await page.getByRole('heading',{name:'Create a community'}).waitFor();
 assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),'C01 weekend hikers');
 await page.getByRole('button',{name:'Create Community',exact:true}).click();
 await page.getByRole('heading',{name:'C01 weekend hikers',exact:true}).waitFor();
 const list=ok(await A.c.rpc('c01_list',{p_actor:A.id,p_mine:true,p_query:'c01_weekend_hikers',p_city:'',p_category:'',p_theme:'',p_after:null}),'own directory');
 assert.equal(list.length,1);const g=list[0];assert.equal(g.role,'owner');assert.equal(g.member_count,1);assert.equal(g.privacy,'private');
 await signout();await page.getByRole('heading',{name:'Circles & Communities',exact:true}).waitFor();
 await signin(B);await nav(/home/i).click();await circles();await page.getByRole('heading',{name:'Circles & Communities',exact:true}).waitFor();
 const browse=page.getByRole('button',{name:/Discover worldwide/});if(await browse.isVisible())await browse.click();
 await page.getByRole('button',{name:/C01 weekend hikers/}).waitFor();await page.getByRole('button',{name:/C01 weekend hikers/}).click();
 await page.getByRole('heading',{name:'C01 weekend hikers',exact:true}).waitFor();
 await page.getByRole('button',{name:'Request membership',exact:true}).click();await page.getByText('Request pending',{exact:true}).waitFor();
 await page.getByRole('button',{name:/^members$/i}).click();await page.getByText('Join this community to see its members.',{exact:true}).waitFor();
 const req=ok(await A.c.rpc('c01_roster',{p_actor:A.id,p_id:g.id,p_status:'pending',p_after:null}),'owner request');
 assert.equal(req.length,1);ok(await A.c.rpc('c01_manage',{p_actor:A.id,p_id:g.id,p_action:'approve',p_target:req[0].ref}),'approve');
 await page.getByRole('button',{name:'Refresh',exact:true}).click();await page.getByRole('button',{name:'Leave community',exact:true}).waitFor();
 await page.getByRole('button',{name:/^members$/i}).click();await page.getByText('@c01browserowner',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Leave community',exact:true}).click();await page.getByRole('button',{name:'Confirm leave',exact:true}).click();await page.getByRole('button',{name:'Request membership',exact:true}).waitFor();
 assert.equal(ok(await B.c.rpc('c01_detail',{p_actor:B.id,p_id:g.id}),'left state').membership,'left');
 await nav(/share/i).click();await page.getByRole('heading',{name:'Create & contribute',exact:true}).waitFor();await page.getByRole('heading',{name:'Connect',exact:true}).waitFor();
 await page.getByRole('button',{name:/Circles & Communities/}).click();await page.getByRole('heading',{name:'Circles & Communities',exact:true}).waitFor();
 for(const width of [320,390,430]){await page.setViewportSize({width,height:844});assert.equal(await page.locator('nav button').count(),5);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 console.log('C01 isolated real creation, account switch, private request/approval, roster, leave, Share and five-tab navigation passed');
}catch(error){if(page)console.error('C01 synthetic acceptance screen:',(await page.locator('main').innerText().catch(()=>'' )).slice(0,2000));throw error;}finally{await browser.close()}
