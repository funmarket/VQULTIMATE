import React,{useEffect,useRef,useState} from 'react';
import {fetchVerifiedBusinesses,registerVerifiedBusiness,setBusinessOperator,setBusinessActive,type VerifiedBusiness} from '../../domains/d09_business';
import {searchGatheringVenues,type GatheringVenue} from '../../domains/d05_places';
const field='w-full rounded-xl bg-[#F0F2F5] dark:bg-neutral-800 border border-[#DBDBDB] dark:border-neutral-700 px-3 py-2 text-xs';
export function OrganizerAuthorityPanel(){
 const [rows,setRows]=useState<VerifiedBusiness[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const [name,setName]=useState(''),[kind,setKind]=useState<'business'|'venue'>('business'),[handle,setHandle]=useState(''),[query,setQuery]=useState(''),[place,setPlace]=useState(''),[venues,setVenues]=useState<GatheringVenue[]>([]),[verified,setVerified]=useState(false);
 const [operatorInput,setOperatorInput]=useState<Record<string,string>>({});
 const mounted=useRef(false),intent=useRef<{id:string;signature:string}|null>(null);
 async function load(){try{const list=await fetchVerifiedBusinesses();if(mounted.current)setRows(list);}catch(e:any){if(mounted.current)setError(e?.message||'Organizer registry unavailable.');}}
 useEffect(()=>{mounted.current=true;void load();return()=>{mounted.current=false;};},[]);
 useEffect(()=>{const ctrl=new AbortController(),timer=setTimeout(()=>void searchGatheringVenues(query,ctrl.signal).then(v=>{if(!ctrl.signal.aborted)setVenues(v);}).catch(()=>{if(!ctrl.signal.aborted)setError('Venue search unavailable.');}),200);return()=>{clearTimeout(timer);ctrl.abort();};},[query]);
 async function act(work:()=>Promise<unknown>){if(busy)return;setBusy(true);setError(null);try{await work();await load();}catch(e:any){if(mounted.current)setError(e?.message||'Authority change not confirmed.');}finally{if(mounted.current)setBusy(false);}}
 async function register(e:React.FormEvent){e.preventDefault();if(!verified)return;const signature=JSON.stringify([name.trim(),kind,place,handle.trim()]);if(intent.current?.signature!==signature)intent.current={id:crypto.randomUUID(),signature};const id=intent.current.id;await act(async()=>{await registerVerifiedBusiness(id,name,kind,place||null,handle);if(mounted.current){setName('');setHandle('');setPlace('');setVerified(false);intent.current=null;}});}
 return <section className="space-y-3 border-t border-[#E4E6EB] dark:border-neutral-800 pt-4">
  <h4 className="text-sm font-bold">Verified event organizers</h4><p className="text-xs text-[#65676B] dark:text-neutral-400">Only grant operator authority after verifying the real business or venue and its representative.</p>
  {error&&<p role="alert" className="text-xs text-rose-600">{error}</p>}
  <form onSubmit={register} className="space-y-2 rounded-xl p-3 border border-[#DBDBDB] dark:border-neutral-700">
   <input aria-label="Verified organization name" placeholder="Organization name" required maxLength={120} value={name} onChange={e=>setName(e.target.value)} className={field}/>
   <select aria-label="Organization type" value={kind} onChange={e=>setKind(e.target.value as 'business'|'venue')} className={field}><option value="business">Business / organization</option><option value="venue">Venue</option></select>
   <input aria-label="Search organization Places" placeholder="Search Places" value={query} onChange={e=>{setQuery(e.target.value);setPlace('');}} className={field}/>
   <select aria-label="Organization Place" required={kind==='venue'} value={place} onChange={e=>setPlace(e.target.value)} className={field}><option value="">No fixed Place (business only)</option>{venues.map(v=><option key={v.place_id} value={v.place_id}>{v.name}</option>)}</select>
   <input aria-label="Verified operator username" placeholder="Operator @username" value={handle} onChange={e=>setHandle(e.target.value)} required className={field}/>
   <label className="flex gap-2 items-center text-xs"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/>I have verified the organization and this operator.</label>
   <button type="submit" disabled={busy||!verified} className="w-full rounded-xl bg-[#0866FF] text-white py-2 text-xs font-bold disabled:opacity-50">Register verified organizer</button>
  </form>
  {rows===null?<p role="status" className="text-xs">Loading organizers…</p>:rows.length===0?<p className="text-xs">No verified business organizations yet.</p>:rows.map(b=><div key={b.id} className="rounded-xl border border-[#DBDBDB] dark:border-neutral-700 p-3 space-y-2">
   <div className="flex items-center justify-between gap-2"><span className="text-xs font-bold">{b.name} · {b.kind} · {b.active?'Verified':'Inactive'}</span><button type="button" disabled={busy} onClick={()=>void act(()=>setBusinessActive(b.id,!b.active))} className="text-xs underline">{b.active?'Deactivate':'Reactivate'}</button></div>
   {b.operators.map(o=><div key={o.handle} className="flex justify-between gap-2 text-xs"><span>@{o.handle} · {o.active?'Active':'Revoked'}</span><button type="button" disabled={busy} onClick={()=>void act(()=>setBusinessOperator(b.id,o.handle,!o.active))} className="underline">{o.active?'Revoke':'Authorize'}</button></div>)}
   <form className="flex items-center gap-2" onSubmit={e=>{e.preventDefault();void act(()=>setBusinessOperator(b.id,operatorInput[b.id]||'',true));}}><input aria-label={'Operator for '+b.name} required value={operatorInput[b.id]||''} onChange={e=>setOperatorInput(old=>({...old,[b.id]:e.target.value}))} placeholder="@username" className={field}/><button type="submit" disabled={busy} className="shrink-0 text-xs font-bold text-[#075CE5] dark:text-blue-300">Authorize</button></form>
  </div>)}
 </section>;
}
