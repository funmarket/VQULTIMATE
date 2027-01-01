import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('selected photo paths use a canonical media publication contract',()=>{
 for(const p of ['d07_guardians/api.ts','d10_activities/api.ts','d18_challenges/api.ts','d06_trails/gallery.ts']){
  const s=read('src/domains/'+p);
  assert.match(s,/publishMediaIntent/);
  assert.doesNotMatch(s,/Keep data URL if storage upload fails/);
 }
});
test('server owns the media intent lifecycle and cleanup claim',()=>{
 const p='supabase/migrations/20270101003000_media_intents.sql';
 assert.ok(existsSync(new URL('../'+p,import.meta.url)),'R10 migration missing');
 const s=read(p);
 assert.match(s,/r10_finalize_media/);
 assert.match(s,/r10_claim_media_cleanup/);
 assert.match(s,/for update/i);
});
