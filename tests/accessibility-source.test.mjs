import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = path => readFileSync(path, 'utf8');
test('Home and Vibe use named native actions to open existing detail cards', () => {
  for (const [file, label] of [['home/HomeTrailsRail.tsx','Explore trail:'], ['home/HomeGuardiansRail.tsx','Inspect guardian:'], ['VibeTab.tsx','View profile:']]) {
    const src=read('src/components/'+file);
    assert.ok(src.includes(label));
    assert.match(src, /<button type="button" aria-label=\{[^\n]+aria-haspopup="dialog" onClick=/);
    assert.match(src, /role="group" aria-label="[^"]+" tabIndex=\{0\}/);
  }
  const vibe=read('src/components/VibeTab.tsx');
  assert.doesNotMatch(vibe,/Active Crew & Guardians|animate-pulse["'] \/>/);
  assert.match(vibe,/Community profiles \(\{communityProfiles.length\}\)/);
});
test('actual selected state and theme control are available to assistive technology', () => {
  assert.match(read('src/components/ExploreTab.tsx'), /aria-pressed=\{selectedCategory === cat\}/);
  assert.match(read('src/components/ProfileModal.tsx'), /<button type="button" aria-label="Dark mode" aria-pressed=\{theme === 'dark'\}/);
  for(const f of ['TrailDetailModal.tsx','GuardianDetailModal.tsx','UserProfileCard.tsx']) {
    assert.match(read('src/components/'+f), /role="dialog" aria-modal="true" aria-label=/);
    assert.match(read('src/components/'+f), /useDialogKeyboard\(onClose\)/);
  }
  assert.match(read('src/components/BottomNav.tsx'), /Exclude<TabType, 'purse'>/);
});
