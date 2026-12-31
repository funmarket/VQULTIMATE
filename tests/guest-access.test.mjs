import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const screens = readdirSync(new URL('../src/components', import.meta.url), { recursive: true }).filter(name => name.endsWith('.tsx'));

test('Visitors get one account prompt instead of a passing note', () => {
  for (const name of screens) {
    const source = read(`src/components/${name}`);
    assert.doesNotMatch(source, /onRequire(Auth|SignIn)/, name);
    assert.doesNotMatch(source, /(showToast|onToast)\??\.?\(['"](Please )?[Ss]ign in/, name);
  }
  assert.match(read('src/App.tsx'), /onAccountNeeded\(\(\) => setIsAccountPromptOpen\(true\)\)/);
});

test('Likes, comments, posts, meetups, rooms and shares ask for an account', () => {
  for (const name of ['HomeSocialFeed', 'MeetupCard', 'ShareTab', 'PurseTab', 'vibe/GossipPanel', 'vibe/CommentsModal', 'vibe/DriftPanel', 'UserProfileCard', 'AddPlaceCard', 'PlaceDetailModal']) {
    assert.match(read(`src/components/${name}.tsx`), /askForAccount\(\)/, name);
  }
});

test('No tab is closed to visitors', () => {
  const app = read('src/App.tsx');
  for (const tab of ['HomeTab', 'ExploreTab', 'ShareTab', 'VibeTab', 'PurseTab']) assert.doesNotMatch(app, new RegExp(`user && <${tab}`));
});

test('The Purse shows sent VQ as sent', () => {
  assert.match(read('src/domains/d20_vq_ledger/api.ts'), /incoming: row\.to_user_id === authUuid/);
  assert.match(read('src/components/PurseTab.tsx'), /const isCredit = tx\.incoming;/);
});

test('a visitor does not ask for notifications, and links only the sender could open are not shown', () => {
  assert.match(read('src/domains/d23_notifications/useNotificationInbox.ts'), /if \(!actor \|\| !profile \|\| !live\.current\) return Promise\.resolve\(\)/);
  const vibe = read('src/domains/d12_social/api.ts');
  assert.match(vibe, /image_url: storedUrl\(/);
  assert.match(vibe, /selfie_url: storedUrl\(/);
  const pattern = read('src/lib/mediaUrl.ts').match(/\/(\^https.*?)\/i\.test/)[1];
  assert.ok(new RegExp(pattern, 'i').test('https://example.com/a.jpg'));
  assert.ok(!new RegExp(pattern, 'i').test('blob:https://example.com/abc'));
});
