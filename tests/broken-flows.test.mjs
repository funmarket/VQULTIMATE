import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(p, 'utf8');

test('client calls only send arguments the server functions declare', () => {
  const sql = read('supabase/migrations/20261224120000_server_side_identity.sql')+'\n'+read('supabase/migrations/20261231040000_place_integrity.sql')+'\n'+read('supabase/migrations/20261231182000_gathering_venue_rsvp_integrity.sql');
  const files = ['d05_places/validations', 'd05_places/presenceVerifier', 'd05_places/promotions', 'd10_activities/api', 'd18_challenges/api'];
  let calls = 0;
  for (const file of files) {
    for (const [, fn, body] of read(`src/domains/${file}.ts`).matchAll(/rpc\('(\w+)',\s*\{\n([\s\S]*?)\n\s*\}\)/g)) {
      const declared=[...sql.matchAll(new RegExp(`create (?:or replace )?function public\\.${fn}\\(([^)]*)\\)`,'g'))];
      if(!declared.length)continue;
      calls++;
      const args=[...body.matchAll(/(p_\w+):/g)].map(x=>x[1]);
      assert.ok(declared.some(d=>args.every(arg=>new RegExp(`\\b${arg}\\b`) .test(d[1]))),`${fn} has no compatible signature for ${args.join(',')}`);
    }
  }
  assert.equal(calls, 5);
});

test('a balance that did not load is never replaced by an invented one', () => {
  for (const p of ['src/domains/d20_vq_ledger/api.ts', 'src/components/PurseTab.tsx', 'src/components/PromoteBusinessModal.tsx']) {
    assert.doesNotMatch(read(p), /available_balance: \d|\?\? 1000|(?:accountBalance|userBalance), \w+\] = useState[^(\n]*\((?!null)/, p);
  }
});

test('meetup and Vibe Flash writes only use columns the live tables have', () => {
  const sql = read('supabase/baseline/schema.sql');
  for (const [table, file] of [['place_meetups', 'd10_activities/api'], ['vibe_flash_events', 'd18_challenges/api']]) {
    const columns = sql.match(new RegExp(`create table public\\.${table} \\(([\\s\\S]*?)\\n\\);`))[1]
      .split('\n').map(line => line.trim().split(' ')[0]);
    const source = read(`src/domains/${file}.ts`);
    const payload = source.match(/const payload = \{\n([\s\S]*?)\n {4}\};/)[1];
    for (const [, key] of payload.matchAll(/^ {6}(\w+)[:,]/gm)) assert.ok(columns.includes(key), `${table} has no ${key}`);
    assert.match(source, new RegExp(`from\\('${table}'\\)\\s*\\.insert`), file);
  }
});
