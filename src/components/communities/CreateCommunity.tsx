import {useState,useRef} from 'react';
import {ArrowLeft,Plus,Globe2,LockKeyhole} from 'lucide-react';
import {communityIcons,communityCategories,communityThemes,createCommunity,type Community,type CommunityForm} from '../../domains/d16_communities';
import {CommunityIcon} from './CommunityIcon';
const empty=(city:string):CommunityForm=>({name:'',handle:'',icon:'users',category:'Social',theme:'Shared Moments',city,mission:'',privacy:'public'});
const input='w-full min-h-11 rounded-xl px-3 py-2 border border-[#DBDBDB] dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm';
const label='flex flex-col gap-1.5 text-sm font-bold';
type Intent={id:string;form:CommunityForm};
function saved(actor:string):Intent|null{
 try{const p=JSON.parse(sessionStorage.getItem('vq-c01-create:'+actor)||'null');return p&&typeof p.id==='string'&&p.form? p:null}catch{return null}
}
export function CreateCommunity({actor,city,onBack,onCreated}:{actor:string;city:string;onBack:()=>void;onCreated:(c:Community)=>void}){
 const [initial]=useState(()=>saved(actor));
 const [form,setForm]=useState<CommunityForm>(()=>initial?.form||empty(city));
 const confirmed=useRef<Intent|null>(initial);
 const [handleEdited,setHandleEdited]=useState(!!initial);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const operation=useRef(false);
 const set=<K extends keyof CommunityForm>(key:K,value:CommunityForm[K])=>setForm(x=>({...x,[key]:value}));
 const save=async(e:React.FormEvent)=>{
   e.preventDefault();if(operation.current)return;setError('');
   const payload={...form,name:form.name.trim(),handle:form.handle.trim().toLowerCase(),city:form.city.trim(),mission:form.mission.trim()};
   const intent=confirmed.current&&JSON.stringify(confirmed.current.form)===JSON.stringify(payload)?confirmed.current:{id:crypto.randomUUID(),form:payload};
   confirmed.current=intent;
   try{sessionStorage.setItem('vq-c01-create:'+actor,JSON.stringify(intent))}catch{/* server still deduplicates within this form */}
   operation.current=true;setBusy(true);
   try{const c=await createCommunity(actor,intent.id,payload);try{sessionStorage.removeItem('vq-c01-create:'+actor)}catch{}onCreated(c)}
   catch(err){setError(err instanceof Error?err.message:'Community could not be saved. Retry the same details.')}
   finally{operation.current=false;setBusy(false)}
 };
 return <div className="space-y-4 pb-4">
   <button type="button" onClick={onBack} disabled={busy} className="min-h-11 inline-flex items-center gap-2 font-bold text-sm text-[#65676B] dark:text-neutral-300"><ArrowLeft className="w-4 h-4"/> Circles</button>
   <div><p className="text-xs font-bold tracking-widest text-[#005254] dark:text-teal-300">BUILD SOMETHING TOGETHER</p><h1 className="text-2xl font-black tracking-tight">Create a community</h1><p className="text-sm text-[#65676B] dark:text-neutral-400 mt-1">Give people a place to connect around something they love.</p></div>
   <form onSubmit={save} className="space-y-3">
     <fieldset disabled={busy} className="space-y-4 rounded-2xl border border-[#DBDBDB] dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4">
       <legend className="sr-only">Community identity</legend><div className="font-black">Community identity</div>
       <div><div className="text-sm font-bold mb-2">Choose an icon</div><div className="grid grid-cols-5 gap-2" aria-label="Community icons">{communityIcons.map(x=><button type="button" key={x} aria-label={x} aria-pressed={form.icon===x} onClick={()=>set('icon',x)} className={'min-h-11 grid place-items-center rounded-xl border '+(form.icon===x?'bg-[#E7F3FF] border-[#0866FF] text-[#075CE5] dark:bg-neutral-800 dark:border-orange-400 dark:text-orange-300':'border-[#DBDBDB] dark:border-neutral-700')}><CommunityIcon name={x}/></button>)}</div></div>
       <label className={label}>Name<input className={input} required minLength={3} maxLength={80} value={form.name} onChange={e=>{const n=e.target.value;setForm(x=>({...x,name:n,handle:handleEdited?x.handle:n.toLowerCase().trim().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,30)}))}} placeholder="Sunday explorers"/></label>
       <label className={label}>Unique @handle<input className={input} required pattern="[a-z0-9_]{3,30}" maxLength={30} autoCapitalize="none" value={form.handle} onChange={e=>{setHandleEdited(true);set('handle',e.target.value.toLowerCase())}} placeholder="sunday_explorers"/><span className="font-normal text-xs text-[#65676B] dark:text-neutral-400">3–30 lowercase letters, numbers or underscores.</span></label>
     </fieldset>
     <fieldset disabled={busy} className="rounded-2xl border border-[#DBDBDB] dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 space-y-3">
       <legend className="sr-only">Community purpose</legend>
       <label className={label}>Category<select className={input} value={form.category} onChange={e=>set('category',e.target.value as CommunityForm['category'])}>{communityCategories.map(x=><option key={x}>{x}</option>)}</select></label>
       <label className={label}>Emotional focus<select className={input} value={form.theme} onChange={e=>set('theme',e.target.value as CommunityForm['theme'])}>{communityThemes.map(x=><option key={x}>{x}</option>)}</select></label>
       <label className={label}>City (optional)<input className={input} maxLength={80} value={form.city} placeholder="Worldwide" onChange={e=>set('city',e.target.value)}/><span className="font-normal text-xs text-[#65676B] dark:text-neutral-400">For discovery only, not a participation restriction.</span></label>
       <label className={label}>Mission<textarea className={input} required minLength={10} maxLength={500} rows={4} value={form.mission} onChange={e=>set('mission',e.target.value)} placeholder="What brings your community together?"/></label>
     </fieldset>
     <fieldset disabled={busy} className="rounded-2xl border border-[#DBDBDB] dark:border-neutral-800 bg-white dark:bg-neutral-950 p-4 space-y-2">
       <legend className="sr-only">Privacy</legend><div className="font-black">Who can join?</div>
       {(['public','private'] as const).map(x=><label key={x} className="flex items-center gap-3 min-h-14 border border-[#DBDBDB] dark:border-neutral-700 rounded-xl p-3 cursor-pointer"><input type="radio" name="privacy" checked={form.privacy===x} onChange={()=>set('privacy',x)}/>{x==='public'?<Globe2 className="w-5 h-5 shrink-0"/>:<LockKeyhole className="w-5 h-5 shrink-0"/>}<span className="text-sm"><b className="capitalize">{x}</b><small className="block text-[#65676B] dark:text-neutral-400">{x==='public'?'Signed-in members can join.':'Requests and invitations require approval.'}</small></span></label>)}
     </fieldset>
     {error&&<div role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</div>}
     <button type="submit" disabled={busy} className="min-h-12 flex items-center justify-center gap-2 rounded-xl w-full bg-[#0866FF] dark:bg-orange-500 text-white dark:text-neutral-950 font-black disabled:opacity-60"><Plus className="w-5 h-5"/>{busy?'Creating…':'Create Community'}</button>
   </form>
 </div>
}
