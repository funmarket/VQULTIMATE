import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePlaceInput, resolvePlaceInput, getPlaceDetails, checkedSourceUrl } from '../server/placeService.mjs';

const json = value => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => value, text: async () => JSON.stringify(value) });
const redirect = to => ({ ok: false, status: 302, headers: { get: key => key === 'location' ? to : null } });
const osm = (id, name, lng, lat) => ({ geometry: { coordinates: [lng, lat] }, properties: { name, osm_type: 'N', osm_id: id, osm_value: 'cafe' } });
async function withFetch(handler, run) {
  const real = global.fetch; const asked = [];
  global.fetch = async (url, options) => { asked.push(String(url)); return handler(String(url), options); };
  try { return await run(asked); } finally { global.fetch = real; }
}

test('reads the links people really paste', () => {
  const phone = parsePlaceInput('https://maps.google.com/?q=Caf%C3%A9+des+D%C3%A9lices,+Rue+Sidi+Chabaane,+Sidi+Bou+Said+2026,+Tunisia&ftid=0x1:0x2');
  assert.equal(phone.title, 'Café des Délices');
  assert.equal(phone.address, 'Rue Sidi Chabaane, Sidi Bou Said 2026, Tunisia');
  assert.equal(parsePlaceInput('http://www.google.com.eg/maps/place/Zooba').title, 'Zooba');
  assert.equal(parsePlaceInput('maps.app.goo.gl/AbCdEf').short, true);
  const apple = parsePlaceInput('https://maps.apple.com/?ll=36.87,10.34&q=Dar%20Zarrouk');
  assert.deepEqual([apple.title, apple.coordinates], ['Dar Zarrouk', { lat: 36.87, lng: 10.34, source: 'place' }]);
  const dropped = parsePlaceInput("https://www.google.com/maps/place/36%C2%B052'12.0%22N+10%C2%B020'24.0%22E/@36.87,10.34,17z/data=!3d36.87!4d10.34");
  assert.deepEqual([dropped.title, dropped.locationOnly], ['', true]);
  assert.deepEqual(parsePlaceInput('36.8702, 10.3411').coordinates, { lat: 36.8702, lng: 10.3411, source: 'coordinate-query' });
});

test('look-alike hosts are still refused', () => {
  for (const url of ['https://google.evil.com/maps', 'https://maps.google.com.evil.io/', 'https://google.zip/maps', 'https://169.254.169.254/'])
    assert.throws(() => checkedSourceUrl(url), url);
});

test('a short link with a name and a pin is answered from the link, even with no map match', async () => {
  await withFetch(async url => {
    if (url === 'https://maps.app.goo.gl/pinned') return redirect('https://www.google.com/maps/place/El+Ali/@36.7,10.1,17z/data=!8m2!3d36.7985!4d10.1712');
    if (url.startsWith('https://photon')) return json({ features: [osm(5, 'El Ali', 10.9, 35.8)] });
    throw new Error(url);
  }, async asked => {
    const result = await resolvePlaceInput('https://maps.app.goo.gl/pinned');
    assert.deepEqual(result.linkPlace, { title: 'El Ali', address: '', lat: 36.7985, lng: 10.1712 });
    assert.deepEqual(result.candidates, [], 'the same name 120 km away is not this place');
    assert.equal(asked.length, 2, 'no page readers were needed');
  });
});

test('a place search outage does not lose a link that already names its place', async () => {
  await withFetch(async () => { throw new Error('down'); }, async () => {
    const result = await resolvePlaceInput('https://www.google.com/maps/place/Dar+El+Jeld/data=!3d36.7996!4d10.1686');
    assert.equal(result.linkPlace.title, 'Dar El Jeld');
  });
});

test('Google\'s cookie page does not hide the place', async () => {
  const real = 'https://www.google.com/maps/place/Le+Golfe/data=!3d36.885!4d10.33';
  await withFetch(async url => url.startsWith('https://maps.app') ? redirect(`https://consent.google.com/m?continue=${encodeURIComponent(real)}`) : json({ features: [] }), async () => {
    assert.equal((await resolvePlaceInput('https://maps.app.goo.gl/consent')).linkPlace.title, 'Le Golfe');
  });
});

test('page readers run together, so one slow reader does not hold up the answer', async () => {
  await withFetch(async (url, options) => {
    if (url.startsWith('https://share.google')) return redirect('https://www.google.com/share.google?q=TEnbwCmrCccmdLjR7');
    if (url.startsWith('https://www.google.com/share.google')) return new Response('');
    if (url.startsWith('https://api.microlink.io')) return json({ status: 'success', data: { title: 'Dar Zarrouk - Google Maps' } });
    if (url.startsWith('https://photon')) return json({ features: [osm(9, 'Dar Zarrouk', 10.34, 36.87)] });
    return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new Error('stopped'))));
  }, async () => {
    const started = Date.now();
    const result = await resolvePlaceInput('https://share.google/slowReader1');
    assert.equal(result.query, 'Dar Zarrouk');
    assert.ok(Date.now() - started < 3000);
  });
});

