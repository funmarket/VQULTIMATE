import {useEffect,useRef,useState} from 'react';
import {GATHERING_HISTORY_LIMIT,readGathering,resolveGatheringActor,sendGathering,watchGathering,nextGatheringIntent,type GatheringCursor,type GatheringKind,type GatheringIntent,type GatheringPage} from '../../domains/d14_messaging';
import {onHiddenPeopleChanged} from '../../domains/d21_safety';

type Session={actor:string;valid:boolean;read:number;running:boolean;queued:boolean;sending:boolean;floor:GatheringCursor|null;wantEarlier:boolean};

export function useGatheringCommunication(profileId:string,kind:GatheringKind,id:string){
 const [page,setPage]=useState<GatheringPage|null>(null),[error,setError]=useState<string|null>(null),[live,setLive]=useState(false),[sendError,setSendError]=useState<string|null>(null);
 const [sending,setSending]=useState(false),[loadingEarlier,setLoadingEarlier]=useState(false),[draft,setDraft]=useState('');
 const session=useRef<Session|null>(null);
 const intent=useRef<GatheringIntent|null>(null),pageRef=useRef<GatheringPage|null>(null);
 const current=(s:Session)=>s.valid&&session.current===s;
 const apply=(next:GatheringPage|null)=>{pageRef.current=next;setPage(next);};
 const refresh=async(s=session.current)=>{
  if(!s||!current(s))return;
  if(s.running){s.queued=true;return;}
  s.running=true;
  const seq=++s.read,expand=s.wantEarlier;
  s.wantEarlier=false;
  try{
   const next=await readGathering(s.actor,kind,id,{floor:s.floor,expand});
   if(!current(s))return;
   if(seq!==s.read||s.queued){if(expand)s.wantEarlier=true;return;}
   // The server reauthorizes the complete bounded window, including older
   // rows. Never refill from a previous projection after an invalidation.
   if(s.floor||expand)s.floor=next.messages[0]||s.floor;
   apply(next);setError(null);
   if(intent.current&&next.messages.some(m=>m.id===intent.current?.id&&m.is_mine)){
    intent.current=null;setDraft('');setSendError(null);
   }
  }catch(e){
   if(current(s)&&seq===s.read){apply(null);setError(e instanceof Error?e.message:'Discussion unavailable.');}
  }finally{
   s.running=false;
   if(current(s)){
    if(!s.wantEarlier)setLoadingEarlier(false);
    if(s.queued||s.wantEarlier){s.queued=false;void refresh(s);}
   }
  }
 };
 useEffect(()=>{
  let alive=true;let stop=()=>{};let removeHidden=()=>{};
  apply(null);intent.current=null;setDraft('');setSending(false);setLoadingEarlier(false);setError(null);setSendError(null);setLive(false);
  void resolveGatheringActor(profileId).then(actor=>{
   if(!alive)return;
   const s:Session={actor,valid:true,read:0,running:false,queued:false,sending:false,floor:null,wantEarlier:false};session.current=s;
   const invalidate=()=>{if(!current(s))return;s.valid=false;session.current=null;intent.current=null;setDraft('');apply(null);setSending(false);setLoadingEarlier(false);setLive(false);setSendError(null);setError('Account changed. Reopen the discussion.');};
   stop=watchGathering(actor,()=>void refresh(s),invalidate,ok=>{if(current(s))setLive(ok);},()=>{if(current(s)&&s.running)s.read++;});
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
  const s=session.current;if(!s||!current(s)||!pageRef.current?.can_post||!draft.trim()||s.sending)return;
  s.sending=true;setSending(true);setSendError(null);
  const command=nextGatheringIntent(intent.current,draft);intent.current=command;
  try{
   await sendGathering(s.actor,kind,id,command);
   if(!current(s))return;
   intent.current=null;setDraft('');setSendError(null);await refresh(s);
  }catch(e){if(current(s)){setSendError(e instanceof Error?e.message:'Message not confirmed. Retry.');void refresh(s);}}
  finally{s.sending=false;if(current(s))setSending(false);}
 }
 function loadEarlier(){
  const s=session.current,shown=pageRef.current,first=shown?.messages[0];
  if(!s||!shown||!first||!current(s)||s.sending||s.wantEarlier||!shown.has_more||shown.messages.length>=GATHERING_HISTORY_LIMIT)return;
  s.floor={created_at:first.created_at,id:first.id};s.wantEarlier=true;setLoadingEarlier(true);void refresh(s);
 }
 const limitReached=!!page?.has_more&&page.messages.length>=GATHERING_HISTORY_LIMIT;
 return {page,error:error||sendError,live,busy:sending||loadingEarlier,draft,setDraft,send,more:!!page?.has_more&&!limitReached,limitReached,loadEarlier,retry:()=>void refresh()};
}
