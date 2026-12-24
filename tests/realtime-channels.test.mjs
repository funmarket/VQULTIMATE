import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Home, Vibe and the place screen listen at the same time; a shared channel name throws on the second one.
for (const file of ['src/domains/d10_activities/api.ts', 'src/domains/d18_challenges/api.ts']) {
  test(`${file} gives every listener its own channel`, () => {
    assert.match(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /\.channel\(`[^`]*\$\{\+\+listeners\}`\)/);
  });
}
