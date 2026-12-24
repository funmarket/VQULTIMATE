import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { transformSync } = createRequire(import.meta.url)('esbuild');
const code = transformSync(readFileSync(new URL('../src/lib/requests.ts', import.meta.url), 'utf8'), { loader: 'ts', format: 'esm' }).code;
const { shareRequest, forgetRequests, spreadOut } = await import('data:text/javascript,' + encodeURIComponent(code));

test('simultaneous callers share one request until it is forgotten', async () => {
  let calls = 0; const load = async () => ++calls;
  assert.deepEqual(await Promise.all([shareRequest('a:1', 1000, load), shareRequest('a:1', 1000, load)]), [1, 1]);
  forgetRequests('a:');
  assert.equal(await shareRequest('a:1', 1000, load), 2);
});
test('a failed request is retried, not remembered', async () => {
  await assert.rejects(shareRequest('b', 1000, async () => { throw new Error('offline'); }));
  assert.equal(await shareRequest('b', 1000, async () => 'ok'), 'ok');
});
test('a burst of events causes one refresh', async () => {
  let calls = 0; const refresh = spreadOut(() => { calls += 1; }, 5, 5);
  for (let i = 0; i < 50; i += 1) refresh.trigger();
  await new Promise(resolve => setTimeout(resolve, 40));
  assert.equal(calls, 1);
});
