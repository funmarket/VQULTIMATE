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
  const suggest=page.getByRole('button',{name:'Suggest Vibe unavailable'});
  await suggest.waitFor();assert.ok(await suggest.isDisabled());
  const create=page.getByRole('button',{name:'Create Event unavailable'});
  assert.ok(await create.isDisabled());
  await page.getByText('Events unavailable',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Upcoming Events',exact:true}).click();
  await page.getByText('Events unavailable',{exact:true}).waitFor();
  assert.equal(await page.getByText('Nothing is planned yet.',{exact:true}).count(),0);
  await page.getByRole('heading',{name:'ACTIVITIES',exact:true}).waitFor();
  const pulse=page.locator('section[aria-label="Vibe Pulses"]');
  await pulse.getByText('R09 Fixture City',{exact:true}).waitFor();
  assert.match(await pulse.innerText(),/Activity data unavailable/);
  assert.doesNotMatch(await pulse.innerText(),/474|0 total live vibes/);
  const summary=await page.evaluate(async()=>{
    const {fetchCityPulses}=await import('/src/domains/d04_geo_presence/index.ts');
    return fetchCityPulses({lat:34.74,lng:10.76},Promise.resolve([]));
  });
  assert.equal(summary.source,'city_catalog');
  assert.equal(summary.cities.find(c=>c.id==='r09-city').activePulses,null);
  assert.equal(summary.totalLiveVibes,null);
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
  const refused=await page.evaluate(async()=>{
    const {createFlashEvent,submitVibeSuggestion,fetchFlashEvents}=await import('/src/domains/d11_events/index.ts');
    return [await createFlashEvent({title:'Test',description:'Test',starts_at:'',ends_at:''}),await submitVibeSuggestion({title:'Test',description:'Test',category:'event'}),await fetchFlashEvents()];
  });
  assert.equal(refused[0].success,false);assert.equal(refused[1].success,false);assert.equal(refused[2].status,'unavailable');
  assert.equal(sql('select count(*) from public.flash_events'),'0');
  assert.equal(legacyReads,0);
  console.log('R09 REAL BROWSER PASSED: historical city count suppressed; unavailable D11 actions; canonical Pulse fallback, Activities and map navigation preserved.');
} finally {await browser?.close()}
