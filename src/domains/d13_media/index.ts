import { supabase } from '../../lib/supabase';
import { beginProfileSession } from '../d01_auth';

type Domain = 'guardian' | 'meetup' | 'flash' | 'trail' | 'event';
type Payload = Record<string, unknown>;
type Intent = { id:string; bucket:string; path:string; state:string; receipt?: any };
type Draft = { id:string; signature:string; payload:Payload };
const MAX = 5 * 1024 * 1024;
const accepted = new Set(['image/jpeg','image/png','image/webp']);
const definite = (error:any) => typeof error?.code==='string' && /^(22|23|42501)/.test(error.code);
const keyFor = (actor:string,domain:Domain,scope:string) => 'vq:r10:'+actor+':'+domain+':'+scope;
const inFlight = new Map<string,Promise<any>>();

async function sha(blob:Blob) {
 const bytes=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
 return Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
}
function normalized(value:unknown):unknown {
 if(Array.isArray(value))return value.map(normalized);
 if(value && typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,normalized(v)]));
 return value;
}
export async function selectedImage(file?:File, url?:string):Promise<Blob|null>{
 if(file)return file;
 if(!url)return null;
 if(!url.startsWith('data:image/')){if(url.startsWith('data:'))throw new Error('Unsupported selected image.');return null;}
 const response=await fetch(url);
 if(!response.ok)throw new Error('Could not prepare selected photo.');
 return response.blob();
}
function readDraft(key:string):Draft|null {
 const value=localStorage.getItem(key);
 if(!value)return null;
 try{return JSON.parse(value) as Draft;}catch{return null;}
}
async function status(actor:string,id:string):Promise<Intent|null>{
 const {data,error}=await supabase.rpc('r10_media_status',{p_actor:actor,p_id:id});
 if(error)throw error;
 return data as Intent|null;
}
async function cleanup(actor:string,id:string,guard:Awaited<ReturnType<typeof beginProfileSession>>){
 await guard.assertCurrent();
 const {data,error}=await supabase.rpc('r10_claim_media_cleanup',{p_actor:actor,p_id:id});
 if(error)throw error;
 const claim=data as Intent|null;
 if(!claim||claim.state!=='cleaning')return claim;
 await guard.assertCurrent();
 const removed=await supabase.storage.from(claim.bucket).remove([claim.path]);
 if(removed.error)throw removed.error;
 await guard.assertCurrent();
 const finished=await supabase.rpc('r10_finish_media_cleanup',{p_actor:actor,p_id:id});
 if(finished.error||!finished.data)throw new Error('Media cleanup remains pending.');
 return {...claim,state:'cleaned'};
}
/** A bounded retry on an authorized session; the queue remains durable server-side. */
const cleanupRuns=new Map<string,Promise<void>>();
export function resumeMediaCleanup(actor:string):Promise<void>{
 const existing=cleanupRuns.get(actor);if(existing)return existing;
 const job=resumeCleanup(actor).finally(()=>cleanupRuns.delete(actor));cleanupRuns.set(actor,job);return job;
}
async function resumeCleanup(actor:string){
 const guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('r10_pending_media_cleanup',{p_actor:actor});
  if(error)throw error;
  for(const item of (data||[]))try{await cleanup(actor,item.id,guard);}catch{ /* retry on next entry */ }
 } finally {guard.dispose();}
}
/** Cancel only this confirmed draft; a committed attachment is never removed. */
export async function cancelMediaIntent(actor:string,domain:Domain,scope:string){
 const key=keyFor(actor,domain,scope), draft=readDraft(key);
 if(!draft)return;
 const guard=await beginProfileSession(actor);
 try{
  const result=await cleanup(actor,draft.id,guard);
  if(result?.state==='attached')return result.receipt;
  if(result?.state==='cleaned'||!result)localStorage.removeItem(key);
 }finally{guard.dispose();}
}
/** Readback only: callers may show a receipt after reload without uploading again. */
export async function recoverMediaIntent(actor:string,domain:Domain,scope:string,selected?:Blob){
 const draft=readDraft(keyFor(actor,domain,scope));
 if(!draft)return null;
 if(selected && JSON.parse(draft.signature).digest!==await sha(selected))return null;
 const guard=await beginProfileSession(actor);
 try{
  const result=await status(actor,draft.id);
  await guard.assertCurrent();
  return result?.state==='attached'?result.receipt:null;
 }finally{guard.dispose();}
}

