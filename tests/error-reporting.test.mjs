import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const errors = readFileSync('src/domains/ops/errors.ts', 'utf8');
const app = readFileSync('src/App.tsx', 'utf8');

test('an error report never contains the message', () => {
  assert.doesNotMatch(errors, /\.message\b/);
  assert.match(errors, /p_area: area, p_name: name, p_place: place \}/);
});

test('every tab and window keeps its own failure', () => {
  assert.match(app, /<ErrorScreen key=\{activeTab\} area=\{activeTab\} kind="tab">/);
  const windows = app.match(/kind="window"/g).length;
  assert.equal(windows, app.match(/<Suspense fallback=\{null\}>/g).length);
});
