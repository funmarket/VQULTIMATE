import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const explore = ['ExploreTab.tsx', 'explore/GuardiansSection.tsx']
  .map(file => readFileSync(new URL('../src/components/' + file, import.meta.url), 'utf8')).join('\n');
const selfie = readFileSync(new URL('../src/components/LiveSelfieModal.tsx', import.meta.url), 'utf8');
const guardians = readFileSync(new URL('../src/domains/d07_guardians/api.ts', import.meta.url), 'utf8');

test('Local Legends tab exposes real creation action to signed-in users', () => {
  assert.match(explore, /guardianFilter === 'local' && \(/);
  assert.match(explore, /Create Local Legend/);
  assert.match(explore, /onClick=\{\(\) => openGuardianRegistration\('local'\)\}/);
  assert.match(explore, /if \(!user\) \{ askForAccount\(\); return; \}/);
});

test('Local action opens existing verified selfie form with an explicit local role', () => {
  assert.match(explore, /initialGuardianType=\{guardianRegistrationType\}/);
  assert.match(selfie, /initialGuardianType\?: 'local' \| 'pro'/);
  assert.match(selfie, /initialGuardianType \?\? \(user\?\.accountType === 'pro' \? 'pro' : 'local'\)/);
  assert.match(selfie, /await registerGuardian\(/);
  assert.match(guardians, /publishMediaIntent\(actor,'guardian'/);
  const migration=readFileSync(new URL('../supabase/migrations/20270101003000_media_intents.sql',import.meta.url),'utf8');
  assert.match(migration,/from public\.vq_register_guardian\(/);
});

test('Local shortcut cannot silently replace an existing Pro Guide', () => {
  assert.match(explore, /type === 'local' && existing\?\.type === 'pro'/);
  assert.match(explore, /Creating a Local Legend would replace that role/);
  assert.match(explore, /Renew Local Legend/);
});
