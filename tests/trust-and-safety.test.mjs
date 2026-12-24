import test from 'node:test';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';

const read = path => readFileSync(path, 'utf8');
const locale = name => JSON.parse(read(`src/i18n/locales/${name}/common.json`)).safety;
const keys = (value, path = '') => typeof value === 'string' ? [path] : Object.entries(value).flatMap(([key, child]) => keys(child, `${path}.${key}`));

test('safety text exists in English, French and Arabic', () => {
  for (const name of ['fr', 'ar']) assert.deepEqual(keys(locale(name)).sort(), keys(locale('en')).sort(), name);
  const known = new Set(keys(locale('en')));
  for (const path of globSync('src/components/safety/*.tsx'))
    for (const [, key] of read(path).matchAll(/'safety(\.[\w.]+)'/g)) assert.ok(known.has(key), `${path}: safety${key}`);
});

test('the delete word can be typed in every language', () => {
  for (const name of ['en', 'fr', 'ar']) assert.equal(locale(name).delete.word.toLocaleUpperCase(), locale(name).delete.word);
});

test('report reasons and errors match the text and the database', () => {
  const types = read('src/domains/d21_safety/types.ts');
  const reasons = [...types.match(/REPORT_REASONS = \[(.+?)\]/)[1].matchAll(/'(\w+)'/g)].map(match => match[1]);
  const errors = [...types.match(/type SafetyError = (.+?);/)[1].matchAll(/'(\w+)'/g)].map(match => match[1]);
  assert.deepEqual(Object.keys(locale('en').reasons), reasons);
  assert.deepEqual(Object.keys(locale('en').errors).sort(), errors.sort());
  const allowed = read('supabase/migrations/20261224160000_trust_and_safety.sql').match(/reason in \((.+?)\)/)[1];
  assert.deepEqual([...allowed.matchAll(/'(\w+)'/g)].map(match => match[1]), reasons);
});

test('no screen claims a report or a status that nothing recorded', () => {
  for (const path of globSync('src/**/*.tsx')) assert.doesNotMatch(read(path), /Moderators notified|100% HEALTHY|LIVE SYNC|SOC-002 Encrypted/, path);
  assert.doesNotMatch(read('src/components/AdminModal.tsx'), /@|supabase/i);
});

test('account deletion acts only on the signed-in person and removes the login last', () => {
  const source = read('supabase/functions/delete-account/index.ts');
  assert.doesNotMatch(source, /request\.(json|text)\(/);
  const order = ['auth.getUser(token)', "'vq_erase_account'", "'vq_account_files'", 'deleteUser(accountId)'].map(step => source.indexOf(step));
  assert.ok(order.every((position, index) => position > (order[index - 1] ?? 0)), String(order));
});
