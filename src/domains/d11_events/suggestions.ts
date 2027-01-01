import {supabase} from '../../lib/supabase';
import {beginProfileSession,toAuthId} from '../d01_auth';
import type {SuggestionCategory} from './types';

export type SuggestionStatus='pending'|'reviewed'|'dismissed';
export type SuggestionDecision=Exclude<SuggestionStatus,'pending'>;
export type SuggestionInput={category:SuggestionCategory;title:string;details:string};
export type SuggestionReceipt=SuggestionInput&{id:string;intent_id:string;status:SuggestionStatus;created_at:string;reviewed_at:string|null};
export type SuggestionCursor={created_at:string;id:string};
export type SuggestionDraft={intent:string;input:SuggestionInput};
export class SuggestionRefusedError extends Error{
 constructor(){super('Suggestion was refused. Edit the fields or try again.');this.name='SuggestionRefusedError';}
}
function definitiveRefusal(error:unknown){
 return !!error&&typeof error==='object'&&'code' in error&&['22023','42501','P0001'].includes(String(error.code));
}
export const SUGGESTION_PAGE_SIZE=50;
const categories=['place','event','vibe'];
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const draftKey=(actor:string)=>'vq:sv01:'+actor;
export function normalizeSuggestion(input:SuggestionInput):SuggestionInput{
 const result={category:input.category,title:input.title.trim(),details:input.details.trim()};
 if(!categories.includes(result.category)||result.title.length<3||result.title.length>120||result.details.length<10||result.details.length>1000)throw Error('Enter a title of 3–120 characters and details of 10–1000 characters.');
 return result;
}
function isReceipt(row:any):row is SuggestionReceipt{
 return !!row&&typeof row.id==='string'&&uuid.test(row.id)&&typeof row.intent_id==='string'&&uuid.test(row.intent_id)&&categories.includes(row.category)&&typeof row.title==='string'&&typeof row.details==='string'&&['pending','reviewed','dismissed'].includes(row.status)&&typeof row.created_at==='string'&&Number.isFinite(Date.parse(row.created_at))&&(row.reviewed_at===null||typeof row.reviewed_at==='string');
}
function matches(draft:SuggestionDraft,receipt:SuggestionReceipt){
 return receipt.intent_id===draft.intent&&receipt.category===draft.input.category&&receipt.title===draft.input.title&&receipt.details===draft.input.details;
}
function sameInput(a:SuggestionInput,b:SuggestionInput){
 return a.category===b.category&&a.title===b.title&&a.details===b.details;
}
/** The draft is a recovery key and pending payload, not a saved suggestion. Never read another actor's key. */
function draftFor(actor:string):SuggestionDraft|null{
 const raw=localStorage.getItem(draftKey(actor));
 if(!raw)return null;
 try{
  const draft=JSON.parse(raw);
  if(!draft||typeof draft.intent!=='string'||!uuid.test(draft.intent)||!draft.input)throw Error('Invalid draft.');
  const normalized=normalizeSuggestion(draft.input);
  if(!sameInput(normalized,draft.input))throw Error('Invalid draft.');
  return {intent:draft.intent,input:normalized};
 }catch{throw Error('Suggestion recovery unavailable. Keep your existing draft.');}
}
function forgetDraft(actor:string,draft:SuggestionDraft){
 if(draftFor(actor)?.intent===draft.intent)localStorage.removeItem(draftKey(actor));
}
async function ownerGuard(profileId:string,actor:string){
 if(await toAuthId(profileId)!==actor)throw Error('Account changed. Sign in again.');
 return beginProfileSession(actor);
}
type Guard=Awaited<ReturnType<typeof beginProfileSession>>;
async function getOwn(guard:Guard,intent:string):Promise<SuggestionReceipt|null>{
 await guard.assertCurrent();
 const {data,error}=await supabase.rpc('sv01_get_own',{p_actor:guard.actor,p_intent:intent});
 await guard.assertCurrent();if(error||(data!==null&&(!isReceipt(data)||data.intent_id!==intent)))throw error||Error('Suggestion receipt unavailable.');
 return data;
}
/** Resume interrupted publication, including a commitment whose acknowledgement was lost. */
export async function recoverSuggestion(profileId:string,actor:string):Promise<{draft:SuggestionDraft|null;receipt:SuggestionReceipt|null;unavailable?:boolean}>{
 const guard=await ownerGuard(profileId,actor);
 try{
  await guard.assertCurrent();
  const draft=draftFor(actor);if(!draft)return {draft:null,receipt:null};
  try{
   const receipt=await getOwn(guard,draft.intent);
   if(receipt&&!matches(draft,receipt))throw Error('Suggestion receipt does not match the saved draft.');
   // Retain the recovery key until the person acknowledges a visible receipt.
   return {draft:receipt?null:draft,receipt};
  }catch{
   await guard.assertCurrent();
   return {draft,receipt:null,unavailable:true};
  }
 }finally{guard.dispose();}
}
/** Replays with the same intent and same canonical payload. Never replaces an unresolved intent. */
export async function submitSuggestion(profileId:string,actor:string,input:SuggestionInput):Promise<SuggestionReceipt>{
 const normalized=normalizeSuggestion(input),guard=await ownerGuard(profileId,actor);
 try{
  await guard.assertCurrent();
  let draft=draftFor(actor);
  const newlyCreated=!draft;
  if(draft){
   if(!sameInput(draft.input,normalized))throw Error('Retry the existing suggestion before starting another.');
   const prior=await getOwn(guard,draft.intent);
   if(prior){if(!matches(draft,prior))throw Error('Suggestion receipt does not match the saved draft.');return prior;}
  }else{
   draft={intent:crypto.randomUUID(),input:normalized};
   // Do not attempt a publication without a recoverable intent.
   localStorage.setItem(draftKey(actor),JSON.stringify(draft));
  }
  await guard.assertCurrent();
  const result=await supabase.rpc('sv01_submit',{p_actor:actor,p_intent:draft.intent,p_category:draft.input.category,p_title:draft.input.title,p_details:draft.input.details}).then(r=>r,error=>({data:null,error}));
  await guard.assertCurrent();
  let receipt:SuggestionReceipt|null;
  if(result.error||!isReceipt(result.data)||!matches(draft,result.data)){
   receipt=await getOwn(guard,draft.intent);
   if(!receipt){
    // The first request's explicit server refusal plus exact absence proves it was not saved.
    // An older uncertain request may still be executing; keep that intent instead of discarding it.
    if(newlyCreated&&definitiveRefusal(result.error)){await guard.assertCurrent();forgetDraft(actor,draft);throw new SuggestionRefusedError();}
    throw Error('Submission not confirmed. Retry the same suggestion.');
   }
   if(!matches(draft,receipt))throw Error('Submission not confirmed. Retry the same suggestion.');
  }else receipt=result.data;
  await guard.assertCurrent();
  return receipt;
 }finally{guard.dispose();}
}
/** Local acknowledgement only: receipt came from guarded canonical readback.
 *  Closing an unresolved form is never acknowledgement, and an old receipt
 *  must not erase a newer intent from another tab.
 */
