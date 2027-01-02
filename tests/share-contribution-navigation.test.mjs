import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('Share keeps the capture owner and mounts a separate contribution and Connect hub only in the full tab', () => {
  const share = source('src/components/ShareTab.tsx');
  const captureEnd = share.indexOf('</section>}');
  const hub = share.indexOf('<ShareContributionSections', captureEnd);
  assert.ok(captureEnd > 0 && hub > captureEnd, 'launchpad belongs below the existing capture section');
  assert.match(share.slice(captureEnd, hub), /!cameraOnly/);
  assert.match(share, /<CreateActivityModal/);
  assert.match(share, /eventAuthority\.status==='ready'&&<CreateEventModal/);
  assert.match(share, /<SuggestVibeModal/);
  assert.match(share, /suggestionOwner===user\.id/);
  for (const mode of ['shot', 'check', 'flash', 'snap']) assert.ok(share.includes("openCamera('" + mode + "')"));
});

test('contribution launchers enter existing owners, rather than another form or persistence writer', () => {
  const explore = source('src/components/ExploreTab.tsx');
  const addPlace = source('src/components/AddPlaceCard.tsx');
  const vibe = source('src/components/VibeTab.tsx');
  const gossip = source('src/components/vibe/GossipPanel.tsx');
  assert.match(explore, /initiallyOpen=\{initialContribution === 'place'\}/);
  assert.match(explore, /useState\(initialContribution === 'trail'\)/);
  assert.match(explore, /<CurateTrailModal/);
  assert.match(addPlace, /useState\(initiallyOpen\)/);
  assert.match(vibe, /initialComposer=\{initialComposer\}/);
  assert.match(gossip, /initialComposer.*useRef|if \(!initialComposer.*return;/s);
  assert.match(gossip, /<form onSubmit=\{handleCreatePost\}/);
});