test('a building outline is read with one request and pinned in its middle', async () => {
  await withFetch(async () => json({ elements: [{ type: 'way', id: 44, nodes: [1, 2], tags: { name: 'Bardo' } },
    { type: 'node', id: 1, lat: 36, lon: 10 }, { type: 'node', id: 2, lat: 38, lon: 12 }] }), async asked => {
    const place = await getPlaceDetails({ type: 'way', id: '44' });
    assert.deepEqual([place.lat, place.lng, asked.length], [37, 11, 1]);
  });
});

test('a slow search does not hold up a link that already has its name and pin', async () => {
  await withFetch(() => new Promise(done => setTimeout(done, 5000, json({ features: [] }))), async () => {
    const started = Date.now();
    const result = await resolvePlaceInput('https://www.google.com/maps/place/Slow+Search+Cafe/data=!3d36.7!4d10.1');
    assert.equal(result.linkPlace.title, 'Slow Search Cafe');
    assert.ok(Date.now() - started < 4000);
  });
});

test('a large site gets its pin from the search', async () => {
  await withFetch(async url => url.includes('photon')
    ? json({ features: [{ geometry: { coordinates: [10.134, 36.809] }, properties: { name: 'Bardo Grounds', osm_type: 'R', osm_id: 77 } }] })
    : json({ elements: [{ type: 'relation', id: 77, tags: { name: 'Bardo Grounds' } }] }), async () => {
    const { directPlace } = await resolvePlaceInput('https://www.openstreetmap.org/relation/77');
    assert.deepEqual([directPlace.lat, directPlace.lng], [36.809, 10.134]);
  });
});

test('a dead short link names no place and is not sent to the page readers', async () => {
  await withFetch(async () => ({ ok: false, status: 404, headers: { get: () => null }, text: async () => '<title>Dynamic Link Not Found</title>' }), async asked => {
    const result = await resolvePlaceInput('https://maps.app.goo.gl/dead1');
    assert.deepEqual([result.needsName, result.candidates.length, asked.length], [true, 0, 1]);
  });
});

test('the title of an error page is never a place name', async () => {
  await withFetch(async url => {
    if (url.startsWith('https://maps.app')) throw new Error('blocked');
    if (url.includes('microlink')) return json({ status: 'success', data: { title: 'Dynamic Link Not Found' } });
    throw new Error('down');
  }, async () => assert.equal((await resolvePlaceInput('https://maps.app.goo.gl/dead2')).needsName, true));
});

test('the restaurant comes before the street named after it', async () => {
  const street = { geometry: { coordinates: [10.17, 36.7983] }, properties: { name: 'Dar El Jeld', osm_type: 'W', osm_id: 1, osm_key: 'highway', osm_value: 'pedestrian' } };
  await withFetch(async () => json({ features: [street, osm(2, 'دار الجلد Dar El Jeld', 10.1701, 36.7985)] }), async () => {
    const result = await resolvePlaceInput('https://maps.google.com/?q=Dar+El+Jeld,+5+Rue+Dar+El+Jeld,+Tunis+1006,+Tunisia');
    assert.equal(result.candidates[0].osmRef.id, '2');
  });
});

test('a share.google link is followed to the search address that names the place, with no helper service', async () => {
  const realFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    asked.push(new URL(url).hostname);
    const to = url.startsWith('https://share.google/') ? 'https://www.google.com/share.google?q=UE66zYjUvYiIaQWRg'
      : url.startsWith('https://www.google.com/share.google') ? 'https://www.google.com/search?kgmid=/g/11lgy1mk59&q=La_Granja_by_saf'
        : null;
    if (to) return new Response(null, { status: 302, headers: { location: to } });
    if (url.includes('photon.komoot.io')) return new Response('{"features":[]}', { headers: { 'content-type': 'application/json' } });
    return new Response('', { status: 500 });
  };
  try {
    const result = await resolvePlaceInput('https://share.google/UE66zYjUvYiIaQWRg');
    assert.equal(result.query, 'La Granja by saf');
    assert.equal(result.needsName, false);
    assert.equal(asked.some(host => /allorigins|microlink|jina|codetabs/.test(host)), false);
  } finally { globalThis.fetch = realFetch; }
});

test('a map search that fails does not lose the name the link gave', async () => {
  await withFetch(async url => {
    if (url.includes('photon')) throw new Error('down');
    return redirect('https://www.google.com/search?q=Cafe_Down');
  }, async () => {
    const result = await resolvePlaceInput('https://share.google/searchDown1');
    assert.equal(result.query, 'Cafe Down');
    assert.match(result.notice, /did not answer/);
  });
});
