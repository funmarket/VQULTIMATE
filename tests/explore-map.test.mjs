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

test('the base map uses one light Liberty style regardless of app theme', () => {
  const orbit = read('OrbitMap');
  assert.match(orbit, /const STYLE_URL = 'https:\/\/tiles\.openfreemap\.org\/styles\/liberty'/);
  assert.match(orbit, /style: STYLE_URL,/);
  assert.match(orbit, /map\.setStyle\(STYLE_URL, \{ diff: false \}\)/);
  assert.doesNotMatch(orbit, /appliedTheme|styles\/(dark|positron)/);
  assert.doesNotMatch(read('ExploreMapPanel'), /theme=\{/);
});

test('automatic map focus stays flat and north-up', () => {
  const orbit = read('OrbitMap');
  const explore = readFileSync('src/components/ExploreTab.tsx', 'utf8');
  assert.match(orbit, /pitch: 0,\s*bearing: 0,/);
  assert.doesNotMatch(explore, /pitch: (?!0\b)\d|bearing: (?!0\b)-?\d/);
  const flyToCalls = [...explore.matchAll(/\.flyTo\(\{([\s\S]*?)\}\)/g)];
  assert.equal(flyToCalls.length, 5);
  for (const [, options] of flyToCalls) {
    assert.match(options, /pitch: 0,/);
    assert.match(options, /bearing: 0,/);
  }
});

test('Vite keeps the official MapLibre distribution and worker lazy', () => {
  const config = readFileSync('vite.config.ts', 'utf8');
  assert.doesNotMatch(config, /maplibre-gl\/src|maplibreSourcePlugin|strictExecutionOrder|chunkSizeWarningLimit/);
  assert.match(read('OrbitMap'), /from 'maplibre-gl'/);
  assert.match(read('OrbitMap'), /maplibre-gl\/dist\/maplibre-gl-worker\.mjs\?url/);
  assert.match(read('ExploreMapPanel'), /lazy\(\(\) => import\('\.\/OrbitMap'\)\)/);
});
