import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
const api=process.env.API_URL, db=process.env.DB_URL;
assert.match(api,/^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
assert.match(db,/^postgresql:\/\/postgres:postgres@(127\.0\.0\.1|localhost):\d+\//);
function sql(query){return execFileSync('psql',[db,'-X','-qAt','-v','ON_ERROR_STOP=1','-c',query],{encoding:'utf8'}).trim()}
let browser;
try {
  sql("insert into public.city_pulses(id,city,region,country,active_pulses,metric_label,image_url,latitude,longitude) values('r09-city','R09 Fixture City','Sfax','Tunisia',474,'active pulses','https://example.test/city.jpg',34.74,10.76)");
  browser=await chromium.launch({headless:true});
  const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',geolocation:{latitude:34.74,longitude:10.76},permissions:['geolocation'],serviceWorkers:'block'});
  let legacyReads=0;
  await ctx.route('**/*',r=>{
    const u=new URL(r.request().url());
    if(/\/rest\/v1\/(flash_events|flash_event_rsvps)(?:$|\/)/.test(u.pathname)) legacyReads++;
    return ['localhost','127.0.0.1'].includes(u.hostname)?r.continue():r.abort();
  });
  const page=await ctx.newPage();await page.goto('http://127.0.0.1:3000');
  const suggest=page.getByRole('button',{name:'Suggest a Vibe',exact:true});
  await suggest.waitFor();assert.ok(await suggest.isEnabled());
  // E01 now supplies a genuine projection: verify unavailable remains different from empty on an actual network failure.
  const events=page.getByRole('region',{name:'Official Events'});
  await ctx.route('**/rest/v1/rpc/e01_list_events_page',route=>route.abort('failed'));
  await page.reload();await events.getByRole('alert').filter({hasText:'Events unavailable'}).waitFor();
  assert.equal(await events.getByText('Nothing is planned yet.',{exact:true}).count(),0);
  await ctx.unroute('**/rest/v1/rpc/e01_list_events_page');await events.getByRole('button',{name:'Retry',exact:true}).click();
  await events.getByRole('alert').filter({hasText:'Events unavailable'}).waitFor({state:'hidden'});
  await page.getByRole('heading',{name:'ACTIVITIES',exact:true}).waitFor();
  const pulse=page.locator('section[aria-label="Vibe Pulses"]');
  await pulse.getByText('R09 Fixture City',{exact:true}).waitFor();
  assert.match(await pulse.innerText(),/0 active users/);
  assert.doesNotMatch(await pulse.innerText(),/474/);
  const summary=await page.evaluate(async()=>{
    const {fetchCityPulses}=await import('/src/domains/d04_geo_presence/index.ts');
    return fetchCityPulses({lat:34.74,lng:10.76},Promise.resolve([]));
  });
  assert.equal(summary.source,'city_catalog');
  assert.equal(summary.cities.find(c=>c.id==='r09-city').activePulses,0);
  assert.equal(summary.totalLiveVibes,0);
  // Genuine zero is distinct from a failed aggregate. The catalog must never expose 474.
  await ctx.route('**/rest/v1/rpc/d04_pulse_summary',route=>route.abort('failed'));
  await pulse.getByRole('button',{name:'Refresh Pulse activity'}).click();
  await pulse.getByText('Activity data unavailable',{exact:true}).first().waitFor();
  assert.doesNotMatch(await pulse.innerText(),/474|0 active users/);
  await ctx.unroute('**/rest/v1/rpc/d04_pulse_summary');
  await pulse.getByRole('button',{name:'Refresh Pulse activity'}).click();
  await pulse.getByText('0 active users',{exact:true}).first().waitFor();
  await pulse.getByRole('button',{name:'Bookmark R09 Fixture City'}).click();
  await pulse.getByRole('button',{name:'View map: R09 Fixture City'}).click();
  await page.getByRole('button',{name:'Explore',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Explore',exact:true}).getAttribute('aria-current'),'page');
  await page.getByRole('button',{name:'Home',exact:true}).click();
  await suggest.waitFor();assert.equal(legacyReads,0,'no legacy D11 endpoint reads');
  // Remove only isolated fixtures; exercise the same D04 fallback with an already-fetched D05 projection.
  sql("delete from public.city_pulses where id='r09-city'");
  const fallback=await page.evaluate(async()=>{
    const {fetchCityPulses}=await import('/src/domains/d04_geo_presence/index.ts');
    return fetchCityPulses({lat:34.74,lng:10.76},Promise.resolve([{id:'fixture-place',title:'Sfax spot',address:'Sfax',lat:34.74,lng:10.76,checkins_count:777,rating:5,image_url:''}]));
  });
  assert.equal(fallback.source,'real_places_catalog');
  assert.equal(fallback.cities[0].type,'place');
  assert.equal(fallback.cities[0].activePulses,null);
  assert.equal(fallback.totalLiveVibes,null);
  assert.equal(fallback.cities[0].placeData.id,'fixture-place');
  const real=await page.evaluate(async()=>{const {fetchOfficialEvents}=await import('/src/domains/d11_events/index.ts');return fetchOfficialEvents(null,null);});
  assert.equal(real.status,'ready');assert.ok(Array.isArray(real.data));
  assert.equal(legacyReads,0);
  console.log('R09 REAL BROWSER PASSED: historical city count suppressed; real zero distinct from aggregate outage; honest D11 outage and recovery; canonical Pulse fallback, Activities and map navigation preserved.');
} finally {await browser?.close()}
