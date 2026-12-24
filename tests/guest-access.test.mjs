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
  assert.match(read('src/domains/d06_purse/api.ts'), /incoming: row\.to_user_id === authUuid/);
  assert.match(read('src/components/PurseTab.tsx'), /const isCredit = tx\.incoming;/);
});
