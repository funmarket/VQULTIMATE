import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register('./helpers/mock-loader.mjs',import.meta.url);
const {notificationDestination}=await import('../src/domains/d23_notifications/api.ts');
const id='c0df0000-0000-4000-8001-000000000205';
test('only explicit gathering, request and DM destinations are recognized',()=>{
 assert.deepEqual(notificationDestination('system','activity:'+id),{kind:'activity',id});
 assert.deepEqual(notificationDestination('system','event:'+id),{kind:'event',id});
 assert.deepEqual(notificationDestination('dm_request','requests'),{kind:'requests'});
 assert.deepEqual(notificationDestination('dm','dm:usr_'+id),{kind:'dm',id:'usr_'+id});
 assert.deepEqual(notificationDestination('dm','legacy_profile'),{kind:'dm',id:'legacy_profile'});
 for(const [type,action] of [['system','usr_'+id],['alert','unknown'],['dm','activity:'+id],['system','event:invalid'],['system','https://external.test'],['dm','https://external.test'],['match','dm:usr_'+id],['system','activity:'+id+'/extra']]) assert.equal(notificationDestination(type,action),undefined);
});
