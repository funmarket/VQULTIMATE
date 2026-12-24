import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';

const screens = globSync('src/**/*.tsx').map(path => [path, readFileSync(path, 'utf8')]);
const without = (pattern, what) => assert.deepEqual(screens.filter(([, source]) => pattern.test(source)).map(([path]) => path), [], what);

test('no text is smaller than 12px', () => without(/text-\[(?:\d|1[01])(?:\.\d+)?px\]/, 'small text'));

test('screens do not show internal codes or system names', () => {
  without(/>[^<>{}=;]*\b(?:D[0-2]\d|SOC-\d+|Supabase|RPC|RLS)\b[^<>{}=;]*</, 'developer text');
});

test('a person without a photo is never shown with a stock photo of someone else', () => {
  without(/photo-(?:1534528741775|1535713875002|1507003211169|1517841905240)/, 'stock portraits');
});

test('buttons that show only an icon have a name', () => {
  const unnamed = screens.flatMap(([path, source]) =>
    [...source.matchAll(/<button\b((?:(?!<button|<\/button>)[\s\S])*?[^=])>\s*<\w+\b[^<>]*\/>\s*<\/button>/g)]
      .filter(([, attributes]) => !/aria-label|title=|>\{t\(/.test(attributes)).map(() => path));
  assert.deepEqual(unnamed, []);
});
