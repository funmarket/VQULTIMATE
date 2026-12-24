// 200 people browsing at once, with k6 (https://k6.io, free). Reads only, never writes.
// k6 run -e TARGET=http://127.0.0.1:54321 -e ANON_KEY=... tests/load/browse.js
import http from 'k6/http';
import { check, sleep } from 'k6';

const TARGET = (__ENV.TARGET || '').replace(/\/$/, '');
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/;
if (!LOCAL.test(TARGET) && __ENV.STAGING !== TARGET) {
  throw new Error('Local targets only. For a staging project, also pass its address as STAGING. Never use the live project.');
}
// Each simulated person has an address of their own: the places function allows 120 requests a minute per address.
const headers = { apikey: __ENV.ANON_KEY, Authorization: `Bearer ${__ENV.ANON_KEY}`, 'Content-Type': 'application/json', 'X-Forwarded-For': `10.0.${__VU >> 8}.${__VU & 255}` };

export const options = {
  scenarios: { browse: { executor: 'ramping-vus', stages: [{ duration: '30s', target: 200 }, { duration: '2m', target: 200 }, { duration: '15s', target: 0 }] } },
  thresholds: { http_req_failed: ['rate<0.01'], http_req_duration: ['p(95)<800'], checks: ['rate>0.99'] },
};

const ok = response => check(response, { 'answered': r => r.status === 200 });

export default function () {
  const lat = 36.8 + (Math.random() - 0.5) * 0.1, lng = 10.18 + (Math.random() - 0.5) * 0.1;
  ok(http.get(`${TARGET}/rest/v1/vibe_posts?select=*&order=created_at.desc&limit=50`, { headers, tags: { name: 'posts' } }));
  sleep(1 + Math.random() * 3);
  ok(http.get(`${TARGET}/rest/v1/vibe_trails?select=*&order=created_at.desc&limit=50`, { headers, tags: { name: 'trails' } }));
  ok(http.post(`${TARGET}/functions/v1/nearby-places`, JSON.stringify({ lat, lng, radius: 5000 }), { headers, tags: { name: 'places' } }));
  sleep(2 + Math.random() * 5);
}
