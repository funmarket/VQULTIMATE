import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { acknowledgeSuggestion,fetchOwnSuggestions, normalizeSuggestion, recoverSuggestion, submitSuggestion, useSuggestionSession, SUGGESTION_PAGE_SIZE,
 SuggestionRefusedError,type SuggestionCategory,type SuggestionReceipt,type SuggestionDraft } from '../domains/d11_events';
import {useDialogKeyboard} from '../lib/useDialogKeyboard';

export type SuggestionMode='submit'|'history';
const statusLabel={pending:'Pending review',reviewed:'Reviewed',dismissed:'Dismissed'};
const action='rounded-xl border border-[#DBDBDB] dark:border-neutral-700 px-3 py-2 text-xs font-bold min-h-10';
function Receipt({row}:{row:SuggestionReceipt}){
 return <article className="rounded-xl border border-[#DBDBDB] dark:border-neutral-700 p-3 space-y-1">
  <p className="font-bold break-words">{row.title}</p>
  <p className="text-xs"><span>{row.category[0].toUpperCase()+row.category.slice(1)}</span> · <span>{statusLabel[row.status]}</span></p>
  <p className="text-xs whitespace-pre-wrap break-words">{row.details}</p>
  <p className="text-xs text-[#65676B] dark:text-neutral-400">Submitted {new Date(row.created_at).toLocaleString()}</p>
  {row.reviewed_at&&<p className="text-xs text-[#65676B] dark:text-neutral-400">Decision {new Date(row.reviewed_at).toLocaleString()}</p>}
  <p className="text-xs text-[#65676B] dark:text-neutral-400 break-all">Receipt: {row.id}</p>
 </article>;
}
interface SuggestVibeModalProps {profileId:string;initialMode?:SuggestionMode;onClose:()=>void}
interface ContentProps extends SuggestVibeModalProps{actor:string;isCurrent:()=>boolean;onVisibleReceipt:(receipt:SuggestionReceipt|null)=>void}
function SuggestionContent({profileId,actor,isCurrent,initialMode='submit',onClose,onVisibleReceipt}:ContentProps){
 const [mode,setMode]=useState<SuggestionMode>(initialMode);
 const [title,setTitle]=useState(''),[description,setDescription]=useState(''),[category,setCategory]=useState<SuggestionCategory>('place');
 const [draft,setDraft]=useState<SuggestionDraft|null>(null),[receipt,setReceipt]=useState<SuggestionReceipt|null>(null);
 const [recovery,setRecovery]=useState<'loading'|'ready'|'unavailable'>('loading'),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const [rows,setRows]=useState<SuggestionReceipt[]>([]),[history,setHistory]=useState<'loading'|'ready'|'unavailable'>('loading');
 const [hasMore,setHasMore]=useState(false);
 const historyCursor=useRef<SuggestionReceipt|null>(null),historySequence=useRef(0);
 const mounted=useRef(false),working=useRef(false);
 const valid=useCallback(()=>mounted.current&&isCurrent(),[isCurrent]);
 const applyRecovery=useCallback((result:Awaited<ReturnType<typeof recoverSuggestion>>)=>{
  setDraft(result.draft);setReceipt(result.receipt);
  if(result.draft){setTitle(result.draft.input.title);setDescription(result.draft.input.details);setCategory(result.draft.input.category);}
  if(result.receipt){setTitle('');setDescription('');setCategory('place');}
  setRecovery('ready');
  setError(result.unavailable?'Submission not confirmed. Retry the same suggestion.':null);
 },[]);
 const recover=useCallback(async()=>{
  if(!valid()||working.current)return;
  setRecovery('loading');setError(null);
  try{const result=await recoverSuggestion(profileId,actor);if(valid())applyRecovery(result);}
  catch{if(valid()){setRecovery('unavailable');setError('Suggestion recovery unavailable. Please try again.');}}
 },[profileId,actor,valid,applyRecovery]);
 const loadHistory=useCallback(async(more=false)=>{
  if(!valid())return;
  const run=++historySequence.current,cursor=more?historyCursor.current:undefined;
  setHistory('loading');
  try{
   const result=await fetchOwnSuggestions(profileId,actor,cursor?{created_at:cursor.created_at,id:cursor.id}:undefined);
   if(!valid()||historySequence.current!==run)return;
   setRows(old=>more?[...new Map([...old,...result].map(row=>[row.id,row])).values()]:result);
   historyCursor.current=result[result.length-1]||null;setHasMore(result.length===SUGGESTION_PAGE_SIZE);setHistory('ready');
  }catch{if(valid()&&historySequence.current===run){setRows([]);setHasMore(false);setHistory('unavailable');}}
 },[actor,profileId,valid]);
 useEffect(()=>{mounted.current=true;void recover();return()=>{mounted.current=false;historySequence.current++;};},[recover]);
 useEffect(()=>{if(mode==='history')void loadHistory();},[mode,loadHistory]);
 useLayoutEffect(()=>{
  onVisibleReceipt(mode==='submit'?receipt:null);
  return()=>onVisibleReceipt(null);
 },[mode,receipt,onVisibleReceipt]);
 const another=async()=>{
  if(!receipt||!valid()||working.current)return;
  working.current=true;setBusy(true);setError(null);
  try{
   await acknowledgeSuggestion(profileId,actor,receipt);
   if(valid()){setReceipt(null);setDraft(null);setError(null);}
  }catch{if(valid())setError('Could not acknowledge your saved receipt. Retry before starting another suggestion.');}
  finally{working.current=false;if(valid())setBusy(false);}
 };
 const submit=async(event:React.FormEvent)=>{
  event.preventDefault();
  if(!valid()||working.current||recovery!=='ready')return;
  const input={category,title,details:description};
  try{normalizeSuggestion(input);}catch(e){setError(e instanceof Error?e.message:'Check your suggestion.');return;}
  working.current=true;setBusy(true);setError(null);
  try{
   const saved=await submitSuggestion(profileId,actor,input);
   if(valid()){setReceipt(saved);setDraft(null);setTitle('');setDescription('');setCategory('place');}
  }catch(e){
   if(valid()&&e instanceof SuggestionRefusedError){setDraft(null);setReceipt(null);setRecovery('ready');setError(e.message);}
   else if(valid()){
    try{
     const result=await recoverSuggestion(profileId,actor);
     if(valid()){applyRecovery(result);if(!result.receipt)setError('Submission not confirmed. Retry the same suggestion.');}
    }catch{if(valid()){setError('Submission not confirmed. Your fields are retained.');setRecovery('unavailable');}}
   }
  }finally{working.current=false;if(valid())setBusy(false);}
 };
 return <>
  <div className="flex gap-2" role="group" aria-label="Suggestion view">
   <button type="button" className={action+' flex-1'} disabled={busy} aria-pressed={mode==='submit'} onClick={()=>setMode('submit')}>Submit suggestion</button>
   <button type="button" className={action+' flex-1'} disabled={busy} aria-pressed={mode==='history'} onClick={()=>setMode('history')}>My suggestions</button>
  </div>
  {mode==='history'?<section className="space-y-3" aria-label="My suggestions">
   <h3 className="font-bold">My suggestions</h3>
   {history==='loading'?<p role="status" className="text-sm">Loading suggestions…</p>:history==='unavailable'?<p role="alert" className="text-sm">Suggestions unavailable. <button type="button" className="underline font-bold" onClick={()=>void loadHistory()}>Retry suggestions</button></p>:<>
    {rows.length===0?<p className="text-sm">No suggestions yet.</p>:rows.map(row=><Receipt key={row.id} row={row}/>)}
    <div className="flex flex-wrap gap-2"><button type="button" className={action} onClick={()=>void loadHistory()}>Refresh suggestions</button>{hasMore&&<button type="button" className={action} onClick={()=>void loadHistory(true)}>Load more suggestions</button>}</div>
   </>}
  </section>:receipt?<section className="space-y-3" aria-label="Suggestion receipt">
    <h3 className="font-bold text-[#075CE5] dark:text-teal-300">Suggestion submitted</h3><p role="status" className="text-xs">Your private submission has been saved.</p><Receipt row={receipt}/>
    <p className="text-xs">Review does not publish a place, event or vibe.</p>
    {error&&<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{error}</p>}
    <button type="button" className={action} disabled={busy} onClick={()=>void another()}>Suggest another</button>
  </section>:<>
    {recovery==='loading'&&<p role="status" className="text-xs">Checking for an unfinished suggestion…</p>}
    {error&&<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{error}</p>}
    {recovery==='unavailable'&&<button type="button" onClick={()=>void recover()} className={action}>Retry submission</button>}
    {draft&&<p className="text-xs text-[#65676B] dark:text-neutral-300">An unfinished submission was recovered. Retry it to confirm the saved receipt.</p>}
        <form onSubmit={event => { void submit(event); }} className="space-y-3">
          <label className="block text-xs font-bold text-[#262626] dark:text-neutral-200">
            Category
            <select disabled={busy||!!draft||recovery!=='ready'} value={category} onChange={event => setCategory(event.target.value as SuggestionCategory)}
              className="mt-1 w-full rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-[#F0F2F5] dark:bg-neutral-950 p-3 text-sm text-[#050505] dark:text-white focus:outline-none focus:border-[#0866FF]">
              <option value="place">Place</option>
              <option value="event">Event</option>
              <option value="vibe">Vibe</option>
            </select>
          </label>
          <label className="block text-xs font-bold text-[#262626] dark:text-neutral-200">
            Title
            <input disabled={busy||!!draft||recovery!=='ready'} type="text" value={title} minLength={3} maxLength={120} required
              onChange={event => setTitle(event.target.value)}
              className="mt-1 w-full rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-[#F0F2F5] dark:bg-neutral-950 p-3 text-sm text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF]"
              placeholder="Name of the place, event or vibe" />
          </label>
          <label className="block text-xs font-bold text-[#262626] dark:text-neutral-200">
            Details
            <textarea disabled={busy||!!draft||recovery!=='ready'} value={description} minLength={10} maxLength={1000} required rows={4}
              onChange={event => setDescription(event.target.value)}
              className="mt-1 w-full resize-y rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-[#F0F2F5] dark:bg-neutral-950 p-3 text-sm text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF]"
              placeholder="What makes it worth exploring?" />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-[#EFEFEF] dark:bg-transparent text-[#050505] dark:text-white hover:bg-[#E4E6EB] dark:hover:bg-white/5 p-3 text-xs font-bold transition">Cancel</button>
            <button type="submit" disabled={busy||recovery!=='ready'} className="flex-1 rounded-xl bg-[#0866FF] hover:bg-[#075CE5] dark:bg-white dark:hover:bg-neutral-200 p-3 text-xs font-black text-white dark:text-neutral-950 disabled:opacity-50 transition">
              {busy?'Submitting…':'Submit for review'}
            </button>
          </div>
        </form>
  </>}
 </>;
}
export const SuggestVibeModal:React.FC<SuggestVibeModalProps>=({profileId,initialMode,onClose})=>{
 const session=useSuggestionSession();
 const visible=useRef<{profileId:string;actor:string;epoch:number;receipt:SuggestionReceipt}|null>(null);
 const closing=useRef(false);
 const onVisibleReceipt=useCallback((receipt:SuggestionReceipt|null)=>{
  if(receipt&&session.actor&&session.isCurrent())visible.current={profileId,actor:session.actor,epoch:session.epoch,receipt};
  else if(visible.current?.profileId===profileId&&visible.current.actor===session.actor&&visible.current.epoch===session.epoch)visible.current=null;
 },[profileId,session.actor,session.epoch,session.isCurrent]);
 const close=()=>{
  if(closing.current)return;
  const shown=visible.current;visible.current=null;
  if(shown&&shown.profileId===profileId&&shown.actor===session.actor&&shown.epoch===session.epoch&&session.isCurrent()){
   // Explicit close of the visible receipt acknowledges it; interrupted submissions keep the key.
   closing.current=true;
   void acknowledgeSuggestion(profileId,shown.actor,shown.receipt).catch(()=>{}).finally(()=>{
    closing.current=false;if(session.isCurrent())onClose();
   });
  }else onClose();
 };
 const dialogRef=useDialogKeyboard(close);
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/85 p-4 backdrop-blur-sm" role="presentation">
  <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="suggest-vibe-title"
     className="w-full max-w-sm max-h-[92dvh] overflow-y-auto space-y-4 rounded-3xl border border-[#DBDBDB] dark:border-fuchsia-500/60 bg-white dark:bg-[#1c1923] p-5 text-[#050505] dark:text-white shadow-2xl">
   <div className="flex items-center justify-between gap-3">
      <h2 id="suggest-vibe-title" className="text-xl font-black text-[#050505] dark:text-white">Suggest a Vibe</h2>
      <button type="button" onClick={close} aria-label="Close Suggest Vibe" data-dialog-initial-focus className="rounded-xl p-2 text-[#65676B] dark:text-neutral-300 hover:bg-[#EFEFEF] dark:hover:bg-white/10"><X className="h-5 w-5" /></button>
   </div>
   <p className="text-xs text-[#65676B] dark:text-neutral-300">Suggest a genuine place, upcoming event or vibe for private review. Suggestions are not automatically published.</p>
   {session.actor===undefined?<p role="status">Loading account…</p>:!session.actor?<p role="alert">Sign in again to submit or view your suggestions.</p>:
    <SuggestionContent key={JSON.stringify([profileId,session.actor,session.epoch])} profileId={profileId} initialMode={initialMode} actor={session.actor} isCurrent={session.isCurrent} onClose={close} onVisibleReceipt={onVisibleReceipt}/>}
  </div>
 </div>;
};
