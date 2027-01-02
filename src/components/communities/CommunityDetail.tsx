import {useState} from 'react';
import {ArrowLeft, Globe2, LockKeyhole, MapPin, UsersRound} from 'lucide-react';
import {askForAccount} from '../../domains/d01_auth';
import type {Community,MembershipAction,ManagerAction} from '../../domains/d16_communities';
import {Avatar} from '../Avatar';
import {SafetyMenu} from '../safety/SafetySheet';
import {CommunityIcon} from './CommunityIcon';
import {CommunityRoster} from './CommunityRoster';
type Props={actor:string|null;c:Community;busy:boolean;revision:number;error:string;onBack:()=>void;onAction:(a:MembershipAction)=>void;onManage:(a:ManagerAction,target:string|null)=>void;onRefresh:()=>void};
const btn='min-h-11 rounded-xl px-3 font-black text-sm border border-[#DBDBDB] dark:border-neutral-700 disabled:opacity-50';
const primary=btn+' bg-[#0866FF] text-white dark:bg-orange-500 dark:text-neutral-950 border-transparent';
export function CommunityDetail({actor,c,busy,revision,error,onBack,onAction,onManage,onRefresh}:Props){
 const [tab,setTab]=useState<'overview'|'members'>('overview');
 const [confirmation,setConfirmation]=useState<{action:ManagerAction;target:string|null}|null>(null);
 const [leave,setLeave]=useState(false);
 const active=c.membership==='active';
 const memberAction=(a:MembershipAction)=>actor?onAction(a):askForAccount();
 const manage=(action:ManagerAction,target:string|null)=>['remove','ban','transfer','close','demote'].includes(action)?setConfirmation({action,target}):onManage(action,target);
 return <div className="space-y-3 pb-4">
  <div className="flex items-center justify-between gap-2"><button className="min-h-11 flex items-center gap-2 text-sm font-bold text-[#65676B] dark:text-neutral-400" onClick={onBack}><ArrowLeft className="w-4 h-4"/> Circles</button><div className="flex items-center gap-2"><button className="min-h-11 text-xs font-bold text-[#075CE5] dark:text-orange-300" onClick={onRefresh}>Refresh</button>{!c.closed_at&&<SafetyMenu subject={{type:'community',id:c.id}}/>}</div></div>
  <div className="bg-white dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-2xl overflow-hidden">
    <div className="min-h-36 p-4 flex items-center justify-between gap-2 bg-gradient-to-br from-[#E7F3FF] to-[#F0F2F5] dark:from-neutral-800 dark:to-neutral-950">
     <span className="w-20 h-20 rounded-3xl bg-white dark:bg-neutral-900 border border-blue-200 dark:border-neutral-700 text-[#075CE5] dark:text-sky-300 grid place-items-center"><CommunityIcon name={c.icon} className="w-10 h-10"/></span>
     <span className="bg-white dark:bg-neutral-900 rounded-full px-3 py-2 text-xs font-bold inline-flex gap-2 items-center">{c.privacy==='private'?<LockKeyhole className="w-4 h-4"/>:<Globe2 className="w-4 h-4"/>}{c.privacy==='private'?'Private':'Public'}</span>
    </div>
    <div className="p-4 space-y-3">
     <div><h1 className="text-2xl font-black leading-tight break-words">{c.name}</h1><p className="text-xs text-[#65676B] dark:text-neutral-400 break-all">@{c.handle}</p></div>
     <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-[#65676B] dark:text-neutral-400"><span className="inline-flex gap-1 items-center"><UsersRound className="w-4 h-4"/>{c.member_count} {c.member_count===1?'member':'members'}</span>{c.city&&<span className="inline-flex gap-1 items-center"><MapPin className="w-4 h-4"/>{c.city}</span>}<span>{c.category}</span></div>
     {c.founder&&<div className="flex items-center gap-2 text-xs"><Avatar src={c.founder.avatar} alt={c.founder.name} className="w-8 h-8 rounded-full"/><span><b>{c.founder.name}</b><br/><span className="text-[#65676B] dark:text-neutral-400">Community owner</span></span></div>}
     <div className="flex flex-wrap gap-2">
      {c.closed_at?<span role="status">Community closed</span>:c.role==='owner'?<button className={primary} onClick={()=>setTab('members')}>Manage community</button>:active?<button className={btn} disabled={busy} onClick={()=>setLeave(true)}>Leave community</button>:c.membership==='pending'?<><span className="min-h-11 inline-flex items-center text-xs font-bold text-[#65676B] dark:text-neutral-400">Request pending</span><button className={btn} disabled={busy} onClick={()=>memberAction('withdraw')}>Withdraw</button></>:c.membership==='invited'?<><button className={primary} disabled={busy} onClick={()=>memberAction('accept')}>Accept invitation</button><button className={btn} disabled={busy} onClick={()=>memberAction('decline')}>Decline</button></>:c.membership==='banned'?<span>Membership unavailable</span>:<button className={primary} disabled={busy} onClick={()=>memberAction(c.privacy==='private'?'request':'join')}>{busy?'Saving…':c.privacy==='private'?'Request membership':'Join community'}</button>}
     </div>
     {leave&&<div className="p-3 rounded-xl border border-[#DBDBDB] dark:border-neutral-800 space-y-2" role="group" aria-label="Confirm leave"><p className="text-sm">Leave this community? Your member-only access will end.</p><div className="flex flex-wrap gap-2"><button className={btn+' text-red-700 dark:text-red-300'} disabled={busy} onClick={()=>{setLeave(false);memberAction('leave')}}>Confirm leave</button><button className={btn} onClick={()=>setLeave(false)}>Keep membership</button></div></div>}
    </div>
  </div>
  {error&&<div role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</div>}
  <div className="grid grid-cols-2 bg-[#E4E6EB] dark:bg-neutral-900 p-1 rounded-xl gap-1" aria-label="Community details">{(['overview','members'] as const).map(t=><button type="button" key={t} onClick={()=>setTab(t)} aria-pressed={tab===t} className={'min-h-11 capitalize rounded-lg font-bold text-sm '+(tab===t?'bg-white dark:bg-neutral-800 shadow-sm':'text-[#65676B] dark:text-neutral-400')}>{t}</button>)}</div>
  <div className="p-4 bg-white dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-2xl space-y-3">
    {tab==='overview'?<><h2 className="font-black">About</h2><p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{c.mission}</p><span className="inline-block font-semibold text-xs bg-[#E7F3FF] dark:bg-neutral-800 rounded-full px-3 py-2">{c.theme}</span>{c.privacy==='private'&&!active&&<p className="text-sm text-[#65676B] dark:text-neutral-400 inline-flex items-start gap-2"><LockKeyhole className="w-4 h-4 shrink-0 mt-0.5"/> Members-only content stays private until your invitation or request is accepted.</p>}</>:active&&actor&&!c.closed_at?<CommunityRoster actor={actor} community={c} revision={revision} busy={busy} onManage={manage}/>:<p className="text-sm text-[#65676B] dark:text-neutral-400">Join this community to see its members.</p>}
  </div>
  {c.role==='owner'&&!c.closed_at&&<button className={btn+' w-full text-red-700 dark:text-red-300'} disabled={busy} onClick={()=>manage('close',null)}>Close community</button>}
  {confirmation&&<div role="group" aria-label="Confirm management action" className="sticky bottom-2 p-3 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-white dark:bg-neutral-900 shadow-xl space-y-2"><p className="text-sm font-bold">Confirm {confirmation.action==='transfer'?'ownership transfer':confirmation.action==='close'?'closing this community':confirmation.action}?</p><p className="text-xs text-[#65676B] dark:text-neutral-400">{confirmation.action==='transfer'?'The selected member becomes the community owner.':confirmation.action==='close'?'The community will no longer be discoverable or open to membership.':'This changes the selected member’s access or role.'}</p><div className="flex gap-2"><button className={primary} disabled={busy} onClick={()=>{onManage(confirmation.action,confirmation.target);setConfirmation(null)}}>Confirm</button><button className={btn} onClick={()=>setConfirmation(null)}>Cancel</button></div></div>}
 </div>
}