async function stageOwnedImage(actor:string,intent:Intent,blob:Blob,digest:string,guard:Awaited<ReturnType<typeof beginProfileSession>>){
 const bucket=supabase.storage.from(intent.bucket);
   const upload=await bucket.upload(intent.path,blob,{contentType:blob.type,upsert:false}).catch(error=>({error}));
   await guard.assertCurrent();
   if(upload.error){
    // Compare real bytes before recovering a completed upload with a lost response.
    const existing=await bucket.download(intent.path);
    await guard.assertCurrent();
    if(existing.error||!existing.data||existing.data.size!==blob.size||await sha(existing.data)!==digest){
     // A claim fences a delayed upload/attach; failed cleanup remains durable.
     await cleanup(actor,intent.id,guard).catch(()=>undefined);
     throw new Error('Selected photo upload was not confirmed.');
    }
   }

    // An authenticated server downloads and hashes the exact immutable Storage
    // object. The DB's committing gate rejects direct, unattested RPC writes.
    const verified=await supabase.functions.invoke('d13-media',{body:{action:'verify',id:intent.id}});
    await guard.assertCurrent();
    if(verified.error||typeof verified.data?.verified!=='boolean')throw new Error('Server image verification unavailable. Retry the same selection.');
    if(!verified.data.verified){
      await cleanup(actor,intent.id,guard).catch(()=>undefined);
      throw new Error('Selected photo upload was not confirmed.');
    }
 return bucket;
}

export async function publishMediaIntent(actor:string,domain:Domain,scope:string,payload:Payload,blob:Blob,generatedClock=false):Promise<any>{
 if(!accepted.has(blob.type)||!blob.size||blob.size>MAX||(domain==='guardian'&&blob.type!=='image/jpeg'))throw new Error('Choose a valid JPG, PNG or WebP image of at most 5 MB.');
 const digest=await sha(blob), key=keyFor(actor,domain,scope);
 const semantic={...payload};
 if(generatedClock){delete semantic.starts_at;delete semantic.expires_at;}
 if(domain==='trail')delete semantic.sort_order;
 const signature=JSON.stringify(normalized({payload:semantic,digest,mime:blob.type,bytes:blob.size}));
 const running=inFlight.get(key);
 if(running){
  const saved=readDraft(key);
  if(saved?.signature!==signature)throw new Error('A different publication is still in progress.');
  return running;
 }
 const job=(async()=>{
  const guard=await beginProfileSession(actor);
  try{
   let previous=readDraft(key);
   if(previous && previous.signature!==signature){
    // Changing a confirmed intent cannot reuse its identifier or remove a saved asset.
    await cleanup(actor,previous.id,guard).catch(()=>undefined);
    previous=null;
   }
   if(previous){
    const before=await status(actor,previous.id);
    if(before?.state==='attached'){await guard.assertCurrent();return before.receipt;}
    if(before?.state==='cleaned'||before?.state==='cleaning')previous=null;
   }
   const draft:Draft=previous||{id:crypto.randomUUID(),signature,payload:JSON.parse(JSON.stringify(payload))};
   // Save before a network call. The file itself is never placed in browser persistence.
   localStorage.setItem(key,JSON.stringify(draft));
   const begin=await supabase.rpc('r10_begin_media',{p_actor:actor,p_id:draft.id,p_domain:domain,p_payload:draft.payload,p_mime:blob.type,p_bytes:blob.size,p_digest:digest});
   if(begin.error||!begin.data)throw begin.error||new Error('Media intent unavailable.');
   const intent=begin.data as Intent;
   await guard.assertCurrent();
   if(intent.state==='attached')return intent.receipt;
   if(intent.state!=='staged')throw new Error('Upload is no longer available.');
   const bucket=await stageOwnedImage(actor,intent,blob,digest,guard);
   const url=intent.bucket==='vibe-media'?bucket.getPublicUrl(intent.path).data.publicUrl:null;
   await guard.assertCurrent();
   const finalized=await supabase.rpc('r10_finalize_media',{p_actor:actor,p_id:intent.id,p_public_url:url}).then(result=>result,error=>({data:null,error}));
   await guard.assertCurrent();
   if(finalized.error||!finalized.data){
    let saved:Intent|null=null;
    try{saved=await status(actor,intent.id);}catch{ /* ambiguous: retain intent */ }
    await guard.assertCurrent();
    if(saved?.state==='attached')return saved.receipt;
    if(definite(finalized.error))await cleanup(actor,intent.id,guard).catch(()=>undefined);
    throw finalized.error||new Error('Publication not confirmed. Retry the same draft.');
   }
   return finalized.data;
  }finally{guard.dispose();}
 })();
 inFlight.set(key,job);
 try{return await job;}finally{if(inFlight.get(key)===job)inFlight.delete(key);}
}
/** Successful readback completes the local UI acknowledgement. */
export function acknowledgeMediaIntent(actor:string,domain:Domain,scope:string){
 localStorage.removeItem(keyFor(actor,domain,scope));
}

/** The Activity gallery uses the existing R10 intent/Storage/cleanup primitives.
 * All selected images are staged first; one D10 transaction attaches them together. */
