import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';

/** Session scope invalidation before stale D01 profile data can expose suggestion or review state. */
export function useSuggestionSession(){
 const [session,setSession]=useState<{actor:string|null|undefined;epoch:number}>({actor:undefined,epoch:0});
 const ref=useRef(session),live=useRef(false);
 useEffect(()=>{
  live.current=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{
   const actor=next?.user.id??null;
   if(live.current&&ref.current.actor!==actor){ref.current={actor,epoch:ref.current.epoch+1};setSession(ref.current);}
  });
  return()=>{live.current=false;subscription.unsubscribe();};
 },[]);
 const isCurrent=useCallback(()=>live.current&&ref.current.actor===session.actor&&ref.current.epoch===session.epoch,[session]);
 return {...session,isCurrent};
}
