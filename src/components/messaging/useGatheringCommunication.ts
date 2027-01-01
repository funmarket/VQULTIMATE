import {useEffect,useRef,useState} from 'react';
import {GATHERING_PAGE_SIZE,readGathering,resolveGatheringActor,sendGathering,watchGathering,nextGatheringIntent,type GatheringKind,type GatheringIntent,type GatheringPage} from '../../domains/d14_messaging';
import {onHiddenPeopleChanged} from '../../domains/d21_safety';

export function useGatheringCommunication(profileId:string,kind:GatheringKind,id:string){
 const [page,setPage]=useState<GatheringPage|null>(null),[error,setError]=useState<string|null>(null),[live,setLive]=useState(false),[sendError,setSendError]=useState<string|null>(null);
 const [busy,setBusy]=useState(false),[draft,setDraft]=useState(''),[more,setMore]=useState(false);
 const session=useRef<{actor:string;valid:boolean;read:number;running:boolean;queued:boolean}|null>(null);
 const intent=useRef<GatheringIntent|null>(null),pageRef=useRef<GatheringPage|null>(null);
 const sendBusy=useRef(false);
 const current=(s:NonNullable<typeof session.current>)=>s.valid&&session.current===s;
 const apply=(next:GatheringPage|null)=>{pageRef.current=next;setPage(next);};
 const refresh=async(s=session.current)=>{
  if(!s||!current(s))return;
  if(s.running){s.queued=true;return;}
  s.running=true;
  const seq=++s.read;
  try{
   const next=await readGathering(s.actor,kind,id);
   if(!current(s)||seq!==s.read)return;
   apply(next);setMore(next.messages.length===GATHERING_PAGE_SIZE);setError(null);
   if(intent.current&&next.messages.some(m=>m.id===intent.current?.id&&m.is_mine)){
    intent.current=null;setDraft('');setSendError(null);
   }
  }catch(e){if(current(s)&&seq===s.read){apply(null);setMore(false);setError(e instanceof Error?e.message:'Discussion unavailable.');}}
  finally{s.running=false;if(current(s)&&s.queued){s.queued=false;void refresh(s);}}
 };
 useEffect(()=>{
  let alive=true;let stop=()=>{};let removeHidden=()=>{};
  void resolveGatheringActor(profileId).then(actor=>{
   if(!alive)return;
   const s={actor,valid:true,read:0,running:false,queued:false};session.current=s;
   const invalidate=()=>{if(!current(s))return;s.valid=false;session.current=null;intent.current=null;setDraft('');apply(null);setBusy(false);setError('Account changed. Reopen the discussion.');};
   stop=watchGathering(actor,()=>void refresh(s),invalidate,setLive);
   removeHidden=onHiddenPeopleChanged(()=>{if(current(s)){apply(null);s.read++;void refresh(s);}});
   void refresh(s);
  }).catch(e=>{if(alive)setError(e instanceof Error?e.message:'Discussion unavailable.');});
  return()=>{alive=false;if(session.current)session.current.valid=false;session.current=null;stop();removeHidden();};
 },[profileId,kind,id]);
 useEffect(()=>{
  if(!page?.can_post)return;
  const remaining=Date.parse(page.ends_at)-Date.now();
  if(remaining<=0)return;
  const timer=setTimeout(()=>void refresh(),Math.min(2147483647,remaining+25));return()=>clearTimeout(timer);
 },[page?.ends_at,page?.can_post]);
 async function send(){
  const s=session.current;if(!s||!current(s)||!pageRef.current?.can_post||!draft.trim()||sendBusy.current)return;
  sendBusy.current=true;setBusy(true);setSendError(null);
  const command=nextGatheringIntent(intent.current,draft);intent.current=command;
  try{
   await sendGathering(s.actor,kind,id,command);
   if(!current(s))return;
   intent.current=null;setDraft('');setSendError(null);await refresh(s);
  }catch(e){if(current(s)){setSendError(e instanceof Error?e.message:'Message not confirmed. Retry.');void refresh(s);}}
  finally{sendBusy.current=false;if(current(s))setBusy(false);}
 }
 async function loadEarlier(){
  const s=session.current,first=pageRef.current?.messages[0];if(!s||!first||!current(s)||s.running||sendBusy.current)return;
  const seq=++s.read;s.running=true;setBusy(true);
  try{
   const previous=await readGathering(s.actor,kind,id,first);
   if(!current(s)||seq!==s.read||s.queued)return;
   const latest=pageRef.current;if(!latest)return;
   const seen=new Set(latest.messages.map(m=>m.id));
   const combined=[...previous.messages.filter(m=>!seen.has(m.id)),...latest.messages];
   apply({...latest,can_post:previous.can_post,messages:combined.slice(-200)});
   setMore(previous.messages.length===GATHERING_PAGE_SIZE&&combined.length<200);
  }catch(e){if(current(s)){apply(null);setMore(false);setError(e instanceof Error?e.message:'Discussion unavailable.');}}
  finally{s.running=false;if(current(s)){setBusy(false);if(s.queued){s.queued=false;void refresh(s);}}}
 }
 return {page,error:error||sendError,live,busy,draft,setDraft,send,more,loadEarlier,retry:()=>void refresh()};
}
