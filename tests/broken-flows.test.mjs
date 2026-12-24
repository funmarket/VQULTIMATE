import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');

test('client calls only send arguments the server functions declare', () => {
  const sql = read('supabase/migrations/20261224120000_server_side_identity.sql');
  const files = ['d03_vibe_orbit/validations', 'd03_vibe_orbit/presenceVerifier', 'd03_vibe_orbit/promotions', 'd12_meetups/api', 'd13_vibe_flash/api'];
  let calls = 0;
  for (const file of files) {
    for (const [, fn, body] of read(`src/domains/${file}.ts`).matchAll(/rpc\('(\w+)', \{([\s\S]*?)\n\s*\}\)/g)) {
      const declared = sql.match(new RegExp(`create function public\\.${fn}\\(([^)]*)\\)`));
      if (!declared) continue;
      calls++;
      for (const [, arg] of body.matchAll(/(p_\w+):/g)) assert.match(declared[1], new RegExp(`\\b${arg}\\b`), `${fn} has no ${arg}`);
    }
  }
  assert.equal(calls, 5);
});

test('a balance that did not load is never replaced by an invented one', () => {
  for (const p of ['src/domains/d06_purse/api.ts', 'src/components/PurseTab.tsx', 'src/components/PromoteBusinessModal.tsx']) {
    assert.doesNotMatch(read(p), /available_balance: \d|\?\? 1000|[Bb]alance[^\n]*useState<[^>]*>\(\d|setUserBalance\] = useState[^\n]*\b1000\b/, p);
  }
});
