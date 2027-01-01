import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {gatheringPage,mergeGatheringRows,validGatheringCursor,GATHERING_PAGE_SIZE} from '../src/lib/gatheringPagination.ts';
import {register} from 'node:module';
register('./helpers/mock-loader.mjs',import.meta.url);
const {HomeActivitiesSection}=await import('../src/components/HomeActivitiesSection.tsx');
const {HomeEventsSection}=await import('../src/components/HomeEventsSection.tsx');
const start='2099-01-01T00:00:00.123456+00:00';
const id=n=>'c0de0000-0000-4000-8000-'+String(n).padStart(12,'0');
test('bounded lookahead keeps precise canonical tie-breaking and deduplicates overlapping pages',()=>{
 const rows=Array.from({length:GATHERING_PAGE_SIZE+1},(_,n)=>({id:id(n),starts_at:start}));
 const page=gatheringPage(rows);
 assert.equal(page.rows.length,GATHERING_PAGE_SIZE);
 assert.deepEqual(page.next,{id:id(GATHERING_PAGE_SIZE-1),starts_at:start});
 assert.ok(validGatheringCursor(page.next));
 assert.equal(validGatheringCursor({...page.next,starts_at:start+',id.gt.inject'}),false);
 assert.equal(gatheringPage(rows.slice(0,1)).next,null);
 assert.equal(mergeGatheringRows(page.rows,rows.slice(-2)).length,rows.length);
});
test('empty loaded page with a cursor offers more rather than claiming discovery is empty',()=>{
 const common={feed:{status:'ready',data:[]},hasMore:{live:true,upcoming:false},onLoadMore:()=>{},onCreate:()=>{},onRsvp:()=>{},onSave:()=>{}};
 const activities=renderToStaticMarkup(React.createElement(HomeActivitiesSection,{...common,user:null}));
 const events=renderToStaticMarkup(React.createElement(HomeEventsSection,common));
 assert.match(activities,/Load more activities/);assert.doesNotMatch(activities,/No live activities/);
 assert.match(events,/Load more events/);assert.doesNotMatch(events,/No live events/);
});
test('exact detail is not derived from the capped feed and uses existing domain reads',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('src/components/events/useOfficialEvents.ts'),/await fetchOfficialEvent\(id,user\?\.id\?\?null\)/);
 assert.doesNotMatch(read('src/components/events/useOfficialEvents.ts'),/const openDetails=\(id:string\)=>\{const row=feed\.data/);
 assert.match(read('src/components/home/HomeActivitiesPanel.tsx'),/await fetchMeetupById\(id,user\?\.id\?\?null\)/);
});
