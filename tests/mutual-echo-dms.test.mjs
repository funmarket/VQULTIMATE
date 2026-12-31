import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('DM authorization allows signed-in senders and history stays readable', () => {
  const messaging = read('src/domains/d14_messaging/api.ts');
  assert.match(messaging, /rpc_dm_pair_state/);
  assert.match(messaging, /rpc_incoming_dm_requests/);
  assert.doesNotMatch(messaging, /requester_id === userId/);
  assert.match(read('supabase/migrations/20261231014000_notification_scope.sql'), /type is distinct from 'dm_request'/);
  assert.doesNotMatch(messaging, /follow\.state === 'mutual'/);
  const fetchFn = messaging.slice(messaging.indexOf('export async function fetchDirectMessages'));
  assert.doesNotMatch(fetchFn.slice(0, fetchFn.indexOf('export async function fetchAllUserDirectMessages')), /checkDmAuthorization/);
  assert.match(messaging, /isRowSecurityRefusal/);
});

test('copy describes message requests rather than a mutual-ECHO send lock', () => {
  const pulse = read('src/components/PulseDmModal.tsx');
  const chat = read('src/components/vibe/SecureChatModal.tsx');
  assert.match(pulse, /message request/);
  assert.match(pulse, /Requests/);
  assert.match(chat, /Message request sent|DM_REQUEST_SENT/);
  assert.doesNotMatch(pulse, /Only people who ECHO each other can write to you/);
  assert.doesNotMatch(chat, /You both ECHO each other/);
  const card = read('src/components/UserProfileCard.tsx');
  assert.match(card, /<Mail /);
  assert.match(card, /profile\.messageUser/);
  assert.doesNotMatch(card, /<span>Message<\/span>/);
  assert.match(read('src/App.tsx'), /<UserProfileCard[\s\S]*onMessage=/);
  assert.match(read('src/components/VibeTab.tsx'), /<UserProfileCard[\s\S]*onMessage=/);
});

test('requirement docs record the 2026-12-29 message-request DM decision', () => {
  const requirements = read('Requirements.md');
  assert.match(requirements, /message request/);
  assert.match(requirements, /Owner decision of 2026-12-29/);
  assert.doesNotMatch(requirements, /Ordinary one-to-one personal DMs require mutual ECHO/);
  assert.doesNotMatch(requirements, /Mutual ECHO unlocks ordinary DMs/);
});
