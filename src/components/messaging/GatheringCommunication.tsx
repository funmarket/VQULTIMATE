import React,{useRef,useState,useEffect} from 'react';
import {createPortal} from 'react-dom';
import {MessageCircle,Megaphone,Send,X} from 'lucide-react';
import type {GatheringKind} from '../../domains/d14_messaging';
import {SafetyMenu} from '../safety/SafetySheet';
import {useGatheringCommunication} from './useGatheringCommunication';

export function GatheringCommunicationButton({kind,id,title,profileId,eligible}:{kind:GatheringKind;id:string;title:string;profileId?:string|null;eligible:boolean}){
 const scope=JSON.stringify([profileId,kind,id]);
 const [opened,setOpened]=useState<string|null>(null);
 if(!profileId||!eligible)return null;
 const Icon=kind==='activity'?MessageCircle:Megaphone;
 return <><button type="button" onClick={()=>setOpened(scope)} className="py-3 px-3 rounded-xl bg-[#E4E6EB] dark:bg-neutral-800 text-xs font-bold flex items-center gap-1">
  <Icon size={16}/>{kind==='activity'?'Group chat':'Announcements'}</button>
  {opened===scope&&<GatheringCommunicationModal key={scope} kind={kind} id={id} title={title} profileId={profileId} onClose={()=>setOpened(null)}/>}</>;
}
function GatheringCommunicationModal({kind,id,title,profileId,onClose}:{kind:GatheringKind;id:string;title:string;profileId:string;onClose:()=>void}){
 const chat=useGatheringCommunication(profileId,kind,id),end=useRef<HTMLDivElement>(null);
 const last=chat.page?.messages.at(-1)?.id;
 useEffect(()=>{if(last)end.current?.scrollIntoView({block:'nearest'});},[last]);
 const label=kind==='activity'?'Activity group chat':'Event announcements';
 return createPortal(<div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm grid place-items-center p-3">
  <section role="dialog" aria-modal="true" aria-label={label} className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-3xl bg-white dark:bg-neutral-900 p-4 gap-3 shadow-xl text-[#050505] dark:text-white" onKeyDown={e=>{if(e.key==='Escape')onClose();}}>
   <header className="flex items-start justify-between gap-2"><div><p className="text-xs font-bold text-[#075CE5] dark:text-teal-300">{label}</p><h2 className="font-black text-lg">{title}</h2><p className="text-xs text-[#65676B] dark:text-neutral-400">{kind==='activity'?'Host and joined members only':'Official updates from the organizer'}</p></div><button type="button" aria-label="Close communication" onClick={onClose} className="p-3 rounded-xl border border-[#DBDBDB] dark:border-neutral-700"><X size={18}/></button></header>
   {!chat.live&&<p className="text-xs text-[#65676B] dark:text-neutral-400">Live updates connecting. <button type="button" className="underline" onClick={chat.retry}>Refresh</button></p>}
   {chat.error&&<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{chat.error} <button type="button" className="underline" onClick={chat.retry}>Retry</button></p>}
   <div role="log" aria-label={label+' messages'} className="min-h-40 flex-1 overflow-y-auto space-y-3 p-2 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950">
    {!chat.page&&!chat.error&&<p role="status" className="text-sm">Loading…</p>}
    {chat.more&&<button type="button" disabled={chat.busy} className="w-full text-xs underline" onClick={()=>void chat.loadEarlier()}>Load earlier messages</button>}
    {chat.page?.messages.length===0&&<p className="text-sm text-[#65676B] dark:text-neutral-400">No {kind==='activity'?'messages':'announcements'} yet.</p>}
    {chat.page?.messages.map(m=><article key={m.id} className={'flex '+(m.is_mine?'justify-end':'justify-start')}><div className={'max-w-[85%] rounded-2xl px-3 py-2 space-y-1 '+(m.is_mine?'bg-[#E7F3FF] dark:bg-teal-950':'bg-white dark:bg-neutral-800')}>
     <div className="flex items-center justify-between gap-2 text-xs font-bold"><span>{m.is_mine?'You':m.sender_label}</span>{!m.is_mine&&<SafetyMenu subject={{type:'gathering_message',id:m.id}} person={m.sender_profile_id?{id:m.sender_profile_id,label:m.sender_label}:undefined}/>}</div>
     <p className="whitespace-pre-wrap break-words text-sm">{m.content}</p><time className="text-xs text-[#65676B] dark:text-neutral-400">{new Date(m.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</time>
    </div></article>)}<div ref={end}/>
   </div>
   {chat.page?.can_post?<form onSubmit={e=>{e.preventDefault();void chat.send();}} className="flex items-end gap-2"><textarea aria-label={kind==='activity'?'Message':'Announcement'} maxLength={2000} rows={2} disabled={chat.busy} value={chat.draft} onChange={e=>chat.setDraft(e.target.value)} placeholder={kind==='activity'?'Write a message…':'Write an official update…'} className="flex-1 min-w-0 rounded-2xl border border-[#DBDBDB] dark:border-neutral-700 bg-transparent p-3 text-sm resize-none"/><button type="submit" aria-label={kind==='activity'?'Send message':'Post announcement'} disabled={chat.busy||!chat.draft.trim()} className="rounded-2xl bg-[#0866FF] text-white p-3 disabled:opacity-50"><Send size={20}/></button></form>:chat.page?<p className="text-xs text-[#65676B] dark:text-neutral-400">{kind==='event'?'Only the authorized organizer can post announcements.':'This discussion is read-only.'}</p>:null}
  </section>
 </div>,document.body);
}
