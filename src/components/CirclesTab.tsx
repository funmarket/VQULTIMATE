import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Filter,Globe2,MapPin,Plus,Search,Sparkles,UsersRound} from 'lucide-react';
import {askForAccount,type UserProfile} from '../domains/d01_auth';
import {changeMembership,communityCategories,communityThemes,communityPageSize,fetchCommunity,listCommunities,manageCommunity,useCommunitySession,type Community,type CommunityFilters,type MembershipAction,type ManagerAction} from '../domains/d16_communities';
import {CommunityCard} from './communities/CommunityCard';
import {CommunityDetail} from './communities/CommunityDetail';
import {CreateCommunity} from './communities/CreateCommunity';
type Props={user:UserProfile|null;onNavigateDrift:()=>void};
const input='min-h-11 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm px-3';
export function CirclesTab({user,onNavigateDrift}:Props){
 const scope=useCommunitySession(user?.id);
 if(scope.actor===undefined)return <div role="status" className="py-10 text-center text-sm text-[#65676B] dark:text-neutral-400">Loading Circles…</div>;
 return <Directory key={scope.epoch} actor={scope.actor} initialCity={user?.city||''} onNavigateDrift={onNavigateDrift}/>;
}
function Directory({actor,initialCity,onNavigateDrift}:{actor:string|null;initialCity:string;onNavigateDrift:()=>void}){
 const [filters,setFilters]=useState<CommunityFilters>({mine:false,query:'',city:initialCity,category:'',theme:''});
 const [search,setSearch]=useState('');
 const [filterOpen,setFilterOpen]=useState(false);
 const [rows,setRows]=useState<Community[]>([]);
 const [phase,setPhase]=useState<'loading'|'ready'|'unavailable'>('loading');
 const [hasMore,setHasMore]=useState(false);
 const [route,setRoute]=useState<'directory'|'create'|'detail'>('directory');
 const [detail,setDetail]=useState<Community|null>(null);
 const [detailId,setDetailId]=useState('');
 const [detailLoading,setDetailLoading]=useState(false);
 const [error,setError]=useState('');
 const [revision,setRevision]=useState(0);
 const [busy,setBusy]=useState(false);
 const listRun=useRef(0),detailRun=useRef(0),mutation=useRef(false),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;++listRun.current;++detailRun.current}},[]);
 useEffect(()=>{let t=window.setTimeout(()=>setFilters(f=>({...f,query:search.trim()})),250);return()=>window.clearTimeout(t)},[search]);
 const load=async(append=false)=>{
  const run=++listRun.current;setPhase('loading');if(!append){setRows([]);setHasMore(false)}
  try{const result=await listCommunities(actor,filters,append?rows.at(-1)?.handle??null:null);if(!alive.current||run!==listRun.current)return;setRows(old=>append?[...old,...result.filter(x=>!old.some(y=>y.id===x.id))]:result);setHasMore(result.length===communityPageSize);setPhase('ready')}
  catch{if(alive.current&&run===listRun.current)setPhase('unavailable')}
 };
 useEffect(()=>{if(route==='directory')void load();return()=>{++listRun.current}},[filters,revision,route]);
 const readDetail=async(id:string)=>{
   const run=++detailRun.current;setDetailLoading(true);setError('');setDetail(null);
   try{const c=await fetchCommunity(actor,id);if(!alive.current||run!==detailRun.current)return;if(!c)throw new Error('Community unavailable.');setDetail(c)}
   catch(e){if(alive.current&&run===detailRun.current)setError(e instanceof Error?e.message:'Community unavailable')}
   finally{if(alive.current&&run===detailRun.current)setDetailLoading(false)}
 };
 const open=(c:Community)=>{setDetailId(c.id);setRoute('detail');void readDetail(c.id)};
 useEffect(()=>{const refresh=()=>{if(document.visibilityState==='hidden'||mutation.current)return;if(route==='detail'&&detailId)void readDetail(detailId);else if(route==='directory')void load()};window.addEventListener('focus',refresh);window.addEventListener('online',refresh);return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('online',refresh)}},[route,detailId,filters,revision]);
 const write=async(run:()=>Promise<Community>,isDetail:boolean)=>{
   if(mutation.current)return;mutation.current=true;setBusy(true);setError('');
   ++listRun.current;const selectedRun=++detailRun.current;setDetailLoading(false);
   try{const c=await run();if(!alive.current)return;if(isDetail&&selectedRun===detailRun.current)setDetail(c);setRevision(x=>x+1)}
   catch(e){if(alive.current&&selectedRun===detailRun.current)setError(e instanceof Error?e.message:'Action unavailable. Refresh and retry.')}
   finally{mutation.current=false;if(alive.current)setBusy(false)}
 };
 const fromCard=(c:Community)=>{
   if(!actor){askForAccount();return}
   if(['none','left','declined'].includes(c.membership)) void write(()=>changeMembership(actor,c.id,c.privacy==='private'?'request':'join'),false);
   else open(c);
 };
 const back=()=>{++detailRun.current;setDetail(null);setRoute('directory');setError('');setRevision(x=>x+1)};
 if(route==='create'&&actor)return <CreateCommunity actor={actor} city={filters.city} onBack={back} onCreated={c=>{if(!alive.current)return;setFilters(f=>({...f,mine:true,city:'',category:'',theme:'',query:''}));setSearch('');setDetailId(c.id);setDetail(c);setRoute('detail');setRevision(x=>x+1)}}/>;
 if(route==='detail'){
  if(detailLoading||!detail)return <div className="space-y-4"><button onClick={back} className="min-h-11 font-bold text-sm">← Circles</button>{detailLoading?<p role="status">Loading community…</p>:<div role="alert">{error||'Community unavailable.'}<button className="min-h-11 ml-3 underline" onClick={()=>void readDetail(detailId)}>Retry</button></div>}</div>;
  return <CommunityDetail key={detail.id} actor={actor} c={detail} busy={busy} revision={revision} error={error} onBack={back} onRefresh={()=>void readDetail(detail.id)} onAction={a=>actor?void write(()=>changeMembership(actor,detail.id,a),true):askForAccount()} onManage={(a,t)=>actor&&void write(()=>manageCommunity(actor,detail.id,a,t),true)}/>;
 }
 return <div className="space-y-3 pb-4">
   <div className="flex items-center justify-end"><button onClick={onNavigateDrift} className="min-h-11 flex items-center gap-1.5 text-xs font-black text-[#075CE5] dark:text-orange-300"><Sparkles className="w-4 h-4"/> Drift rooms <ArrowRight className="w-3.5 h-3.5"/></button></div>
   <div className="flex items-start gap-2 justify-between"><div className="min-w-0"><p className="text-xs font-bold tracking-widest text-[#005254] dark:text-teal-300">FIND YOUR PEOPLE</p><h1 className="text-[26px] break-words font-black leading-tight tracking-tight">Circles &amp; Communities</h1><p className="mt-1 text-xs text-[#65676B] dark:text-neutral-400">Shared interests. Real moments.</p></div><button type="button" onClick={()=>actor?(setError(''),setRoute('create')):askForAccount()} className="min-h-11 shrink-0 rounded-xl bg-[#0866FF] dark:bg-orange-500 px-3 flex items-center gap-1 text-xs font-black text-white dark:text-neutral-950"><Plus className="w-4 h-4"/> Create</button></div>
   <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-[#DBDBDB] dark:border-neutral-800 bg-[#E4E6EB] dark:bg-neutral-900" aria-label="Community directory">{[false,true].map(m=><button key={String(m)} aria-pressed={filters.mine===m} onClick={()=>{if(m&&!actor){askForAccount();return}setFilters(f=>({...f,mine:m,city:m?'':initialCity}));setError('')}} className={'min-h-11 text-xs font-black rounded-lg '+(filters.mine===m?'bg-white dark:bg-neutral-800 shadow-sm':'text-[#65676B] dark:text-neutral-400')}>{m?'My Communities':'Discover'}</button>)}</div>
   <div className="flex items-center gap-2">
     <label className={'flex-1 min-w-0 flex items-center gap-2 '+input}><Search className="w-4 h-4 shrink-0 text-[#65676B]"/><span className="sr-only">Search communities</span><input type="search" maxLength={100} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find a circle…" className="w-full min-w-0 bg-transparent outline-none min-h-10"/></label>
     <button type="button" onClick={()=>setFilterOpen(x=>!x)} aria-label={'City and filters: '+(filters.city||'Worldwide')} aria-expanded={filterOpen} className={input+' shrink-0 flex items-center gap-1 text-xs font-bold'}>{filters.city?<MapPin className="w-4 h-4"/>:<Globe2 className="w-4 h-4"/>}<span className="max-w-[64px] truncate">{filters.city||'Worldwide'}</span><Filter className="w-4 h-4"/></button>
   </div>
   {filterOpen&&<div className="rounded-xl p-3 border border-[#DBDBDB] dark:border-neutral-800 bg-white dark:bg-neutral-950 space-y-2"><label className="flex flex-col gap-1 text-xs font-bold">City (blank for Worldwide)<input className={input} maxLength={80} value={filters.city} onChange={e=>setFilters(f=>({...f,city:e.target.value}))}/></label><button className="min-h-11 text-xs font-bold text-[#075CE5] dark:text-orange-300" onClick={()=>setFilters(f=>({...f,city:''}))}>Worldwide</button><label className="flex flex-col gap-1 text-xs font-bold">Emotional focus<select className={input} value={filters.theme} onChange={e=>setFilters(f=>({...f,theme:e.target.value}))}><option value="">All</option>{communityThemes.map(x=><option key={x}>{x}</option>)}</select></label></div>}
   <div className="flex gap-2 overflow-x-auto pb-1" tabIndex={0} aria-label="Interest filters">{['',...communityCategories].map(x=><button type="button" key={x} aria-pressed={filters.category===x} onClick={()=>setFilters(f=>({...f,category:x}))} className={'min-h-11 shrink-0 rounded-full px-3 text-xs font-bold border '+(filters.category===x?'border-[#005254] bg-[#E0F4EE] text-[#005254] dark:bg-teal-950 dark:border-teal-400 dark:text-teal-200':'bg-white dark:bg-neutral-950 border-[#DBDBDB] dark:border-neutral-700 text-[#65676B] dark:text-neutral-300')}>{x||'All'}</button>)}</div>
   <h2 className="text-lg font-black">{filters.mine?'Your circles':filters.city?'Discover in '+filters.city:'Explore worldwide'}</h2>
   {error&&<p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
   {phase==='loading'&&!rows.length&&<p role="status" className="text-sm py-6 text-center text-[#65676B] dark:text-neutral-400">Loading communities…</p>}
   {phase==='unavailable'&&<div role="alert" className="p-4 rounded-2xl border border-[#DBDBDB] dark:border-neutral-800 text-sm">Communities are unavailable right now. <button className="min-h-11 font-bold underline" onClick={()=>void load()}>Retry</button></div>}
   {phase==='ready'&&!rows.length&&<div className="text-center rounded-2xl border border-[#DBDBDB] dark:border-neutral-800 bg-white dark:bg-neutral-950 py-8 px-5 space-y-3"><UsersRound className="w-9 h-9 mx-auto text-[#075CE5] dark:text-orange-300"/><h3 className="font-black">{filters.mine?'No communities yet':'No matching communities'}</h3><p className="text-sm text-[#65676B] dark:text-neutral-400">{filters.mine?'Discover a community to join or start your own.':'Browse worldwide or start a community around something you love.'}</p><button className="min-h-11 px-3 rounded-xl font-bold text-sm bg-[#E7F3FF] dark:bg-neutral-800 text-[#075CE5] dark:text-orange-300" onClick={()=>{setFilters({mine:false,query:'',city:'',category:'',theme:''});setSearch('')}}>Discover worldwide</button></div>}
   <div className="space-y-3">{rows.map(c=><CommunityCard key={c.id} community={c} onOpen={()=>open(c)} onMembership={()=>fromCard(c)} busy={busy}/>)}</div>
   {hasMore&&<button type="button" disabled={phase==='loading'||busy} onClick={()=>void load(true)} className="min-h-11 w-full font-bold text-sm text-[#075CE5] dark:text-orange-300">Load more</button>}
 </div>
}
