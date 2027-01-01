import React,{useCallback,useEffect,useRef,useState} from 'react';
import {fetchSuggestionReviewQueue,reviewSuggestion,useSuggestionSession,SUGGESTION_PAGE_SIZE,type SuggestionDecision,type SuggestionReceipt} from '../../domains/d11_events';

const button='rounded-xl px-3 py-2 min-h-10 text-xs font-bold disabled:opacity-40';
function ReviewList({actor,isCurrent}:{actor:string;isCurrent:()=>boolean}){
 const [rows,setRows]=useState<SuggestionReceipt[]>([]);
 const [status,setStatus]=useState<'loading'|'ready'|'unavailable'>('loading'),[error,setError]=useState<string|null>(null);
 const [hasMore,setHasMore]=useState(false),[busy,setBusy]=useState(false);
 const mounted=useRef(false),working=useRef(false),run=useRef(0),cursor=useRef<SuggestionReceipt|null>(null);
 const valid=useCallback(()=>mounted.current&&isCurrent(),[isCurrent]);
 const load=useCallback(async(more=false)=>{
  if(!valid())return;
  const current=++run.current,after=more?cursor.current:undefined;setStatus('loading');
  try{
   const result=await fetchSuggestionReviewQueue(actor,after?{created_at:after.created_at,id:after.id}:undefined);
   if(!valid()||run.current!==current)return;
   setRows(old=>more?[...new Map([...old,...result].map(row=>[row.id,row])).values()]:result);
   cursor.current=result[result.length-1]||null;setHasMore(result.length===SUGGESTION_PAGE_SIZE);setStatus('ready');
  }catch{if(valid()&&run.current===current){setRows([]);setHasMore(false);setStatus('unavailable');}}
 },[actor,valid]);
 useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false;run.current++;};},[load]);
 async function decide(id:string,decision:SuggestionDecision){
  if(!valid()||working.current||status!=='ready')return;
  working.current=true;setBusy(true);setError(null);
  try{await reviewSuggestion(actor,id,decision);if(valid())await load();}
  catch{if(valid()){setError('Review not confirmed. Check the refreshed queue before retrying.');await load();}}
  finally{working.current=false;if(valid())setBusy(false);}
 }
 return <>
  {error&&<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{error}</p>}
  {status==='loading'?<p role="status" className="text-sm">Loading suggestion queue…</p>:status==='unavailable'?<p role="alert" className="text-sm">Suggestions unavailable. <button type="button" className="underline font-bold" onClick={()=>void load()}>Retry suggestions</button></p>:<>
   {rows.length===0?<p className="text-sm">No pending suggestions.</p>:<ul className="divide-y divide-[#E4E6EB] dark:divide-neutral-800">{rows.map(row=><li key={row.id} className="py-3 space-y-2">
    <p className="text-sm font-bold break-words">{row.title}</p><p className="text-xs text-[#65676B] dark:text-neutral-400">{row.category} · {new Date(row.created_at).toLocaleString()}</p>
    <p className="text-xs whitespace-pre-wrap break-words">{row.details}</p>
    <div className="flex flex-wrap gap-2"><button type="button" disabled={busy} className={button+' bg-[#0866FF] text-white'} onClick={()=>void decide(row.id,'reviewed')}>Mark reviewed</button>
     <button type="button" disabled={busy} className={button+' border border-[#DBDBDB] dark:border-neutral-700'} onClick={()=>void decide(row.id,'dismissed')}>Dismiss</button></div>
   </li>)}</ul>}
   <div className="flex gap-2 flex-wrap"><button type="button" className={button} disabled={busy} onClick={()=>void load()}>Refresh suggestions</button>{hasMore&&<button type="button" className={button} disabled={busy} onClick={()=>void load(true)}>Load more suggestions</button>}</div>
  </>}
 </>;
}
export function SuggestionReviewPanel(){
 const session=useSuggestionSession();
 return <section className="space-y-3 border-t border-[#E4E6EB] dark:border-neutral-800 pt-4" aria-label="Pending suggestions">
  <h4 className="text-sm font-bold">Pending suggestions</h4>
  <p className="text-xs text-[#65676B] dark:text-neutral-400">Private review only. These decisions do not publish content.</p>
  {session.actor===undefined?<p role="status">Loading account…</p>:!session.actor?<p role="alert">Suggestions unavailable.</p>:<ReviewList key={session.actor+':'+session.epoch} actor={session.actor} isCurrent={session.isCurrent}/>}
 </section>;
}
