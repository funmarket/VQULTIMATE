import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./helpers/mock-loader.mjs', import.meta.url);
const { supabase } = await import('./helpers/supabase-mock.mjs');
const rooms = await import('../src/domains/d15_drift/rooms.ts');
const aliases = await import('../src/domains/d15_drift/aliases.ts');

const original = { from: supabase.from, rpc: supabase.rpc, channel: supabase.channel, removeChannel: supabase.removeChannel };
test.afterEach(() => Object.assign(supabase, original));

test('a failed read is distinct from a saved unpin', async () => {
  supabase.from = () => ({
    select() { return this; }, eq() { return this; },
    maybeSingle: async () => ({ data: null, error: { message: 'unavailable' } })
  });
  await assert.rejects(rooms.fetchRoomAnnouncement('chill'), /announcement/i);
  supabase.from = () => ({
    select() { return this; }, eq() { return this; },
    maybeSingle: async () => ({ data: { pinned_announcement: null }, error: null })
  });
  assert.equal(await rooms.fetchRoomAnnouncement('chill'), null);
});

test('pin/unpin acknowledges only server-confirmed saved state, with no direct update or broadcast', async () => {
  let calls = 0;
  supabase.from = () => { throw new Error('direct table writes forbidden'); };
  supabase.channel = () => { throw new Error('no client announcement broadcast'); };
  supabase.rpc = async (name, args) => {
    calls++;
    assert.equal(name, 'rpc_drift_set_announcement');
    assert.equal(args.p_room_id, 'chill');
    assert.equal(args.p_scope, 'room');
    return { data: { updated_count: 1, announcement: 'Server saved text' }, error: null };
  };
  const input = { roomId: 'chill', scope: 'room', announcement: 'requested', moderatorUserId: 'untrusted' };
  assert.deepEqual(await rooms.updateRoomAnnouncement(input), { success: true, announcement: 'Server saved text', updatedCount: 1 });
  supabase.rpc = async () => ({ data: null, error: { message: 'forbidden' } });
  assert.equal((await rooms.updateRoomAnnouncement(input)).success, false);
  supabase.rpc = async () => ({ data: { updated_count: 0, announcement: 'fake' }, error: null });
  assert.equal((await rooms.updateRoomAnnouncement(input)).success, false);
  assert.equal(calls, 1);
});

test('room updates are invalidations, not announcement payloads', () => {
  let filter, onChange, onStatus, removed, refreshed = 0;
  const channel = {
    on(event, options, cb) { assert.equal(event, 'postgres_changes'); filter=options; onChange=cb; return this; },
    subscribe(cb) { onStatus=cb; return this; }
  };
  supabase.channel = () => channel;
  supabase.removeChannel = value => { removed=value; return Promise.resolve(); };
  const stop = rooms.subscribeRoomAnnouncement('chill', () => { refreshed++; });
  assert.deepEqual(filter,{event:'UPDATE',schema:'public',table:'drift_rooms',filter:'id=eq.chill'});
  onStatus('SUBSCRIBED');
  onChange({new:{pinned_announcement:'untrusted text'}});
  assert.equal(refreshed,2);
  stop();
  assert.equal(removed,channel);
});

test('alias normalization retains the existing optional @ and input limit', () => {
  assert.equal(aliases.normalizeDriftHandle('Velvet Nomad'), '@velvet_nomad');
  assert.equal(aliases.normalizeDriftHandle('@Velvet_Nomad'), '@Velvet_Nomad');
  assert.equal(aliases.normalizeDriftHandle('a'.repeat(24)), '@'+'a'.repeat(24));
  assert.equal(aliases.normalizeDriftHandle('@'+'a'.repeat(24)), '@'+'a'.repeat(24));
  for (const input of ['@','@x y','@@someone','a'.repeat(25),'@'+'a'.repeat(25)]) assert.equal(aliases.normalizeDriftHandle(input),null,input);
});
