import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createClient} from '@supabase/supabase-js';
import {chromium} from 'playwright';
const api=process.env.API_URL, db=process.env.DB_URL, app='http://127.0.0.1:3000';
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
const admin=createClient(api,process.env.SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const sql=q=>execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',q],{encoding:'utf8'}).trim();
const result=await admin.auth.admin.createUser({email:'a11y-guide@example.test',password:'VQ-isolated-a11y-735!',email_confirm:true,user_metadata:{handle:'a11yguide',display_name:'Accessibility Guide'}});
assert.equal(result.error,null);
const profile=sql("select id from public.profiles where handle='a11yguide'");
assert.match(profile,/^(usr_)?[0-9a-f-]{36}$/);
sql("insert into public.guardian_profiles(profile_id,guardian_type,city,bio,selfie_captured_at) values('"+profile+"','local','Tunis','Synthetic QA guide',now())");
for(let i=1;i<=3;i++)sql("insert into public.vibe_trails(id,name,author_id,city,stops,total_stops,created_at) values('a11y-trail-"+i+"','Accessibility Trail "+i+"','"+profile+"','Tunis','[{\"id\":\"one\",\"name\":\"Fixture stop\",\"address\":\"Tunis\",\"durationMinutes\":60}]',1,now()+make_interval(secs=>"+i+"))");
let browser;
async function focusWithin(page,dialog){assert.ok(await dialog.evaluate(el=>el.contains(document.activeElement)),'focus remains in dialog')}
async function roundTrip(page,trigger,dialog){
  await trigger.focus();await page.keyboard.press('Enter');await dialog.waitFor();await focusWithin(page,dialog);
  // Both directions at the boundary, using real Tab input, not injected handlers.
  await page.keyboard.press('Shift+Tab');await focusWithin(page,dialog);
  await page.keyboard.press('Tab');await focusWithin(page,dialog);
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  assert.ok(await trigger.evaluate(el=>el===document.activeElement),'focus returns to original card');
  await page.keyboard.press('Space');await dialog.waitFor();await focusWithin(page,dialog);
  await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
  assert.ok(await trigger.evaluate(el=>el===document.activeElement),'Space activation also restores focus');
}
async function navigate(page,name){
  const button=page.getByRole('navigation').getByRole('button',{name,exact:true});
  await button.focus();
  // Existing scroll-hide navigation deliberately returns on keyboard focus.
  await page.waitForFunction(label=>{const b=[...document.querySelectorAll('nav button')].find(x=>x.textContent.trim()===label);if(!b)return false;const r=b.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1;},name);
  await page.keyboard.press('Enter');
}
async function layout(page){
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),'no page-level horizontal overflow');
  const nav=page.getByRole('navigation');
  assert.equal(await nav.getByRole('button').count(),4);
  assert.ok(await nav.evaluate(el=>Array.from(el.querySelectorAll('button')).every(b=>{const r=b.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1;})),'four nav controls fit');
}
try {
  browser=await chromium.launch({headless:true});
  for(const width of [320,390,430]){
    const ctx=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',reducedMotion:'reduce'});
    await ctx.route('**/*',r=>['localhost','127.0.0.1'].includes(new URL(r.request().url()).hostname)?r.continue():r.abort());
    const page=await ctx.newPage();await page.goto(app);
    const profileButton=page.getByRole('button',{name:'Profile Console & Settings'});
    for(const dark of [false,true]){
      await profileButton.focus();await page.keyboard.press('Enter');
      const settings=page.getByRole('dialog',{name:'Profile & Settings'});await settings.waitFor();
      const toggle=settings.getByRole('button',{name:'Dark mode'});
      const target=String(dark);if(await toggle.getAttribute('aria-pressed')!==target){await toggle.focus();await page.keyboard.press('Space');}
      await page.waitForFunction(x=>document.documentElement.classList.contains('dark')===x,dark);
      assert.equal(await toggle.getAttribute('aria-pressed'),target);
      await page.keyboard.press('Escape');await settings.waitFor({state:'hidden'});
      const trailRail=page.getByRole('group',{name:'Cultural trails and tours'});
      const trail=trailRail.getByRole('button',{name:'Explore trail: Accessibility Trail 1'});await trail.waitFor();
      await trailRail.focus();for(let i=0;i<3;i++) await page.keyboard.press('Tab');
      assert.ok(await trail.evaluate(el=>el===document.activeElement),'third, horizontally scrolled card reached by Tab');
      await roundTrip(page,trail,page.getByRole('dialog',{name:'Accessibility Trail 1',exact:true}));
      await trail.focus();await page.keyboard.press('Enter');
      const details=page.getByRole('dialog',{name:'Accessibility Trail 1',exact:true});await details.waitFor();
      const safety=details.getByRole('button',{name:'Report, mute or block'});await safety.focus();await page.keyboard.press('Enter');
      const sheet=page.getByRole('dialog').filter({has:page.getByRole('button',{name:'Close',exact:true})});await sheet.waitFor();await focusWithin(page,sheet);
      await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});await focusWithin(page,details);
      await page.keyboard.press('Escape');await details.waitFor({state:'hidden'});
      assert.ok(await trail.evaluate(el=>el===document.activeElement));
      const guide=page.getByRole('button',{name:/Inspect guardian:/}).first();
      const guideName=(await guide.getAttribute('aria-label')).slice('Inspect guardian: '.length);
      await roundTrip(page,guide,page.getByRole('dialog',{name:guideName,exact:true}));
      await layout(page);
      await navigate(page,'Explore');
      const categories=page.getByRole('group',{name:'Place categories'});
      const all=categories.getByRole('button',{name:'All',exact:true});await all.waitFor();
      const food=categories.getByRole('button',{name:'Food',exact:true});
      await all.focus();await page.keyboard.press('Tab');assert.ok(await food.evaluate(el=>document.activeElement===el));
      await page.keyboard.press('Enter');assert.equal(await food.getAttribute('aria-pressed'),'true');
      const sizes=await categories.getByRole('button').evaluateAll(nodes=>nodes.map(el=>{const b=el.getBoundingClientRect();return [b.width,b.height]}));
      assert.ok(sizes.every(([w,h])=>w>=24&&h>=24),JSON.stringify(sizes));
      await page.getByRole('button',{name:/Add a place Paste a link/}).click();
      await page.getByRole('tab',{name:'Link or name'}).waitFor();await layout(page);
      await navigate(page,'Vibe');
      const rail=page.getByRole('group',{name:'Community profiles'});await rail.waitFor();
      const person=rail.getByRole('button',{name:/View profile: /}).first();await person.waitFor();
      const personName=(await person.getAttribute('aria-label')).slice('View profile: '.length);
      await roundTrip(page,person,page.getByRole('dialog',{name:personName,exact:true}));
      const tabs=page.getByRole('tablist',{name:'Vibe sections'});
      const gossip=tabs.getByRole('tab',{name:'GOSSIP'});await gossip.focus();await page.keyboard.press('ArrowRight');
      const drift=tabs.getByRole('tab',{name:'DRIFT'});assert.equal(await drift.getAttribute('aria-selected'),'true');
      assert.ok(await drift.evaluate(el=>el===document.activeElement));await page.keyboard.press('Home');
      assert.equal(await gossip.getAttribute('aria-selected'),'true');await layout(page);
      await navigate(page,'Share');await page.getByRole('heading',{name:'Share Good Vibes'}).waitFor();await layout(page);
      await profileButton.click();await settings.getByRole('button',{name:'Purse',exact:true}).click();
      await page.getByText('VQ Genesis Wallet',{exact:true}).waitFor();await layout(page);
      await navigate(page,'Home');
      console.log('ACCESSIBILITY guest '+width+' '+(dark?'dark':'light')+' keyboard detail and navigation passed');
    }
    await ctx.close();
  }
} finally {await browser?.close();}
