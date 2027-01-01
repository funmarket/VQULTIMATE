// D13 server attestation and bounded Storage compensation, using the existing
// intent owner. The browser cannot set an attestation or invoke the service job.
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { browserRequest } from '../_shared/browser-origins.ts';

const maxBytes=5*1024*1024;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digestHex=async(bytes:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
function hasImageSignature(bytes:Uint8Array,mime:string){
 if(mime==='image/jpeg')return bytes.length>=3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
 if(mime==='image/png')return bytes.length>=8&&[137,80,78,71,13,10,26,10].every((b,i)=>bytes[i]===b);
 if(mime==='image/webp')return bytes.length>=12&&String.fromCharCode(...bytes.subarray(0,4))==='RIFF'&&String.fromCharCode(...bytes.subarray(8,12))==='WEBP';
 return false;
}
const authOptions={persistSession:false,autoRefreshToken:false};

Deno.serve(async(request:Request)=>{
 const {allowed,headers:cors}=browserRequest(request,Deno.env.get('ALLOWED_ORIGINS'));
 const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Cache-Control':'no-store','Content-Type':'application/json'}});
 if(!allowed)return reply(403,{error:'origin_not_allowed'});
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(request.method!=='POST')return reply(405,{error:'method'});
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),anon=Deno.env.get('SUPABASE_ANON_KEY');
 if(!url||!key||!anon)return reply(503,{error:'unavailable'});
 const token=request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
 if(!token)return reply(401,{error:'sign_in'});
 let body:Record<string,unknown>;
 try{body=await request.json();}catch{return reply(400,{error:'invalid'});}
 if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,{error:'invalid'});
 const admin=createClient(url,key,{auth:authOptions});

 if(body.action==='cleanup'){
  // The service role is held only by backend infrastructure. An ordinary
  // interactive user must never be able to run this all-account operation.
  if(token!==key||request.headers.has('origin'))return reply(403,{error:'forbidden'});
  const {data:claims,error}=await admin.rpc('d13_claim_cleanup_batch');
  if(error||!Array.isArray(claims))return reply(503,{error:'cleanup_unavailable'});
  let cleaned=0,pending=0;
  for(const claim of claims){
   try{
    const removed=await admin.storage.from(claim.storage_bucket).remove([claim.object_path]);
    if(removed.error){pending++;continue;}
    const result=await admin.rpc('d13_finish_cleanup',{p_id:claim.intent_id});
    if(result.error||result.data!==true){pending++;continue;}
    cleaned++;
   }catch{pending++;}
  }
  return reply(200,{cleaned,pending});
 }

 if(body.action!=='verify'||typeof body.id!=='string'||!uuid.test(body.id))return reply(400,{error:'invalid'});
 // Derive actor from actual Auth identity, not a supplied actor/path/digest.
 const userClient=createClient(url,anon,{global:{headers:{Authorization:'Bearer '+token}},auth:authOptions});
 const session=await userClient.auth.getUser(token);
 if(session.error||!session.data.user)return reply(401,{error:'sign_in'});
 const actor=session.data.user.id;
 const {data:candidate,error}=await admin.rpc('d13_verification_candidate',{p_actor:actor,p_id:body.id});
 if(error)return reply(503,{error:'verification_unavailable'});
 if(!candidate)return reply(403,{error:'unavailable_intent'});
 if(candidate.status==='attached'||candidate.status==='verified')return reply(200,{verified:true});
 if(candidate.status!=='staged'||typeof candidate.object_id!=='string'||
    !Number.isInteger(candidate.bytes)||candidate.bytes<1||candidate.bytes>maxBytes)return reply(409,{error:'unavailable_intent'});
 try{
  // Never sign or download a client-selected path: candidate came from DB
  // ownership/intent/Storage metadata verification.
  const downloaded=await admin.storage.from(candidate.bucket).download(candidate.path);
  if(downloaded.error||!downloaded.data)return reply(503,{error:'verification_unavailable'});
  if(downloaded.data.size!==candidate.bytes||downloaded.data.size>maxBytes)return reply(200,{verified:false});
  const bytes=await downloaded.data.arrayBuffer();
  if(!hasImageSignature(new Uint8Array(bytes),candidate.mime))return reply(200,{verified:false});
  const actual=await digestHex(bytes);
  if(actual!==candidate.digest)return reply(200,{verified:false});
  const attested=await admin.rpc('d13_attest_media',{p_actor:actor,p_id:body.id,p_object_id:candidate.object_id,p_digest:actual});
  if(attested.error||attested.data!==true)return reply(409,{error:'intent_changed'});
  return reply(200,{verified:true});
 }catch{return reply(503,{error:'verification_unavailable'});}
});
