// R01: no identity-bearing Storage metadata is returned to peers.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { browserRequest } from '../_shared/browser-origins.ts';

Deno.serve(async (request: Request) => {
  const { allowed, headers: cors } = browserRequest(request, Deno.env.get('ALLOWED_ORIGINS'));
  const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Cache-Control': 'no-store', 'Content-Type': 'application/json' } });
  if (!allowed) return reply(403,{error:'origin_not_allowed'});
  if (request.method === 'OPTIONS') return new Response(null,{status:204,headers:cors});
  if (request.method !== 'POST') return reply(405,{error:'method'});
  const url=Deno.env.get('SUPABASE_URL'), key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), anon=Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !key || !anon) return reply(503,{error:'unavailable'});
  const auth=request.headers.get('authorization') ?? '';
  let body: Record<string,unknown>;
  try { body=await request.json(); } catch { return reply(400,{error:'invalid'}); }
  const modes=['paths','legacyPaths','sharePaths'].filter(k=>Object.hasOwn(body,k));
  if (modes.length!==1) return reply(400,{error:'invalid'});
  const mode=modes[0], paths=body[mode];
  const pattern=mode==='paths' ? /^[0-9a-f-]{36}\.(jpg|png|webp|webm|ogg|m4a)$/ : /^drift_uploads\/(photo|voice)_[0-9]+_[a-z0-9]*\.(jpg|webm)$/;
  if (!Array.isArray(paths) || paths.length>200 || paths.some(p=>typeof p!=='string'||!pattern.test(p))) return reply(400,{error:'invalid'});
  const client=createClient(url,anon,{global:{headers:auth ? {Authorization:auth} : {}},auth:{persistSession:false,autoRefreshToken:false}});
  if (mode!=='sharePaths') {
    if (!/^Bearer\s+\S+$/i.test(auth)) return reply(401,{error:'sign_in'});
    const {data:session,error:authError}=await client.auth.getUser(auth.replace(/^Bearer\s+/i,''));
    if (authError || !session.user) return reply(401,{error:'sign_in'});
  }
  const rpc=mode==='paths'?'rpc_drift_media_paths':mode==='legacyPaths'?'rpc_drift_legacy_media_paths':'rpc_share_legacy_media_paths';
  const {data:permitted,error}=await client.rpc(rpc,{p_paths:paths});
  if (error) return reply(403,{error:'unavailable'});
  if (!permitted?.length) return reply(200,{urls:[]});
  const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:links,error:linkError}=await admin.storage.from(mode==='paths'?'drift-private-media':'drift_media').createSignedUrls(permitted,mode==='sharePaths'?3600:60);
  if (linkError) return reply(503,{error:'unavailable'});
  return reply(200,{urls:(links??[]).filter(x=>x.signedUrl).map(x=>({path:x.path,signedUrl:x.signedUrl}))});
});
