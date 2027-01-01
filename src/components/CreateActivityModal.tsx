import React,{useEffect,useRef,useState} from 'react';
import { Footprints,X,Upload,MapPin,Image as ImageIcon,Flame } from 'lucide-react';
import { askForAccount,type UserProfile } from '../domains/d01_auth';
import { searchGatheringVenues,type GatheringVenue } from '../domains/d05_places';
import { createPlaceMeetup,manageActivity,recoverActivityPublication,acknowledgeActivityPublication,cancelActivityPublication,type PlaceMeetup } from '../domains/d10_activities';

const categories=['OUTDOORS','CREATIVE','PHOTOGRAPHY','CRAFT','WELLNESS','EXPLORATION','SOCIAL','MUSIC','OTHER'];
const field='w-full bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-3 py-3 text-xs text-[#050505] dark:text-white focus:outline-none focus:border-[#0866FF] dark:focus:border-teal-500';
const scope='home-activity';
function localInput(d:Date){return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
interface CreateActivityModalProps{
 user:UserProfile|null; existing?:PlaceMeetup|null; onClose:()=>void;
 onCreated:(row:PlaceMeetup)=>void; onOpenFlash?:()=>void;
}
export const CreateActivityModal:React.FC<CreateActivityModalProps>=({user,existing,onClose,onCreated,onOpenFlash})=>{
 const [title,setTitle]=useState(existing?.title||'');
 const [description,setDescription]=useState(existing?.description||'');
 const [category,setCategory]=useState(existing?.category||'');
 const [when,setWhen]=useState<'now'|'scheduled'>(existing?'scheduled':'now');
 const [startsAt,setStartsAt]=useState(()=>localInput(existing?new Date(existing.starts_at):new Date(Date.now()+30*60000)));
 const [endsAt,setEndsAt]=useState(()=>localInput(existing?new Date(existing.expires_at):new Date(Date.now()+2*3600000)));
 const [capacity,setCapacity]=useState(existing?.max_attendees||8);
 const [query,setQuery]=useState('');
 const [venues,setVenues]=useState<GatheringVenue[]>([]);
 const [venueId,setVenueId]=useState(existing?.place_id||'');
 const [venueStatus,setVenueStatus]=useState<'loading'|'ready'|'unavailable'>('loading');
 const [venueRetry,setVenueRetry]=useState(0);
 const [photos,setPhotos]=useState<{file:File;url:string}[]>([]);
 const [photoError,setPhotoError]=useState(false);
 const photoRef=useRef(photos);photoRef.current=photos;
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const live=useRef(false),inFlight=useRef(false);
 useEffect(()=>{live.current=true;return()=>{live.current=false;photoRef.current.forEach(p=>URL.revokeObjectURL(p.url));};},[]);
 useEffect(()=>{
  if(existing)return;
  const ctrl=new AbortController();
  const timer=setTimeout(()=>{
   setVenueStatus('loading');
   searchGatheringVenues(query,ctrl.signal).then(rows=>{if(!ctrl.signal.aborted){setVenues(rows);setVenueStatus('ready');}}).catch(()=>{if(!ctrl.signal.aborted)setVenueStatus('unavailable');});
  },200);
  return()=>{clearTimeout(timer);ctrl.abort();};
 },[query,venueRetry,existing]);
 useEffect(()=>{
  if(!user?.id||existing)return;
  let current=true;setBusy(true);
  recoverActivityPublication(user.id,scope).then(saved=>{
   if(current&&saved){onCreated(saved);void acknowledgeActivityPublication(user.id,scope);}
  }).catch(e=>{if(current)setError(e?.message||'Previous publication unavailable. Retry when connected.');}).finally(()=>{if(current)setBusy(false);});
  return()=>{current=false;};
 },[user?.id,existing]);
 const addPhotos=(e:React.ChangeEvent<HTMLInputElement>)=>{
  const selected=Array.from(e.target.files||[]);e.target.value='';
  if(!selected.length)return;
  if(photos.length+selected.length>4||selected.some(file=>!['image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>5*1024*1024)){
   setPhotoError(true);setError('Choose at most four JPG, PNG or WebP photos, up to 5 MB each.');return;
  }
  setPhotoError(false);setError(null);setPhotos(old=>[...old,...selected.map(file=>({file,url:URL.createObjectURL(file)}))]);
 };
 const removePhoto=(i:number)=>{URL.revokeObjectURL(photos[i].url);setPhotos(old=>old.filter((_,index)=>index!==i));setPhotoError(false);setError(null);};
 async function close(){
  if(busy||inFlight.current)return;
  if(user&&!existing){try{await cancelActivityPublication(user.id,scope);}catch(e:any){if(live.current)setError(e?.message||'Could not cancel the unconfirmed publication.');return;}}
  if(live.current)onClose();
 }
 async function submit(e:React.FormEvent){
  e.preventDefault();if(inFlight.current||busy)return;
  if(!user){askForAccount();return;}
  if(photoError||!title.trim()||!category||!venueId){setError('Choose a venue, category and title, and resolve the photo selection.');return;}
  const start=when==='now'?new Date():new Date(startsAt),end=new Date(endsAt);
  if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start||end<=new Date()||!Number.isInteger(capacity)||capacity<1||capacity>500){
   setError('Choose a valid end after the start and capacity from 1 to 500.');return;
  }
  inFlight.current=true;setBusy(true);setError(null);
  try{
   const saved=existing?await manageActivity(user.id,existing.id,{title,description,category,startsAt:start.toISOString(),endsAt:end.toISOString(),capacity}):
     await createPlaceMeetup({creatorId:user.id,placeId:venueId,title,description,activityCategory:category,startsAt:start.toISOString(),endsAt:end.toISOString(),maxAttendees:capacity,photoFiles:photos.map(p=>p.file),publicationScope:scope,isLiveCheckin:when==='now'}).then(r=>{if(!r.success||!r.meetup)throw Error(r.error||'Activity was not confirmed.');return r.meetup;});
   if(live.current){onCreated(saved);if(!existing)await acknowledgeActivityPublication(user.id,scope);}
  }catch(e:any){if(live.current)setError(e?.message||'Activity was not confirmed.');}
  finally{inFlight.current=false;if(live.current)setBusy(false);}
 }
 return <div className="fixed inset-0 z-[65] bg-black/50 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-3 overflow-y-auto" role="presentation">
  <div role="dialog" aria-modal="true" aria-label={existing?'Edit activity':'Create activity'} className="w-full max-w-lg bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-teal-500/50 rounded-3xl p-5 space-y-4 shadow-2xl text-[#050505] dark:text-white max-h-[92dvh] overflow-y-auto">
   <header className="flex items-center gap-3 border-b border-[#E4E6EB] dark:border-neutral-800 pb-3">
    <Footprints className="w-6 h-6 text-[#075CE5] dark:text-teal-400"/><h3 className="flex-1 font-black text-lg">{existing?'Edit Activity':'Create Activity'}</h3>
    <button aria-label="Close" type="button" disabled={busy} onClick={()=>void close()} className="p-2 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800"><X size={18}/></button>
   </header>
   <form onSubmit={submit} className="space-y-4">
    <label className="block text-xs font-bold">Activity Title<input aria-label="Activity Title" required maxLength={120} className={field} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label className="block text-xs font-bold">Description<textarea aria-label="Description" className={field} maxLength={2000} rows={3} value={description} onChange={e=>setDescription(e.target.value)}/></label>
    <div className="grid grid-cols-2 gap-3">
     <label className="block text-xs font-bold">Category<select aria-label="Category" required className={field} value={category} onChange={e=>setCategory(e.target.value)}><option value="">Select category</option>{categories.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
     <label className="block text-xs font-bold">Capacity<input aria-label="Capacity" type="number" required min={1} max={500} className={field} value={capacity} onChange={e=>setCapacity(Number(e.target.value))}/></label>
    </div>
    <div className="space-y-2">
     <div className="flex items-center gap-1 text-xs font-bold"><MapPin size={14}/>Meeting point</div>
     {existing?<p className="text-sm">{existing.place_name}</p>:<>
       <label className="block text-xs font-bold">Search Places<input aria-label="Search Places" className={field} value={query} onChange={e=>{setQuery(e.target.value);setVenueId('');}} placeholder="Venue name or address"/></label>
       <label className="block text-xs font-bold">Choose Place<select required aria-label="Choose Place" className={field} value={venueId} onChange={e=>setVenueId(e.target.value)}><option value="">Select a meeting point</option>{venues.map(v=><option key={v.place_id} value={v.place_id}>{v.name}{v.address?' · '+v.address:''}</option>)}</select></label>
       {venueStatus==='loading'&&<p role="status" className="text-xs">Loading places…</p>}
       {venueStatus==='unavailable'&&<button type="button" className="text-xs underline" onClick={()=>setVenueRetry(x=>x+1)}>Venue search unavailable. Retry</button>}
       {venueStatus==='ready'&&!venues.length&&<p className="text-xs">No matching places.</p>}
     </>}
    </div>
    {!existing&&<label className="block text-xs font-bold">Status<select aria-label="Activity status" className={field} value={when} onChange={e=>setWhen(e.target.value as 'now'|'scheduled')}><option value="now">Live Now</option><option value="scheduled">Upcoming</option></select></label>}
    <div className="grid grid-cols-2 gap-3">
     {when==='scheduled'&&<label className="block min-w-0 text-xs font-bold">Start date and time<input required type="datetime-local" className={field} value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label>}
     <label className="block min-w-0 text-xs font-bold">End date and time<input required type="datetime-local" className={field} value={endsAt} onChange={e=>setEndsAt(e.target.value)}/></label>
    </div>
    {!existing&&<div className="space-y-2">
     <p className="flex items-center gap-1 text-xs font-bold"><ImageIcon size={14}/>Activity Photos ({photos.length}/4)</p>
     <div className="grid grid-cols-4 gap-2">
      {photos.map((p,i)=><div key={p.url} className="relative aspect-square rounded-xl overflow-hidden"><img src={p.url} alt={'Selected photo '+(i+1)} className="w-full h-full object-cover"/><button type="button" aria-label={'Remove photo '+(i+1)} disabled={busy} onClick={()=>removePhoto(i)} className="absolute top-1 right-1 bg-black/75 text-white rounded-full w-6 h-6">×</button></div>)}
      {photos.length<4&&<label className="aspect-square flex flex-col items-center justify-center border-2 border-dashed border-[#DBDBDB] dark:border-neutral-700 rounded-xl cursor-pointer"><Upload size={18}/><span className="text-xs">Upload</span><input aria-label="Activity photos" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={addPhotos} className="sr-only"/></label>}
     </div>
     {photoError&&<button type="button" className="text-xs underline" onClick={()=>{setPhotoError(false);setError(null);}}>Discard invalid selection</button>}
    </div>}
    {!existing&&onOpenFlash&&<button type="button" disabled={busy} onClick={onOpenFlash} className="w-full flex items-center gap-2 rounded-xl border border-[#0866FF]/25 dark:border-teal-600 p-3 text-xs font-bold text-start"><Flame size={18}/>Create a VibeFlash instead</button>}
    {error&&<p role="alert" className="text-xs text-red-600 dark:text-rose-300">{error}</p>}
    <footer className="flex gap-3 justify-end pt-3 border-t border-[#E4E6EB] dark:border-neutral-800">
      <button type="button" disabled={busy} onClick={()=>void close()} className="px-4 py-3 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 text-xs font-bold">Cancel</button>
      <button type="submit" disabled={busy} className="px-6 py-3 rounded-xl bg-[#0866FF] dark:bg-teal-500 text-white dark:text-neutral-950 text-xs font-black disabled:opacity-50">{busy?'Saving…':existing?'Save changes':'Post Activity'}</button>
    </footer>
   </form>
  </div>
 </div>;
};
