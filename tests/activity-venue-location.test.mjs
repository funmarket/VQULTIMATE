import test from 'node:test';
import assert from 'node:assert/strict';
import {projectMeetupToFlash} from '../src/domains/d18_challenges/meetupProjection.ts';
const meetup={id:'canonical',place_id:'sfax',place_name:'Sfax Place',place_title:'Sfax Place',place_address:'Real address',creator_id:'host',creator_handle:'@host',title:'Meetup',description:'',lat:34.74,lng:10.76,starts_at:'2026-12-31T23:30:00+01:00',expires_at:'2027-01-01T01:15:00+01:00',max_attendees:8,attendee_ids:['host'],created_at:'2026-12-31T20:00:00Z'};
test('Meetup projection preserves source identity, coordinates, saved expiry and capacity without bounty',()=>{
 const result=projectMeetupToFlash(meetup);
 assert.equal(result.id,'meetup_canonical');assert.equal(result.place_id,'sfax');
 assert.equal(result.source,'meetup');assert.equal(result.lat,34.74);assert.equal(result.lng,10.76);
 assert.equal(result.expires_at,meetup.expires_at);assert.equal(result.max_capacity,8);assert.equal(result.vq_bounty,0);
 assert.deepEqual(result.going_ids,['host']);assert.deepEqual(result.interested_ids,[]);
});
test('Missing venue never gains coordinates or substitutes Tunis',()=>{
 const result=projectMeetupToFlash({...meetup,lat:null,lng:null});
 assert.equal(result.lat,null);assert.equal(result.lng,null);
});
