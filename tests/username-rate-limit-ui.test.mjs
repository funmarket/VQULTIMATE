import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./helpers/mock-loader.mjs', import.meta.url);
const { supabase } = await import('./helpers/supabase-mock.mjs');
const { signInWithEmail } = await import('../src/domains/d01_auth/api.ts');

test('username login distinguishes temporary throttling from bad credentials without starting a session',async()=>{
  const original=supabase.functions;
  try {
    let status=429;
    supabase.functions={invoke:async(name,{body})=>{
      assert.equal(name,'sign-in-by-username');assert.equal(body.username,'alice');
      return {data:null,error:{context:new Response(null,{status})}};
    }};
    await assert.rejects(signInWithEmail('@Alice','test-only'),/Too many sign-in attempts/);
    status=401;
    await assert.rejects(signInWithEmail('@Alice','test-only'),/Invalid username or password/);
  } finally {supabase.functions=original;}
});
