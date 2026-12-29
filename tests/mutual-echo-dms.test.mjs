import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('DM authorization requires mutual ECHO and history stays readable', () => {
  const messaging = read('src/domains/d14_messaging/api.ts');
  const follows = read('src/domains/d03_social_graph/api.ts');
  assert.match(follows, /export async function checkFollowState/);
  assert.match(follows, /'none' \| 'i_echo' \| 'they_echo' \| 'mutual'|FollowState/);
  assert.match(messaging, /checkFollowState/);
  assert.match(messaging, /follow\.state === 'mutual'/);
  assert.doesNotMatch(messaging, /Authorize direct messaging for authenticated users/);
  const fetchFn = messaging.slice(messaging.indexOf('export async function fetchDirectMessages'));
  assert.doesNotMatch(fetchFn.slice(0, fetchFn.indexOf('export async function fetchAllUserDirectMessages')), /checkDmAuthorization/);
  assert.match(messaging, /isRowSecurityRefusal/);
  assert.match(messaging, /Couldn't check/);
});

test('locked composers keep history and use ECHO wording', () => {
  const chat = read('src/components/vibe/SecureChatModal.tsx');
  const pulse = read('src/components/PulseDmModal.tsx');
  const locked = read('src/components/LockedDmComposer.tsx');
  assert.match(chat, /chatMessages\.map/);
  assert.match(chat, /LockedDmComposer/);
  assert.doesNotMatch(chat, /Following someone is not enough/);
  assert.match(pulse, /Only people who ECHO each other can write to you, and nobody you blocked/);
  assert.match(pulse, /LockedDmComposer/);
  assert.match(pulse, /checkDmAuthorization/);
  for (const label of ['ECHO', 'Waiting for their ECHO back', 'ECHO Back', "Couldn't check", 'Retry']) {
    assert.ok(locked.includes(label), `missing locked composer copy: ${label}`);
  }
});

test('PULL, confirmed Vibes and profile copy no longer say Vibes unlock DMs', () => {
  const files = {
    'src/components/vibe/ConfirmedVibesPanel.tsx': [
      'D14 Direct Message Flow: mutual ECHO unlocks DMs',
      'You can message each other when you both ECHO each other.',
      'You can send private messages to people here when you both ECHO each other.',
      'Send a PULL to someone nearby. Once they accept, they join your confirmed Vibes.'
    ],
    'src/components/vibe/OrbitPanel.tsx': [
      'Accounts you actively follow via ECHO. Following is directed and distinct from confirmed Vibes. Mutual ECHO unlocks DMs.'
    ],
    'src/components/vibe/SecureChatModal.tsx': [
      'You both ECHO each other. Start your 1:1 conversation!'
    ],
    'src/components/vibe/PullsPanel.tsx': [
      'Pull accepted. You now have a confirmed Vibe.',
      'Explorers inviting you into their Vibe squad. Accept establishes a confirmed Vibe.'
    ],
    'src/components/UserProfileCard.tsx': [
      'When they accept, you will have a confirmed Vibe.',
      'ECHO: One-way follow into your Orbit. DMs unlock when you both ECHO each other.',
      'Ask to connect. When they accept, you will have a confirmed Vibe.',
      'mutualEcho',
      'Message'
    ],
    'src/components/drift/PrivateDriftView.tsx': [
      'You can find each other any time in your Vibes tab. DMs unlock when you both ECHO each other.'
    ],
    'src/domains/d17_matching/api.ts': [
      'Accepting creates a confirmed Vibe, in one server step.'
    ]
  };
  for (const [path, snippets] of Object.entries(files)) {
    const source = read(path);
    for (const snippet of snippets) assert.ok(source.includes(snippet), `${path} missing: ${snippet}`);
    assert.doesNotMatch(source, /ECHO never grants DMs|You can now message each other|once a request is accepted/);
  }
});

test('requirement docs record the 2026-12-29 mutual ECHO DM decision', () => {
  const requirements = read('Requirements.md');
  assert.match(requirements, /Mutual ECHO unlocks ordinary DMs/);
  assert.match(requirements, /Ordinary one-to-one personal DMs require mutual ECHO/);
  assert.match(requirements, /Owner decision of 2026-12-29/);
  assert.doesNotMatch(requirements, /Confirmed Vibes alone authorize ordinary D14 personal DMs/);
  assert.doesNotMatch(requirements, /Only a confirmed D17 Vibe authorizes ordinary D14 personal DMs/);
});
