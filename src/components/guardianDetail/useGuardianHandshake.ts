import { useCallback,useEffect,useLayoutEffect,useRef,useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { VibeGuardian } from '../../domains/d06_trails';
import { askForAccount, type UserProfile } from '../../domains/d01_auth';
import { initiateHandshake,acceptHandshake,declineHandshake,getHandshakeStatus,onHandshakeRequestChanged,type HandshakeSnapshot } from '../../domains/d22_handshake';

type View={key:string;snapshot:HandshakeSnapshot|null;fresh:boolean;loading:boolean};
export function useGuardianHandshake(guardian:VibeGuardian,currentUser:UserProfile|null,isSelf:unknown,onToast?:(message:string)=>void) {
  const [session,setSession]=useState<{actor:string|null|undefined;epoch:number}>({actor:undefined,epoch:0});
  const sessionRef=useRef(session);
  const [view,setView]=useState<View|null>(null);
  const [busy,setBusy]=useState(false);
  const profile=currentUser?.id;
  const key=JSON.stringify([session.actor,session.epoch,profile,guardian.id]);
  const keyRef=useRef(key), live=useRef(false), latest=useRef(0), command=useRef(0), pending=useRef(false);

  useLayoutEffect(()=>{
    if(keyRef.current!==key){keyRef.current=key;++latest.current;++command.current;pending.current=false;setView(null);setBusy(false);}
  },[key]);
  useEffect(()=>{
    live.current=true;
    try { localStorage.removeItem('vq_handshakes_store'); } catch {}
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event,s)=>{
      const actor=s?.user.id??null;
      if(actor!==sessionRef.current.actor||event==='SIGNED_OUT'){
        sessionRef.current={actor,epoch:sessionRef.current.epoch+1};
        ++latest.current;++command.current;pending.current=false;
        setView(null);setBusy(false);setSession(sessionRef.current);
      }
    });
    return ()=>{live.current=false;++latest.current;++command.current;subscription.unsubscribe();};
  },[]);
  const refresh=useCallback(async()=>{
    const actor=session.actor;
    if(!actor||!profile||isSelf||sessionRef.current.epoch!==session.epoch||!live.current||keyRef.current!==key)return;
    const run=++latest.current;
    const valid=()=>live.current&&keyRef.current===key&&sessionRef.current.epoch===session.epoch&&run===latest.current;
    // A refresh cannot grant authority on an old snapshot while waiting for the server.
    setView(old=>({key,snapshot:old?.key===key?old.snapshot:null,fresh:false,loading:true}));
    try{
      const snapshot=await getHandshakeStatus(profile,guardian.id,actor);
      if(valid())setView({key,snapshot,fresh:true,loading:false});
    }catch{
      if(valid())setView(old=>({key,snapshot:old?.key===key?old.snapshot:null,fresh:false,loading:false}));
    }
  },[session,profile,guardian.id,isSelf,key]);
  useEffect(()=>{void refresh();},[refresh]);
  useEffect(()=>onHandshakeRequestChanged(()=>void refresh()),[refresh]);
  useEffect(()=>{
    const focus=()=>{void refresh();};
    window.addEventListener('focus',focus);window.addEventListener('online',focus);
    return ()=>{window.removeEventListener('focus',focus);window.removeEventListener('online',focus);};
  },[refresh]);
  const visible=view?.key===key&&session.actor?view:null;
  const snapshot=visible?.snapshot;
  const canAct=Boolean(visible?.fresh&&snapshot&&!isSelf&&session.actor&&profile);
  const perform=async(action:'request'|'accept'|'decline')=>{
    if(!session.actor){if(session.actor===null)askForAccount();return;}
    if(!profile||!canAct||pending.current||keyRef.current!==key||sessionRef.current.epoch!==session.epoch)return;
    const actor=session.actor;
    const run=++command.current;
    pending.current=true;setBusy(true);++latest.current;
    setView(old=>old?.key===key?{...old,fresh:false}:old);
    const valid=()=>live.current&&keyRef.current===key&&sessionRef.current.epoch===session.epoch&&command.current===run;
    try{
      const record=snapshot?.handshake;
      const res=action==='request'?await initiateHandshake(profile,guardian.id,actor):
        record?await (action==='accept'?acceptHandshake:declineHandshake)(record.id,record.guardian_id,actor):{success:false,error:'Handshake unavailable.'};
      if(!valid())return;
      onToast?.(res.success?'Handshake status updated.':res.error||'Handshake was not saved.');
      await refresh();
    }catch {if(valid()){onToast?.('Handshake unavailable.');await refresh();}}
    finally {if(valid()){pending.current=false;setBusy(false);}}
  };
  return {
    handshakeStatus:snapshot?.status??'none',handshakeLoading:busy||Boolean(visible?.loading)||session.actor===undefined,
    unavailable:Boolean(session.actor&&profile&&!isSelf&&!visible?.fresh&&!visible?.loading),
    canAct,eligible:Boolean(visible?.fresh&&snapshot?.eligible),reviewActor:session.actor??undefined,reviewKey:key,
    handleHandshakeAction:()=>perform('request'),handleAcceptHandshake:()=>perform('accept'),handleDeclineHandshake:()=>perform('decline'),
  };
}
