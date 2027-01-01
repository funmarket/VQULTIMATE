import React,{lazy,Suspense,useState} from 'react';
import {MessageCircle,Megaphone} from 'lucide-react';
import type {GatheringKind} from '../../domains/d14_messaging';
const GatheringCommunicationModal=lazy(()=>import('./GatheringCommunicationModal').then(module=>({default:module.GatheringCommunicationModal})));

export function GatheringCommunicationButton({kind,id,title,profileId,eligible}:{kind:GatheringKind;id:string;title:string;profileId?:string|null;eligible:boolean}){
 const scope=JSON.stringify([profileId,kind,id]);
 const [opened,setOpened]=useState<string|null>(null);
 if(!profileId||!eligible)return null;
 const Icon=kind==='activity'?MessageCircle:Megaphone;
 return <><button type="button" onClick={()=>setOpened(scope)} className="py-3 px-3 rounded-xl bg-[#E4E6EB] dark:bg-neutral-800 text-xs font-bold flex items-center gap-1">
  <Icon size={16}/>{kind==='activity'?'Group chat':'Announcements'}</button>
  {opened===scope&&<Suspense fallback={<p role="status" className="text-xs">Loading discussion…</p>}><GatheringCommunicationModal key={scope} kind={kind} id={id} title={title} profileId={profileId} onClose={()=>setOpened(null)}/></Suspense>}</>;
}
