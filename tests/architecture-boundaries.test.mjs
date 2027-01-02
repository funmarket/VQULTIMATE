// Keeps ownership clear as the app grows. The allow-lists may only get shorter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';

const files = globSync('src/**/*.{ts,tsx}').map(path => ({
  path: path.replaceAll('\\', '/'),
  source: readFileSync(path, 'utf8'),
}));
const domainOf = path => path.match(/^src\/domains\/([^/]+)\//)?.[1] ?? null;

// Reads across a boundary that exist today: "table reader".
const ALLOWED_READS = new Set([
  'profiles d01_auth', 'profiles d20_vq_ledger', 'profiles d07_guardians', 'profiles d06_trails',
  'vibe_trails d08_tours', 'vq_admin_assignments d06_trails',
]);
const PRIMARY_READER = { profiles: 'd02_profiles', vibe_trails: 'd06_trails', vq_admin_assignments: 'd01_auth' };
// Shared upload bucket; each domain has its own folder inside it.
const SHARED_BUCKETS = new Set(['media', 'vibe-media']);
// Live subscriptions still opened inside components.
const ALLOWED_CHANNELS = new Set(['CastBottleModal.tsx', 'DriftRoomView.tsx', 'PrivateDriftView.tsx', 'useDriftRoomMessages.ts']);

test('a domain is used only through its index.ts', () => {
  const broken = [];
  for (const { path, source } of files) {
    for (const [, target] of source.matchAll(/from '([^']+)'/g)) {
      const inside = target.match(/(?:domains\/|^\.\.\/)(d\d+_\w+)\/\w+/)?.[1];
      if (inside && inside !== domainOf(path)) broken.push(`${path} -> ${target}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('screens never read or write tables, files or server functions directly', () => {
  const broken = files
    .filter(({ path, source }) => !domainOf(path) && /supabase\s*\.(from|storage|rpc|functions)\b/.test(source))
    .map(({ path }) => path);
  assert.deepEqual(broken, []);
  const channels = files.filter(({ path, source }) => !domainOf(path) && /\.channel\(/.test(source))
    .map(({ path }) => path.split('/').at(-1)).filter(name => !ALLOWED_CHANNELS.has(name));
  assert.deepEqual(channels, []);
});

test('each table has one writing domain, and reads across domains are listed', () => {
  const writers = new Map();
  const users = new Map();
  for (const { path, source } of files) {
    const domain = domainOf(path);
    if (!domain) continue;
    for (const [, table, action] of source.matchAll(/\.from\('([\w-]+)'\)\s*\.(\w+)/g)) {
      if (SHARED_BUCKETS.has(table)) continue;
      users.set(table, (users.get(table) ?? new Set()).add(domain));
      if (/^(insert|update|upsert|delete|upload|remove)$/.test(action)) writers.set(table, (writers.get(table) ?? new Set()).add(domain));
    }
  }
  assert.ok(users.size > 30, 'the scan found the tables');
  assert.deepEqual([...writers].filter(([, set]) => set.size > 1).map(([table]) => table), []);
  const unlisted = [...users].filter(([, set]) => set.size > 1)
    .flatMap(([table, set]) => [...set].filter(domain => domain !== PRIMARY_READER[table]).map(domain => `${table} ${domain}`))
    .filter(entry => !ALLOWED_READS.has(entry));
  assert.deepEqual(unlisted, []);
});

test('lists read from the server are bounded', () => {
  // A read that can grow with the number of users must say how many rows it wants.
  const broken = [];
  for (const { path, source } of files.filter(file => domainOf(file.path))) {
    for (const [statement] of source.matchAll(/\.from\('[\w-]+'\)\s*\.select\([\s\S]*?;/g)) {
      if (!/\.(limit|range|single|maybeSingle|in)\(|head: true/.test(statement)) broken.push(`${path}: ${statement.replace(/\s+/g, ' ').slice(0, 90)}`);
    }
  }
  assert.deepEqual(broken, []);
});

test('every domain folder carries the number the plan gives it', () => {
  // structure.md D01-D28. "ops" is app plumbing, not a business domain.
  const PLAN = ['d01_auth', 'd02_profiles', 'd03_social_graph', 'd04_geo_presence', 'd05_places', 'd06_trails', 'd07_guardians',
    'd08_tours', 'd09_business', 'd10_activities', 'd11_events', 'd12_social', 'd13_media', 'd14_messaging', 'd15_drift', 'd16_communities', 'd17_matching', 'd18_challenges',
    'd19_reviews', 'd20_vq_ledger', 'd21_safety', 'd22_handshake', 'd23_notifications', 'ops'];
  assert.deepEqual([...new Set(files.map(file => domainOf(file.path)).filter(Boolean))].sort(), PLAN);
});
