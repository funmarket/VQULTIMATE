import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const { transformSync } = require('esbuild');
const source = readFileSync(new URL('../supabase/functions/nearby-places/index.ts', import.meta.url), 'utf8');
const js = transformSync(source, { loader: 'ts', target: 'es2022', format: 'cjs' }).code;
const row = (id, name, category, lat, lng) => ({ id, name, category, lat, lng, image_url: null, description: null });
const entries = [row('1', 'Near cafe', 'Food', 0.002, 0), row('2', 'Far park', 'Spots', 1, 0), row('3', 'Gallery', 'Art', 0.01, 0), row('4', 'Not leisure', 'Bank', 0, 0)];
function fixture(rows, status = 200, env = {}) {
  let handler;
  const calls = [];
  const values = { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'public-anon', ...env };
  const Deno = { env: { get(key) { return values[key]; } }, serve(fn) { handler = fn; } };
  // Stands in for vq_places_page; its own behaviour is tested in tests/db/places_in_view.sql.
  const fetch = async (input, options) => {
    const url = new URL(String(input));
    const args = JSON.parse(options.body);
    calls.push({ url, headers: options.headers, args });
    if (status !== 200) return new Response('error', { status });
    return Response.json(rows.filter(r => !args.p_category || r.category === args.p_category)
      .map(r => ({ ...r, distance_meters: Math.round(Math.hypot(r.lat - args.p_lat, r.lng - args.p_lng) * 111000) }))
      .slice(0, args.p_limit));
  };
  runInNewContext(js, { Deno, fetch, Request, Response, URL, Set, Map, Date, Number, Math, String, console: { error() {} } });
  assert.equal(typeof handler, 'function');
  return { handler, calls };
}
function request(category = 'All', lat = 0, lng = 0, extra = {}, headers = {}) {
  return new Request('https://example.supabase.co/functions/v1/nearby-places', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ lat, lng, category, ...extra })
  });
}
test('nearest list asks the bounded database function without any radius', async () => {
  const { handler, calls } = fixture(entries.slice(0, 3));
  const response = await handler(request());
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.places.map(x => x.id), ['1', '3', '2']);
  assert.ok(data.places[2].distance_meters > 23000);
  assert.equal(data.places[0].title, 'Near cafe');
  assert.equal(data.places[0].image_url, '');
  assert.equal(data.source, 'community_places');
  assert.equal(data.truncated, false);
  assert.equal(calls[0].headers.apikey, 'public-anon');
  assert.equal(calls[0].url.pathname, '/rest/v1/rpc/vq_places_page');
  assert.equal(calls[0].args.p_min_lng, null);
});
test('category and visible area are passed to the database', async () => {
  const { handler, calls } = fixture(entries);
  const response = await handler(request('Food', 0, 0, { bounds: { minLng: -1, minLat: -2, maxLng: 3, maxLat: 4 } }));
  assert.deepEqual((await response.json()).places.map(x => x.id), ['1']);
  assert.deepEqual([calls[0].args.p_category, calls[0].args.p_min_lng, calls[0].args.p_max_lat], ['Food', -1, 4]);
});
test('a response never carries more than 200 places and says when more exist', async () => {
  const rows = Array.from({ length: 500 }, (_, i) => row(String(i + 1), 'Venue', 'Spots', 0.001 * i, 0));
  const { handler } = fixture(rows);
  const data = await (await handler(request())).json();
  assert.equal(data.places.length, 200);
  assert.equal(data.truncated, true);
});
test('bad bounds are rejected before data fetch', async () => {
  const { handler, calls } = fixture(entries);
  const result = await handler(request('All', 0, 0, { bounds: { minLng: 0, minLat: 5, maxLng: 1, maxLat: 4 } }));
  assert.equal(result.status, 400);
  assert.equal(calls.length, 0);
});
test('one client is rate limited', async () => {
  const { handler } = fixture(entries);
  const from = { 'x-forwarded-for': '203.0.113.7' };
  let status = 0;
  for (let i = 0; i < 121; i += 1) status = (await handler(request('All', 0, 0, {}, from))).status;
  assert.equal(status, 429);
  assert.equal((await handler(request('All', 0, 0, {}, { 'x-forwarded-for': '203.0.113.8' }))).status, 200);
});
test('configured origins are the only ones a browser may use', async () => {
  const { handler } = fixture(entries, 200, { ALLOWED_ORIGINS: 'https://app.example' });
  const ok = await handler(request('All', 0, 0, {}, { origin: 'https://app.example' }));
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://app.example');
  const other = await handler(request('All', 0, 0, {}, { origin: 'https://other.example' }));
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});
test('provider errors are surfaced, not represented as empty successful search', async () => {
  const { handler } = fixture(entries, 503);
  const result = await handler(request());
  assert.equal(result.status, 500);
  const data = await result.json();
  assert.match(data.error, /503/);
});
test('invalid coordinates are rejected before data fetch', async () => {
  const { handler, calls } = fixture(entries);
  const result = await handler(request('All', 99, 0));
  assert.equal(result.status, 400);
  assert.equal(calls.length, 0);
});
