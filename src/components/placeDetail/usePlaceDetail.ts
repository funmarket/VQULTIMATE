import { useCallback,useEffect,useLayoutEffect,useRef,useState } from 'react';
import { fetchPlaceValidations,type PlacePromotion,type PlaceValidationSummary,type VibePlace } from '../../domains/d05_places';
import { fetchMeetupsByPlaceId,subscribeToMeetupUpdates,setMeetupRsvp,type PlaceMeetup } from '../../domains/d10_activities';
import type { UserProfile } from '../../domains/d01_auth';

export type PlaceDetail=ReturnType<typeof usePlaceDetail>;
const loadingSummary=(rating?:number):PlaceValidationSummary=>({status:'loading',averageConfidence:null,count:null,baselineConfidence:Math.round((rating??4)*20),checkins:null,reward:null,pool:null});

export function usePlaceDetail(place:VibePlace,user:UserProfile|null){
 const scope=JSON.stringify([place.id,user?.id]);
 const current=useRef(scope),generation=useRef(0),live=useRef(false),meetupGeneration=useRef(0);
 const [stats,setStats]=useState<{scope:string;summary:PlaceValidationSummary}|null>(null);
 const [checked,setChecked]=useState<string|null>(null);
 const [freshnessVersion,setFreshnessVersion]=useState(0);
 const [rsvpPending,setRsvpPending]=useState<string|null>(null);
 const [rsvpError,setRsvpError]=useState<string|null>(null);
 const [meetupView,setMeetupView]=useState<{scope:string;rows:PlaceMeetup[];status:'ready'|'unavailable'}|null>(null);
 useLayoutEffect(()=>{
  current.current=scope;++generation.current;++meetupGeneration.current;setChecked(null);setStats(null);setMeetupView(null);setRsvpPending(null);setRsvpError(null);
 },[scope]);
 useLayoutEffect(()=>{live.current=true;return()=>{live.current=false;++generation.current;};},[]);
 const refresh=useCallback(async()=>{
  const run=++generation.current;
  setStats({scope,summary:loadingSummary(place.rating)});
  const summary=await fetchPlaceValidations(place.id,place.rating);
  if(live.current&&current.current===scope&&generation.current===run)setStats({scope,summary});
 },[scope,place.id,place.rating]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{
  let active=true;
  const load=()=>{const run=++meetupGeneration.current;void fetchMeetupsByPlaceId(place.id).then(rows=>{
   if(active&&run===meetupGeneration.current&&live.current&&current.current===scope)setMeetupView({scope,rows,status:'ready'});
  }).catch(()=>{if(active&&run===meetupGeneration.current&&live.current&&current.current===scope)setMeetupView(old=>({scope,rows:old?.scope===scope?old.rows:[],status:'unavailable'}));});};
  load();const unsubscribe=subscribeToMeetupUpdates(load);
  return()=>{active=false;unsubscribe();};
 },[place.id,scope]);
 const summary=stats?.scope===scope?stats.summary:loadingSummary(place.rating);
 const rewardPerCheckin=summary.reward,remainingPool=summary.pool;
 const isActivelyPromoted=summary.status==='available'&&rewardPerCheckin!==null&&remainingPool!==null&&rewardPerCheckin>0&&remainingPool>=rewardPerCheckin;
 const handleRsvp=async(meetupId:string,attending:boolean)=>{
  if(!user?.id||rsvpPending)return;
  setRsvpPending(meetupId);setRsvpError(null);
  const res=await setMeetupRsvp(meetupId,user.id,attending);
  if(!live.current||current.current!==scope)return;
  if(res.success){
   try{
    const run=++meetupGeneration.current;
    const rows=await fetchMeetupsByPlaceId(place.id);
    if(live.current&&current.current===scope&&run===meetupGeneration.current)setMeetupView({scope,rows,status:'ready'});
   }catch{if(live.current&&current.current===scope)setRsvpError('Attendance saved; refresh unavailable.');}
  }else setRsvpError(res.error);
  if(live.current&&current.current===scope)setRsvpPending(null);
 };
 const handleValidationSuccess=(_newAvg:number|null,_newCount:number|null)=>{
  if(!live.current||current.current!==scope)return;
  setChecked(scope);setFreshnessVersion(version => version + 1);
  void refresh();
 };
 const setPromotion=(_promotion:PlacePromotion|null)=>{if(live.current&&current.current===scope)void refresh();};
 const addMeetup=(newMeetup:PlaceMeetup)=>{if(live.current&&current.current===scope)setMeetupView(old=>({scope,rows:[newMeetup,...(old?.scope===scope?old.rows:[])],status:old?.scope===scope?old.status:'unavailable'}));};
 return {place,isCheckedIn:checked===scope,freshnessVersion,isActivelyPromoted,rewardPerCheckin,remainingPool,
  refreshStats:refresh,statsStatus:summary.status,checkins:summary.checkins,confidence:summary.averageConfidence,confirmations:summary.count,
  meetups:meetupView?.scope===scope?meetupView.rows:[],meetupStatus:meetupView?.scope===scope?meetupView.status:'loading' as const,setPromotion,handleRsvp,rsvpPending,rsvpError,handleValidationSuccess,addMeetup};
}
