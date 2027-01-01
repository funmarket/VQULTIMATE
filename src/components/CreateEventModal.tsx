import React,{useEffect,useRef,useState} from 'react';
import { Calendar,X,Upload,MapPin,Image as ImageIcon,Zap } from 'lucide-react';
import {askForAccount,type UserProfile} from '../domains/d01_auth';
import {searchGatheringVenues,fetchGatheringVenues,type GatheringVenue} from '../domains/d05_places';
import type {OrganizerAuthority} from '../domains/d09_business';
import {EVENT_CATEGORIES,publishOfficialEvent,manageOfficialEvent,recoverOfficialEvent,acknowledgeOfficialEvent,cancelOfficialEventDraft,type EventCategory,type EventInput,type OfficialEventCard,type AdmissionKind} from '../domains/d11_events';

const field='w-full bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-3 py-3 text-xs text-[#050505] dark:text-white focus:outline-none focus:border-[#0866FF] dark:focus:border-purple-500';
function localInput(d:Date){return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
interface CreateEventModalProps{user:UserProfile|null;authority:OrganizerAuthority;existing?:OfficialEventCard|null;presetPlace?:string|null;onClose:()=>void;onCreated:(row:OfficialEventCard)=>void}
export const CreateEventModal:React.FC<CreateEventModalProps>=({user,authority,existing,presetPlace,onClose,onCreated})=>{
 const [title,setTitle]=useState(existing?.title||''),[description,setDescription]=useState(existing?.description||'');
 const [category,setCategory]=useState<EventCategory|''>(existing?.category||'');
 const [organization,setOrganization]=useState(existing?.business_id||(authority.pro?'personal':authority.businesses.length===1?authority.businesses[0].id:''));
 const bound=authority.businesses.find(b=>b.id===organization)?.place_id||null;
 const [placeId,setPlaceId]=useState(existing?.place_id||bound||presetPlace||'');
 const [query,setQuery]=useState('');
 const [venues,setVenues]=useState<GatheringVenue[]>([]);
 const [venueStatus,setVenueStatus]=useState<'loading'|'ready'|'unavailable'>('loading');
 const [retry,setRetry]=useState(0);
 const [startsAt,setStartsAt]=useState(()=>localInput(existing?new Date(existing.starts_at):new Date(Date.now()+30*60000)));
 const [endsAt,setEndsAt]=useState(()=>localInput(existing?new Date(existing.ends_at):new Date(Date.now()+150*60000)));
 const [capacity,setCapacity]=useState(existing?.max_capacity||50);
 const [admission,setAdmission]=useState<AdmissionKind>(existing?.admission_kind||'unknown');
 const [amount,setAmount]=useState(existing?.admission_amount!=null?String(existing.admission_amount):'');
 const [currency,setCurrency]=useState(existing?.admission_currency||'');
 const [admissionDetails,setAdmissionDetails]=useState(existing?.admission_details||'');
 const [featured,setFeatured]=useState(existing?.featured_alert||false);
 const [photos,setPhotos]=useState<{file:File;url:string}[]>([]);
 const photoRef=useRef(photos);photoRef.current=photos;
 const [photoError,setPhotoError]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const alive=useRef(false),inFlight=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;photoRef.current.forEach(p=>URL.revokeObjectURL(p.url));};},[]);
 useEffect(()=>{
  if(existing)return;
  const ctrl=new AbortController(),forced=bound||presetPlace;
  const timer=setTimeout(()=>{
   setVenueStatus('loading');
   const load=forced?fetchGatheringVenues([forced]).then(result=>Array.from(result.values())):searchGatheringVenues(query,ctrl.signal);
   load.then(rows=>{if(!ctrl.signal.aborted){setVenues(rows);setVenueStatus('ready');if(forced)setPlaceId(rows[0]?.place_id||'');}}).catch(()=>{if(!ctrl.signal.aborted)setVenueStatus('unavailable');});
  },180);
  return()=>{clearTimeout(timer);ctrl.abort();};
 },[query,retry,bound,presetPlace,existing]);
 useEffect(()=>{
  if(!user?.id||existing)return;
  let current=true;setBusy(true);
  recoverOfficialEvent(user.id).then(row=>{if(current&&row){onCreated(row);void acknowledgeOfficialEvent(user.id);}}).catch(e=>{if(current)setError(e?.message||'Previous publication unavailable.');}).finally(()=>{if(current)setBusy(false);});
  return()=>{current=false;};
 },[user?.id,existing]);
 const addPhotos=(e:React.ChangeEvent<HTMLInputElement>)=>{
  const files=Array.from(e.target.files||[]);e.target.value='';
  if(!files.length)return;
  if(photos.length+files.length>4||files.some(file=>!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>5*1024*1024)){setPhotoError(true);setError('Choose up to four JPG, PNG or WebP images, 5 MB each.');return;}
  setPhotoError(false);setError(null);setPhotos(old=>[...old,...files.map(file=>({file,url:URL.createObjectURL(file)}))]);
 };
 const removePhoto=(index:number)=>{URL.revokeObjectURL(photos[index].url);setPhotos(old=>old.filter((_,i)=>i!==index));setPhotoError(false);setError(null);};
 async function close(){
  if(busy||inFlight.current)return;
  if(user&&!existing)try{await cancelOfficialEventDraft(user.id);}catch(e:any){if(alive.current)setError(e?.message||'Could not cancel unconfirmed event.');return;}
  if(alive.current)onClose();
 }
 async function submit(e:React.FormEvent){
  e.preventDefault();if(busy||inFlight.current)return;if(!user){askForAccount();return;}
  const start=new Date(startsAt),end=new Date(endsAt),cost=admission==='free'||admission==='unknown'||amount.trim()===''?null:Number(amount),money=cost===null?null:currency.trim().toUpperCase();
  if(!title.trim()||!category||!placeId||!organization||photoError||!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start||end<=new Date()||!Number.isInteger(capacity)||capacity<1||capacity>100000||
    (admission==='paid'&&cost===null)||(cost!==null&&(!Number.isFinite(cost)||cost<=0||!/^[A-Z]{3}$/.test(money||'')))){
   setError('Complete the actual organizer, venue, title, category, dates, capacity and admission information.');return;
  }
  const input:EventInput={title:title.trim(),description:description.trim(),category,place_id:placeId,business_id:organization==='personal'?null:organization,starts_at:start.toISOString(),ends_at:end.toISOString(),max_capacity:capacity,admission_kind:admission,admission_amount:cost,admission_currency:money,admission_details:admissionDetails.trim(),featured_alert:featured};
  inFlight.current=true;setBusy(true);setError(null);
  try{const row=existing?await manageOfficialEvent(user.id,existing.id,input):await publishOfficialEvent(user.id,input,photos.map(p=>p.file));
   if(alive.current){onCreated(row);if(!existing)await acknowledgeOfficialEvent(user.id);}
  }catch(e:any){if(alive.current)setError(e?.message||'Event was not confirmed.');}
  finally{inFlight.current=false;if(alive.current)setBusy(false);}
 }
 return <div className="fixed inset-0 z-[70] bg-black/50 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-3 overflow-y-auto" role="presentation">
  <div role="dialog" aria-modal="true" aria-label={existing?'Edit event':'Create event'} className="w-full max-w-lg bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-fuchsia-500/50 rounded-3xl p-5 space-y-4 shadow-2xl text-[#050505] dark:text-white max-h-[92dvh] overflow-y-auto">
   <header className="flex items-center gap-3 border-b border-[#E4E6EB] dark:border-neutral-800 pb-3">
    <Calendar className="w-6 h-6 text-[#075CE5] dark:text-purple-400"/><h3 className="flex-1 font-black text-lg">{existing?'Edit Event':'Create Event'}</h3>
    <button type="button" aria-label="Close" disabled={busy} onClick={()=>void close()} className="p-2 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800"><X size={18}/></button>
   </header>
   <form onSubmit={submit} className="space-y-4">
    {existing?<p className="text-xs font-semibold">Organizer: {existing.organizer_name}</p>:<label className="block text-xs font-bold">Publish as<select aria-label="Publish as" required className={field} value={organization} onChange={e=>{setOrganization(e.target.value);setPlaceId('');setQuery('');}}><option value="">Choose verified organizer</option>{authority.pro&&<option value="personal">My Pro profile</option>}{authority.businesses.map(b=><option key={b.id} value={b.id}>{b.name} ({b.kind})</option>)}</select></label>}
    <label className="block text-xs font-bold">Event Title<input aria-label="Event Title" required maxLength={150} className={field} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label className="block text-xs font-bold">Description<textarea aria-label="Description" className={field} rows={3} maxLength={4000} value={description} onChange={e=>setDescription(e.target.value)}/></label>
    <div className="grid grid-cols-2 gap-3">
     <label className="block text-xs font-bold">Category<select aria-label="Category" required className={field} value={category} onChange={e=>setCategory(e.target.value as EventCategory)}><option value="">Select category</option>{EVENT_CATEGORIES.map(v=><option key={v} value={v}>{v}</option>)}</select></label>
     <label className="block text-xs font-bold">Capacity<input aria-label="Capacity" type="number" min={1} max={100000} required className={field} value={capacity} onChange={e=>setCapacity(Number(e.target.value))}/></label>
    </div>
    <div className="space-y-2">
     <div className="flex items-center gap-1 text-xs font-bold"><MapPin size={14}/>Event venue</div>
     {existing?<p className="text-sm">{existing.venue_name}</p>:<>
      {!bound&&!presetPlace&&<label className="block text-xs font-bold">Search Places<input aria-label="Search Places" className={field} value={query} onChange={e=>{setQuery(e.target.value);setPlaceId('');}} placeholder="Venue name or address"/></label>}
      <label className="block text-xs font-bold">Choose Place<select aria-label="Choose Place" required className={field} value={placeId} onChange={e=>setPlaceId(e.target.value)}><option value="">Select event venue</option>{venues.map(v=><option key={v.place_id} value={v.place_id}>{v.name}{v.address?' · '+v.address:''}</option>)}</select></label>
      {venueStatus==='loading'&&<p role="status" className="text-xs">Loading venues…</p>}{venueStatus==='unavailable'&&<button type="button" className="underline text-xs" onClick={()=>setRetry(n=>n+1)}>Venue search unavailable. Retry</button>}{venueStatus==='ready'&&!venues.length&&<p className="text-xs">No matching venues.</p>}
     </>}
    </div>
    <div className="grid grid-cols-2 gap-3">
     <label className="block min-w-0 text-xs font-bold">Start date and time<input aria-label="Start date and time" required type="datetime-local" className={field} value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label>
     <label className="block min-w-0 text-xs font-bold">End date and time<input aria-label="End date and time" required type="datetime-local" className={field} value={endsAt} onChange={e=>setEndsAt(e.target.value)}/></label>
    </div>
    <label className="block text-xs font-bold">Admission<select aria-label="Admission" className={field} value={admission} onChange={e=>setAdmission(e.target.value as AdmissionKind)}><option value="unknown">Not specified</option><option value="free">Free admission</option><option value="paid">Paid admission</option><option value="required_charges">Required charges</option></select></label>
    {(admission==='paid'||admission==='required_charges')&&<div className="grid grid-cols-2 gap-3"><label className="block text-xs font-bold">Amount<input aria-label="Amount" type="number" min="0.01" step="0.01" required={admission==='paid'} value={amount} onChange={e=>setAmount(e.target.value)} className={field}/></label><label className="block text-xs font-bold">Currency<input aria-label="Currency" maxLength={3} placeholder="Currency code" value={currency} onChange={e=>setCurrency(e.target.value.toUpperCase())} className={field}/></label></div>}
    <label className="block text-xs font-bold">Admission information<textarea aria-label="Admission information" rows={2} maxLength={500} className={field} value={admissionDetails} onChange={e=>setAdmissionDetails(e.target.value)}/></label>
    <p className="text-xs text-[#65676B] dark:text-neutral-400">RSVP is not a ticket or payment. Admission information is provided by the organizer.</p>
    <label className="flex items-center justify-between gap-3 rounded-2xl border border-[#0866FF]/25 dark:border-fuchsia-500/40 bg-[#E7F3FF]/60 dark:bg-purple-950/20 p-3"><span className="flex items-center gap-2"><Zap size={18}/><span className="text-xs font-bold">Promote as Event Alert<span className="block font-normal">Highlight within 60 minutes of start or while live.</span></span></span><input aria-label="Promote as Event Alert" type="checkbox" checked={featured} onChange={e=>setFeatured(e.target.checked)}/></label>
    {!existing&&<div className="space-y-2"><p className="flex items-center gap-1 text-xs font-bold"><ImageIcon size={14}/>Event Photos ({photos.length}/4)</p>
     <div className="grid grid-cols-4 gap-2">{photos.map((p,i)=><div key={p.url} className="relative aspect-square rounded-xl overflow-hidden"><img src={p.url} alt={'Selected photo '+(i+1)} className="w-full h-full object-cover"/><button type="button" aria-label={'Remove photo '+(i+1)} disabled={busy} onClick={()=>removePhoto(i)} className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/75 text-white">×</button></div>)}{photos.length<4&&<label className="aspect-square flex flex-col items-center justify-center border-2 border-dashed border-[#DBDBDB] dark:border-neutral-700 rounded-xl cursor-pointer"><Upload size={18}/><span className="text-xs">Upload</span><input aria-label="Event photos" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={addPhotos} className="sr-only"/></label>}</div>
     {photoError&&<button type="button" className="text-xs underline" onClick={()=>{setPhotoError(false);setError(null);}}>Discard invalid selection</button>}
    </div>}
    {error&&<p role="alert" className="text-xs text-red-600 dark:text-rose-300">{error}</p>}
    <footer className="flex gap-3 justify-end pt-3 border-t border-[#E4E6EB] dark:border-neutral-800"><button type="button" disabled={busy} onClick={()=>void close()} className="px-4 py-3 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 text-xs font-bold">Cancel</button><button type="submit" disabled={busy} className="px-6 py-3 rounded-xl bg-[#0866FF] dark:bg-purple-500 text-white text-xs font-black disabled:opacity-50">{busy?'Saving…':existing?'Save changes':'Publish Event'}</button></footer>
   </form>
  </div>
 </div>;
};
