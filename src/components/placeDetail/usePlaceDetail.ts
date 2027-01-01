import { useCallback,useEffect,useLayoutEffect,useRef,useState } from 'react';
import { fetchPlaceValidations,type PlacePromotion,type PlaceValidationSummary,type VibePlace } from '../../domains/d05_places';
import { fetchMeetupPage,invalidateActivityDiscovery,subscribeToMeetupUpdates,setMeetupRsvp,type PlaceMeetup } from '../../domains/d10_activities';
import type { UserProfile } from '../../domains/d01_auth';
import {onHiddenPeopleChanged} from '../../domains/d21_safety';
import {mergeGatheringRows,type GatheringCursor} from '../../lib/gatheringPagination';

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
 const [meetupView,setMeetupView]=useState<{scope:string;rows:PlaceMeetup[];status:'ready'|'unavailable';next:GatheringCursor|null}|null>(null);
 const [meetupLoadingMore,setMeetupLoadingMore]=useState(false),loadingMore=useRef(false);
 useLayoutEffect(()=>{
  current.current=scope;++generation.current;++meetupGeneration.current;setChecked(null);setStats(null);setMeetupView(null);loadingMore.current=false;setMeetupLoadingMore(false);setRsvpPending(null);setRsvpError(null);
 },[scope]);
 useLayoutEffect(()=>{live.current=true;return()=>{live.current=false;++generation.current;};},[]);
 const refresh=useCallback(async()=>{
  const run=++generation.current;
  setStats({scope,summary:loadingSummary(place.rating)});
  const summary=await fetchPlaceValidations(place.id,place.rating);
  if(live.current&&current.current===scope&&generation.current===run)setStats({scope,summary});
 },[scope,place.id,place.rating]);
 useEffect(()=>{void refresh();},[refresh]);
 const loadMeetups=useCallback(async()=>{
  if(!live.current||current.current!==scope)return;
  const run=++meetupGeneration.current;loadingMore.current=false;setMeetupLoadingMore(false);
  try{
   const page=await fetchMeetupPage({placeId:place.id,profileId:user?.id??null});
   if(run===meetupGeneration.current&&live.current&&current.current===scope)setMeetupView({scope,rows:page.rows,status:'ready',next:page.next});
  }catch{if(run===meetupGeneration.current&&live.current&&current.current===scope)setMeetupView(old=>({scope,rows:old?.scope===scope?old.rows:[],status:'unavailable',next:old?.scope===scope?old.next:null}));}
 },[scope,place.id,user?.id]);
 useEffect(()=>{void loadMeetups();const stop=subscribeToMeetupUpdates(()=>void loadMeetups());const hidden=onHiddenPeopleChanged(()=>{invalidateActivityDiscovery();setMeetupView(null);void loadMeetups();});return()=>{stop();hidden();};},[loadMeetups]);
 const loadMoreMeetups=async()=>{
  const cursor=meetupView?.scope===scope?meetupView.next:null;if(!cursor||loadingMore.current)return;
  const run=meetupGeneration.current;loadingMore.current=true;setMeetupLoadingMore(true);setRsvpError(null);
  try{
   const page=await fetchMeetupPage({placeId:place.id,cursor,profileId:user?.id??null});
   if(run===meetupGeneration.current&&live.current&&current.current===scope)setMeetupView(old=>old?.scope===scope?{scope,rows:mergeGatheringRows(old.rows,page.rows),status:'ready',next:page.next}:old);
  }catch{if(run===meetupGeneration.current&&live.current&&current.current===scope)setRsvpError('More gatherings unavailable. Retry.');}
  finally{if(run===meetupGeneration.current&&live.current&&current.current===scope){loadingMore.current=false;setMeetupLoadingMore(false);}}
 };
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
    setMeetupView(old=>old?.scope===scope?{...old,rows:old.rows.map(row=>row.id===meetupId?{...row,is_attending:res.isAttending,attendee_count:res.attendeeCount}:row)}:old);
    await loadMeetups();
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
 const addMeetup=(newMeetup:PlaceMeetup)=>{if(live.current&&current.current===scope)setMeetupView(old=>({scope,rows:mergeGatheringRows(old?.scope===scope?old.rows:[],[newMeetup]),status:old?.scope===scope?old.status:'unavailable',next:old?.scope===scope?old.next:null}));};
 return {place,isCheckedIn:checked===scope,freshnessVersion,isActivelyPromoted,rewardPerCheckin,remainingPool,
  refreshStats:refresh,statsStatus:summary.status,checkins:summary.checkins,confidence:summary.averageConfidence,confirmations:summary.count,
  meetups:meetupView?.scope===scope?meetupView.rows:[],meetupStatus:meetupView?.scope===scope?meetupView.status:'loading' as const,setPromotion,handleRsvp,rsvpPending,rsvpError,handleValidationSuccess,addMeetup,loadMoreMeetups,meetupHasMore:!!(meetupView?.scope===scope&&meetupView.next),meetupLoadingMore};
}