export async function acknowledgeSuggestion(profileId:string,actor:string,receipt:SuggestionReceipt):Promise<void>{
 const guard=await ownerGuard(profileId,actor);
 try{
  await guard.assertCurrent();
  const draft=draftFor(actor);
  if(draft&&matches(draft,receipt))forgetDraft(actor,draft);
 }finally{guard.dispose();}
}
/** Invoked only after the account deletion service confirms erasure of this captured actor. */
export function clearErasedSuggestionDraft(actor:string):void{
 try{localStorage.removeItem(draftKey(actor));}catch{/* Account erasure remains confirmed if storage is inaccessible. */}
}
function validatePage(data:unknown,owner:boolean):SuggestionReceipt[]{
 if(!Array.isArray(data)||data.length>SUGGESTION_PAGE_SIZE||!data.every(isReceipt)||(!owner&&data.some(row=>row.status!=='pending')))throw Error('Suggestions unavailable.');
 return data;
}
export async function fetchOwnSuggestions(profileId:string,actor:string,cursor?:SuggestionCursor):Promise<SuggestionReceipt[]>{
 const guard=await ownerGuard(profileId,actor);
 try{
  const {data,error}=await supabase.rpc('sv01_list_own',{p_actor:guard.actor,p_before:cursor?.created_at??null,p_before_id:cursor?.id??null});
  await guard.assertCurrent();if(error)throw error;return validatePage(data,true);
 }finally{guard.dispose();}
}
export async function fetchSuggestionReviewQueue(actor:string,cursor?:SuggestionCursor):Promise<SuggestionReceipt[]>{
 const guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('sv01_review_queue',{p_actor:guard.actor,p_before:cursor?.created_at??null,p_before_id:cursor?.id??null});
  await guard.assertCurrent();if(error)throw error;return validatePage(data,false);
 }finally{guard.dispose();}
}
export async function reviewSuggestion(actor:string,id:string,decision:SuggestionDecision):Promise<SuggestionReceipt>{
 const guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('sv01_review',{p_actor:guard.actor,p_id:id,p_decision:decision});
  await guard.assertCurrent();
  if(error||!isReceipt(data)||data.id!==id||data.status!==decision)throw error||Error('Review not confirmed.');
  return data;
 }finally{guard.dispose();}
}
