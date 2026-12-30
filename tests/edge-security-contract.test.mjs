import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';
const {buildSync}=createRequire(import.meta.url)('esbuild');
const compiled = slug => buildSync({entryPoints:[fileURLToPath(new URL('../supabase/functions/'+slug+'/index.ts',import.meta.url))],bundle:true,write:false,format:'cjs',platform:'neutral',external:['npm:*']}).outputFiles[0].text;
const loginJS=compiled('sign-in-by-username'), deleteJS=compiled('delete-account');

function fixture(js, {retry=0, down=false, known=true, budgets}={}) {
  let handler, lookups=0, authCalls=0;
  const requests=[];
  const values={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fake-server-only-key',SUPABASE_ANON_KEY:'fake-public-key'};
  const Deno={env:{get: key=>values[key]},serve:fn=>handler=fn};
  const fetch=async(url,options)=>{
    const args=JSON.parse(options.body);
    requests.push({url, args});
    assert.match(String(url),/rpc_vq_edge_rate_limit$/);
    assert.equal(options.headers.Authorization,'Bearer fake-server-only-key');
    if(down)return new Response('error',{status:503});
    if(budgets){
      const id=args.p_handle_key ?? args.p_client_key;
      const n=(budgets.get(id)??0)+1;budgets.set(id,n);
      return Response.json(n>2?45:0);
    }
    return Response.json(retry);
  };
  const createClient=(_url,key)=>({
    from(table){
      lookups++;
      return { select(){return this},eq(){return this},async maybeSingle(){
        return {data:table==='profiles' && known?{id:'usr_aaaaaaaa-0000-4000-8000-000000000001'}:null,error:null};
      }};
    },
    auth:{
      admin:{getUserById:async()=>({data:{user:{email:'not-for-browser@example.test'}},error:null})},
      signInWithPassword:async ({password})=>{authCalls++;return {data:{session:password==='right'?{access_token:'access',refresh_token:'refresh'}:null},error:password==='right'?null:{message:'invalid'}}},
      getUser:async()=>({data:{user:null},error:{message:'not signed in'}})
    }
  });
  runInNewContext(js,{Deno,fetch,Request,Response,URL,TextEncoder,crypto:webcrypto,
    require:name=>{assert.equal(name,'npm:@supabase/supabase-js@2.118.0');return{createClient};},console:{error(){}}});
  assert.equal(typeof handler,'function');
  return {handler,requests,lookups:()=>lookups,authCalls:()=>authCalls};
}
const send=(username='Alice',password='right',headers={})=>new Request('https://example.supabase.co/functions/v1/sign-in-by-username',{
  method:'POST',headers:{'Content-Type':'application/json','cf-connecting-ip':'203.0.113.7',...headers},body:JSON.stringify({username,password})
});

test('login rejects disallowed origins and preflight never consumes budgets',async()=>{
  const f=fixture(loginJS);
  const bad=await f.handler(send('alice','right',{origin:'https://other.example'}));
  assert.equal(bad.status,403);assert.equal(f.lookups(),0);assert.equal(f.requests.length,0);
  const pre=await f.handler(new Request('https://example.supabase.co/',{method:'OPTIONS',headers:{origin:'https://vqultimate-abc-crypt-templar-s-projects.vercel.app'}}));
  assert.equal(pre.status,204);assert.equal(pre.headers.get('access-control-allow-origin'),'https://vqultimate-abc-crypt-templar-s-projects.vercel.app');assert.equal(f.requests.length,0);
});
test('login uses normalized hashed handle and trusted network before lookup; no email or password leaks',async()=>{
  const f=fixture(loginJS);
  const r=await f.handler(send(' @ALICE ','right',{origin:'https://vqultimate.vercel.app'}));
  assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{access_token:'access',refresh_token:'refresh'});
  assert.equal(r.headers.get('cache-control'),'no-store');
  const args=f.requests[0].args;
  assert.equal(args.p_endpoint,'login');assert.match(args.p_client_key,/^[a-f0-9]{64}$/);assert.match(args.p_handle_key,/^[a-f0-9]{64}$/);
  assert.doesNotMatch(JSON.stringify(args),/alice|right|203\.0\.113/);
  const second=await f.handler(send('alice','wrong',{'x-forwarded-for':'192.0.2.200'}));
  assert.equal(second.status,401);assert.equal(f.requests[1].args.p_handle_key,args.p_handle_key);assert.equal(f.requests[1].args.p_client_key,args.p_client_key);
  const unknown=await fixture(loginJS,{known:false}).handler(send('alice','wrong'));
  assert.deepEqual(await second.json(),await unknown.json());
});
test('rate refusal or outage prevents privileged lookup and auth calls',async()=>{
  for(const [config,expected] of [[{retry:40},429],[{down:true},503]]){
    const f=fixture(loginJS,config);const r=await f.handler(send());
    assert.equal(r.status,expected);assert.equal(f.lookups(),0);assert.equal(f.authCalls(),0);
    if(expected===429) assert.equal(r.headers.get('retry-after'),'40');
  }
});
test('same normalized username shares a budget across isolated Edge workers and addresses',async()=>{
  const budgets=new Map(),a=fixture(loginJS,{budgets}),b=fixture(loginJS,{budgets});
  assert.equal((await a.handler(send('ALICE','wrong'))).status,401);
  assert.equal((await b.handler(send('@alice','wrong',{'cf-connecting-ip':'203.0.113.8'}))).status,401);
  const blocked=await a.handler(send(' alice ','wrong',{'cf-connecting-ip':'203.0.113.9'}));
  assert.equal(blocked.status,429);assert.equal(a.lookups(),2);
});
test('delete-account rejects foreign origins before executing and keeps signed-in authorization',async()=>{
  const f=fixture(deleteJS);
  const bad=await f.handler(new Request('https://example.supabase.co/',{method:'POST',headers:{origin:'https://evil.example'}}));
  assert.equal(bad.status,403);assert.equal(bad.headers.get('access-control-allow-origin'),null);assert.equal(f.lookups(),0);
  const noSession=await f.handler(new Request('https://example.supabase.co/',{method:'POST',headers:{origin:'https://vqultimate.vercel.app'}}));
  assert.equal(noSession.status,401);assert.equal(noSession.headers.get('access-control-allow-origin'),'https://vqultimate.vercel.app');
});

test('network buckets normalize IPv4-mapped and rotating IPv6 forms; hosted missing IP never trusts XFF',async()=>{
  const {networkKey,clientNetwork}=await import('../supabase/functions/_shared/edge-rate-limit.ts');
  assert.equal(networkKey('203.0.113.7'),networkKey('::ffff:203.0.113.7'));
  assert.equal(networkKey('2001:db8:abcd:12::1'),networkKey('2001:0DB8:ABCD:0012:ffff:0:0:99'));
  assert.notEqual(networkKey('2001:db8:abcd:12::1'),networkKey('2001:db8:abcd:13::1'));
  assert.equal(networkKey('invalid,address'),'unknown');
  const spoof=new Request('https://example.supabase.co/',{headers:{'x-forwarded-for':'203.0.113.9'}});
  assert.equal(clientNetwork(spoof,'https://example.supabase.co'),'unknown');
  assert.equal(clientNetwork(spoof,'http://127.0.0.1:54321'),networkKey('203.0.113.9'));
});
