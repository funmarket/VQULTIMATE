import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register('./helpers/mock-loader.mjs',import.meta.url);
const {fetchPlaceValidations}=await import('../src/domains/d05_places/validations.ts');
test('unavailable Place statistics are not zero confirmations',async()=>{
 const result=await fetchPlaceValidations('synthetic-place');
 assert.equal(result.status,'unavailable');
 assert.equal(result.count,null);
});
