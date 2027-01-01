import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';

test('D14 gathering context keeps Activity and Event identities separate', async()=>{
 const p='../src/domains/d14_messaging/gatheringState.ts';
 assert.ok(existsSync(new URL(p,import.meta.url)),'D14 gathering context state is missing');
 const { gatheringScope, nextGatheringIntent }=await import(p);
 assert.notEqual(gatheringScope('actor','activity','same-id'),gatheringScope('actor','event','same-id'));
 assert.notEqual(gatheringScope('actor','activity','same-id'),gatheringScope('other','activity','same-id'));
 const one=nextGatheringIntent(null,'  Hello  ',()=> 'one');
 assert.deepEqual(one,{id:'one',content:'Hello'});
 assert.equal(nextGatheringIntent(one,'Hello',()=> 'two'),one);
 assert.deepEqual(nextGatheringIntent(one,'changed',()=> 'two'),{id:'two',content:'changed'});
});
