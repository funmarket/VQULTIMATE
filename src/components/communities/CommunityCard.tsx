import {ChevronRight, Globe2, LockKeyhole, MapPin, UsersRound} from 'lucide-react';
import type {Community} from '../../domains/d16_communities';
import {Avatar} from '../Avatar';
import {CommunityIcon} from './CommunityIcon';
const membershipLabels={none:'',active:'Member',pending:'Requested',invited:'Invited',left:'',declined:'',banned:'Unavailable'};
export function CommunityCard({community:c,onOpen,onMembership,busy=false}:{community:Community;onOpen:()=>void;onMembership:()=>void;busy?:boolean}){
 const label=c.role==='owner'?'Founder':membershipLabels[c.membership]||(c.privacy==='private'?'Request':'Join');
 return <article className="rounded-2xl border border-[#DBDBDB] dark:border-neutral-800 bg-white dark:bg-neutral-950 overflow-hidden shadow-sm">
   <div className="px-3 py-3 flex items-center justify-between gap-2 bg-gradient-to-br from-[#E7F3FF] via-white to-[#F0F2F5] dark:from-neutral-900 dark:via-neutral-950 dark:to-neutral-900">
     <span className="w-14 h-14 shrink-0 grid place-items-center rounded-2xl border border-blue-200 dark:border-neutral-700 text-[#075CE5] dark:text-sky-300 bg-white/80 dark:bg-neutral-900"><CommunityIcon name={c.icon} className="w-8 h-8"/></span>
     <span className="inline-flex items-center gap-1 text-xs font-bold border rounded-full px-2.5 py-1.5 border-[#DBDBDB] dark:border-neutral-700 bg-white dark:bg-neutral-900">{c.privacy==='private'?<LockKeyhole className="w-3.5 h-3.5"/>:<Globe2 className="w-3.5 h-3.5"/>}{c.privacy==='private'?'Private':'Public'}</span>
   </div>
   <div className="p-3 space-y-2">
     <div className="flex items-start gap-2">
       <button type="button" onClick={onOpen} className="text-left flex-1 min-w-0 min-h-11 rounded-lg"><span className="block font-black text-base leading-tight break-words">{c.name}</span><span className="block text-xs text-[#65676B] dark:text-neutral-400 break-all">@{c.handle}</span></button>
       <button type="button" onClick={onMembership} disabled={busy||c.membership==='banned'} className="min-h-11 shrink-0 rounded-xl px-3 text-xs font-black bg-[#0866FF] text-white dark:bg-orange-500 dark:text-neutral-950 disabled:opacity-60">{label}</button>
     </div>
     <p className="text-sm text-[#65676B] dark:text-neutral-300 break-words line-clamp-2">{c.mission}</p>
     <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#65676B] dark:text-neutral-400"><span className="inline-flex items-center gap-1"><UsersRound className="w-4 h-4"/>{c.member_count} {c.member_count===1?'member':'members'}</span><span>{c.category}</span>{c.city&&<span className="inline-flex items-center gap-1"><MapPin className="w-3.5 h-3.5"/>{c.city}</span>}</div>
     <div className="border-t dark:border-neutral-800 border-[#DBDBDB] pt-2 flex items-center justify-between gap-2">
       {c.founder?<span className="flex items-center min-w-0 gap-2 text-xs"><Avatar src={c.founder.avatar} alt={c.founder.name} className="w-7 h-7 rounded-full"/><span className="truncate">{c.founder.name}</span></span>:<span/>}
       <button type="button" onClick={onOpen} className="min-h-11 flex shrink-0 items-center gap-1 text-xs font-bold text-[#075CE5] dark:text-orange-300">View Circle <ChevronRight className="w-4 h-4"/></button>
     </div>
   </div>
 </article>
}
