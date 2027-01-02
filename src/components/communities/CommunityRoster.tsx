import {useEffect,useRef,useState} from 'react';
import {listCommunityMembers,rosterPageSize,type Community,type CommunityMember,type ManagerAction,type RosterStatus} from '../../domains/d16_communities';
import {Avatar} from '../Avatar';
type Props={actor:string;community:Community;revision:number;busy:boolean;onManage:(action:ManagerAction,target:string|null)=>void};
const tabs:{status:RosterStatus;label:string}[]=[{status:'active',label:'Members'},{status:'pending',label:'Requests'},{status:'invited',label:'Invited'},{status:'banned',label:'Banned'}];
export function CommunityRoster({actor,community:c,revision,busy,onManage}:Props){
 const manager=c.role==='owner'||c.role==='moderator';
 const [status,setStatus]=useState<RosterStatus>('active');const [rows,setRows]=useState<CommunityMember[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(''),[more,setMore]=useState(false);
 const [handle,setHandle]=useState('');
 const run=useRef(0);
 const fetchPage=async(append=false)=>{
  const r=++run.current;setLoading(true);setError('');if(!append)setRows([]);
  try{const result=await listCommunityMembers(actor,c.id,status,append?rows.at(-1)?.ref??null:null);if(r!==run.current)return;setRows(x=>append?[...x,...result.filter(y=>!x.some(z=>z.ref===y.ref))]:result);setMore(result.length===rosterPageSize)}
  catch(err){if(r===run.current){setError(err instanceof Error?err.message:'Members unavailable');if(!append)setRows([])}}
  finally{if(r===run.current)setLoading(false)}
 };
 useEffect(()=>{void fetchPage();return ()=>{++run.current}},[actor,c.id,status,revision,c.role]);
 useEffect(()=>{if(!manager)setStatus('active')},[manager]);
 const action=(a:ManagerAction,text:string,m:CommunityMember)=> <button key={a} type="button" disabled={busy} className="min-h-11 px-2.5 text-xs font-bold border rounded-xl border-[#DBDBDB] dark:border-neutral-700 disabled:opacity-50" onClick={()=>onManage(a,m.ref)}>{text}</button>;
 return <section className="space-y-3">
   {manager&&<><form className="flex gap-2" onSubmit={e=>{e.preventDefault();if(handle.trim())onManage('invite',handle.replace(/^@/,'').trim())}}><label className="flex-1 min-w-0"><span className="sr-only">Invite by exact username</span><input value={handle} onChange={e=>setHandle(e.target.value)} className="w-full min-h-11 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 text-sm" required placeholder="@username"/></label><button disabled={busy} className="min-h-11 px-3 rounded-xl text-xs font-bold bg-[#0866FF] dark:bg-orange-500 text-white dark:text-neutral-950">Invite</button></form><div className="flex gap-2 overflow-x-auto" tabIndex={0} aria-label="Membership management">{tabs.map(x=><button key={x.status} type="button" aria-pressed={status===x.status} onClick={()=>setStatus(x.status)} className={'min-h-11 shrink-0 px-3 rounded-full border text-xs font-bold '+(status===x.status?'border-[#0866FF] text-[#075CE5] bg-[#E7F3FF] dark:bg-neutral-800 dark:text-orange-300':'border-[#DBDBDB] dark:border-neutral-700')}>{x.label}</button>)}</div></>}
   {loading&&!rows.length&&<p role="status" className="text-sm py-3">Loading members…</p>}
   {error&&<div role="alert" className="text-sm text-red-700 dark:text-red-300">{error}<button className="min-h-11 ml-2 underline" onClick={()=>void fetchPage()}>Retry</button></div>}
   {!loading&&!error&&!rows.length&&<p className="text-sm text-[#65676B] dark:text-neutral-400 py-3">No {status==='active'?'members':tabs.find(x=>x.status===status)?.label.toLowerCase()} to show.</p>}
   {rows.map(m=><div key={m.ref} className="border-b border-[#DBDBDB] dark:border-neutral-800 pb-2"><div className="flex items-center gap-3 py-2"><Avatar src={m.avatar} alt={m.name} className="w-11 h-11 rounded-full"/><div className="flex-1 min-w-0"><b className="block text-sm truncate">{m.name}{m.self?' (you)':''}</b><span className="text-xs text-[#65676B] dark:text-neutral-400 break-all">@{m.handle}</span></div><span className="text-xs capitalize font-bold">{m.role}</span></div>{manager&&!m.self&&m.role!=='owner'&&(c.role==='owner'||m.role!=='moderator')&&<div className="flex flex-wrap gap-2">{status==='pending'?[action('approve','Approve',m),action('decline','Decline',m)]:status==='invited'?[action('cancel_invite','Withdraw invite',m)]:status==='banned'?[action('unban','Unban',m)]:[action('remove','Remove',m),action('ban','Ban',m),...(c.role==='owner'?[action(m.role==='moderator'?'demote':'promote',m.role==='moderator'?'Remove moderator':'Make moderator',m),action('transfer','Transfer ownership',m)]:[])]}</div>}</div>)}
   {more&&<button type="button" disabled={loading} onClick={()=>void fetchPage(true)} className="min-h-11 font-bold text-sm text-[#075CE5] dark:text-orange-300 w-full">Load more</button>}
 </section>
}
