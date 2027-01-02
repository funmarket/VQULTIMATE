import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
test('Circles is a separate fourth navigation destination and Home is not replaced',()=>{
 const nav=read('src/components/BottomNav.tsx');
 assert.deepEqual([...nav.matchAll(/id: '(home|explore|share|circles|vibe)'/g)].map(x=>x[1]),['home','explore','share','circles','vibe']);
 assert.match(nav,/grid-cols-5/);
 assert.match(read('src/App.tsx'),/activeTab === 'circles'/);
});
test('D16 uses server-owned scoped RPCs, never a local catalog or direct writes',()=>{
 const api=read('src/domains/d16_communities/api.ts');
 for(const rpc of ['c01_list','c01_detail','c01_create','c01_member','c01_roster','c01_manage']) assert.match(api,new RegExp(rpc));
 assert.doesNotMatch(api,/\.from\(|localStorage/);
});
