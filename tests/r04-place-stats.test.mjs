import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register('./helpers/r04-loader.mjs',import.meta.url);
const {fetchPlaceValidations}=await import('../src/domains/d05_places/validations.ts');
test('unavailable Place statistics are not zero confirmations',async()=>{
 const result=await fetchPlaceValidations('synthetic-place');
 assert.equal(result.status,'unavailable');
 assert.equal(result.count,null);
});

const {mockState}=await import('./helpers/supabase-mock.mjs');
test('visible zero is real; no row is missing; hidden and malformed rows never fabricate zero',async()=>{
 mockState.placeStats=[{place_id:'test',confidence:null,confirmations:0,checkins:0,reward:null,pool:null}];
 const visible=await fetchPlaceValidations('test');
 assert.equal(visible.status,'available');assert.equal(visible.count,0);assert.equal(visible.averageConfidence,null);
 const missing=await fetchPlaceValidations('hidden');
 assert.equal(missing.status,'missing');assert.equal(missing.count,null);
 mockState.placeStats=[{place_id:'test',confidence:50,confirmations:null,checkins:0}];
 assert.equal((await fetchPlaceValidations('test')).status,'unavailable');
 mockState.placeStats=null;
});
test('validation success with absent result fields rereads saved statistics and never invents rewards',async()=>{
 const {submitProximityValidation}=await import('../src/domains/d05_places/validations.ts');
 const old=mockState.me;mockState.me='aaaaaaaa-0000-4000-8000-000000000001';
 mockState.placeStats=[{place_id:'test',confidence:80,confirmations:2,checkins:2,reward:null,pool:null}];
 mockState.validationResult={success:true};
 const result=await submitProximityValidation({placeId:'test',placeTitle:'Test',userId:'usr_'+mockState.me,userLat:36.8,userLng:10.1,response:'yes'});
 assert.equal(result.success,true);assert.equal(result.newConfidence,80);assert.equal(result.newConfirmationsCount,2);assert.equal(result.rewardPoints,null);assert.equal(result.confidenceChange,null);
 mockState.me=old;mockState.placeStats=null;mockState.validationResult=null;
});

import {readFileSync} from 'node:fs';
test('validation uses shell profile rather than mounting an independent auth fallback',()=>{
 const app=readFileSync('src/App.tsx','utf8'),detail=readFileSync('src/components/PlaceDetailModal.tsx','utf8'),validate=readFileSync('src/components/VibeValidateModal.tsx','utf8');
 assert.match(app,/<PlaceDetailModal\\s+user=\\{user\\}/);
 assert.match(detail,/<VibeValidateModal[\\s\\S]*?user=\\{user\\}/);
 assert.doesNotMatch(detail,/useUser\\(/);
 assert.doesNotMatch(validate,/useUser\\(/);
});
