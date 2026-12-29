import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(`src/components/explore/${name}.tsx`, 'utf8');

test('a phone swipe scrolls the page, except in the full screen map', () => {
  assert.match(read('OrbitMap'), /cooperativeGestures:/);
  assert.match(read('OrbitMap'), /gestures\.enable\(\)[\s\S]*gestures\.disable\(\)/);
  assert.match(read('ExploreMapPanel'), /pageScrolls=\{!isFullScreen\}/);
});

test('Explore shows words, not raw coordinates or decoration over the map', () => {
  const panel = read('ExploreMapPanel');
  assert.doesNotMatch(panel + read('NearbyWaypoints'), /toFixed\(4\)/);
  assert.doesNotMatch(panel, /Concentric|animationDuration/);
});