type GalleryDraft={ids:string[];signature:string;payload:Payload};
type GatheringGalleryDomain='meetup'|'event';
const galleryKey=(actor:string,domain:GatheringGalleryDomain,scope:string)=>keyFor(actor,domain,scope+':gallery');
function readGallery(actor:string,domain:GatheringGalleryDomain,scope:string):GalleryDraft|null{
 try{return JSON.parse(localStorage.getItem(galleryKey(actor,domain,scope))||'null');}catch{return null;}
}
export async function recoverGatheringGallery(actor:string,domain:GatheringGalleryDomain,scope:string){
 const draft=readGallery(actor,domain,scope);if(!draft)return null;
 const guard=await beginProfileSession(actor);
 try{const result=await status(actor,draft.ids[0]);await guard.assertCurrent();return result?.state==='attached'?result.receipt:null;}finally{guard.dispose();}
}
export function acknowledgeGatheringGallery(actor:string,domain:GatheringGalleryDomain,scope:string){localStorage.removeItem(galleryKey(actor,domain,scope));}
export async function cancelGatheringGallery(actor:string,domain:GatheringGalleryDomain,scope:string){
 const draft=readGallery(actor,domain,scope);if(!draft)return;
 const guard=await beginProfileSession(actor);
 try{for(const id of draft.ids)await cleanup(actor,id,guard);acknowledgeGatheringGallery(actor,domain,scope);}finally{guard.dispose();}
}
export async function publishGatheringGallery(actor:string,domain:GatheringGalleryDomain,scope:string,payload:Payload,blobs:Blob[],generatedClock=false){
 if(!blobs.length||blobs.length>4||blobs.some(b=>!accepted.has(b.type)||b.size<1||b.size>MAX))throw new Error('Choose one to four JPG, PNG or WebP images, up to 5 MB each.');
 const digests=await Promise.all(blobs.map(sha)),key=galleryKey(actor,domain,scope),semantic={...payload};
 if(generatedClock)delete semantic.starts_at;
 const signature=JSON.stringify(normalized({payload:semantic,images:blobs.map((b,i)=>({digest:digests[i],mime:b.type,bytes:b.size}))}));
 const running=inFlight.get(key);if(running){if(readGallery(actor,domain,scope)?.signature!==signature)throw new Error('A different activity is still publishing.');return running;}
 const job=(async()=>{
  const guard=await beginProfileSession(actor);
  try{
   let draft=readGallery(actor,domain,scope);
   if(draft){
    const prior=await status(actor,draft.ids[0]);await guard.assertCurrent();
    if(prior?.state==='attached')return prior.receipt;
    const states=await Promise.all(draft.ids.map(id=>status(actor,id)));
    await guard.assertCurrent();
    if(draft.signature!==signature||states.some(s=>s?.state==='cleaning'||s?.state==='cleaned')){
      for(const id of draft.ids)await cleanup(actor,id,guard);
      draft=null;
    }
   }
   if(!draft){const ids=blobs.map(()=>crypto.randomUUID());draft={ids,signature,payload:{...payload,gallery_ids:ids}};}
   localStorage.setItem(key,JSON.stringify(draft));
   for(let i=0;i<blobs.length;i++){
    await guard.assertCurrent();
    const begun=await supabase.rpc('r10_begin_media',{p_actor:actor,p_id:draft.ids[i],p_domain:domain,p_payload:draft.payload,p_mime:blobs[i].type,p_bytes:blobs[i].size,p_digest:digests[i]});
    if(begun.error||!begun.data)throw begun.error||new Error('Media upload unavailable.');
    const intent=begun.data as Intent;
    if(intent.state==='attached'){const saved=await status(actor,draft.ids[0]);await guard.assertCurrent();if(saved?.state==='attached')return saved.receipt;}
    if(intent.state!=='staged')throw new Error('Selected photo is no longer attachable.');
    try{await stageOwnedImage(actor,intent,blobs[i],digests[i],guard);}catch(e:any){
     if(e?.message==='Selected photo upload was not confirmed.')for(const id of draft.ids)await cleanup(actor,id,guard).catch(()=>undefined);
     throw e;
    }
   }
   await guard.assertCurrent();
   const result=await supabase.rpc(domain==='meetup'?'a01_finalize_activity_gallery':'e01_finalize_event_gallery',{p_actor:actor,p_ids:draft.ids}).then(r=>r,error=>({data:null,error}));
   await guard.assertCurrent();
   if(result.error||!result.data){
    const saved=await status(actor,draft.ids[0]).catch(()=>null);await guard.assertCurrent();
    if(saved?.state==='attached')return saved.receipt;
    if(definite(result.error))for(const id of draft.ids)await cleanup(actor,id,guard).catch(()=>undefined);
    throw result.error||new Error('Publication unconfirmed. Retry the same selection.');
   }
   return result.data;
  }finally{guard.dispose();}
 })();
 inFlight.set(key,job);
 try{return await job;}finally{if(inFlight.get(key)===job)inFlight.delete(key);}
}

// D10 keeps the established entry points. D11 uses the same shared lifecycle through D13.
export const recoverActivityGallery=(actor:string,scope:string)=>recoverGatheringGallery(actor,'meetup',scope);
export const acknowledgeActivityGallery=(actor:string,scope:string)=>acknowledgeGatheringGallery(actor,'meetup',scope);
export const cancelActivityGallery=(actor:string,scope:string)=>cancelGatheringGallery(actor,'meetup',scope);
export const publishActivityGallery=(actor:string,scope:string,payload:Payload,blobs:Blob[],generatedClock=false)=>publishGatheringGallery(actor,'meetup',scope,payload,blobs,generatedClock);
