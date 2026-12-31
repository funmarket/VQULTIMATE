import { acquireHighAccuracyPosition } from '../d04_geo_presence';
import { toAuthId } from '../d01_auth';
import { supabase } from '@/lib/supabase';
import { fetchSinglePlaceStatistics,savedNumber,type PlaceStatsStatus } from './stats';

export type ValidationResponse='yes'|'no'|'abstain';
export interface PlaceValidationSummary {
 status:PlaceStatsStatus;
 averageConfidence:number|null;
 count:number|null;
 baselineConfidence:number;
 checkins:number|null;
 reward:number|null;
 pool:number|null;
}
export interface ProximityValidationPayload {
 placeId:string;placeTitle:string;placeRating?:number;placeCategory?:string;placeLat?:number;placeLng?:number;
 userId:string;userName?:string;userAvatar?:string;userLat?:number;userLng?:number;
 response:ValidationResponse;vibeTags?:string[];changeTags?:string[];comment?:string;receiptPhotoUrl?:string;
}
export interface ProximityValidationResult {
 success:boolean;response:ValidationResponse;confidenceChange:number|null;newConfidence:number|null;
 newConfirmationsCount:number|null;rewardPoints:number|null;karmaEarned?:number;error?:string;
}
export async function fetchPlaceValidations(placeId:string,placeRating?:number):Promise<PlaceValidationSummary>{
 const stats=await fetchSinglePlaceStatistics(placeId);
 return {status:stats.status,averageConfidence:stats.confidence,count:stats.confirmations,
 baselineConfidence:Math.round((placeRating??4)*20),checkins:stats.checkins,reward:stats.reward,pool:stats.pool};
}
export async function submitProximityValidation(payload:ProximityValidationPayload):Promise<ProximityValidationResult>{
 const {placeId,userLat,userLng,response,vibeTags=[],changeTags=[],comment,receiptPhotoUrl}=payload;
 const unknown={response,confidenceChange:null,newConfidence:null,newConfirmationsCount:null,rewardPoints:null};
 if(response==='abstain')return {success:true,...unknown};
 const {data:session,error:sessionError}=await supabase.auth.getSession();
 const actor=session.session?.user.id;
 if(sessionError||!actor||(await toAuthId(payload.userId))?.toLowerCase()!==actor.toLowerCase())return {success:false,...unknown,error:'Sign in before validating a place.'};
 let coords=userLat!=null&&userLng!=null?{latitude:userLat,longitude:userLng}:null;
 if(!coords){
  try{coords=(await acquireHighAccuracyPosition()).coords;}
  catch{return {success:false,...unknown,error:'Turn on location so we can confirm you are at this place.'};}
 }
 const {data,error}=await supabase.rpc('rpc_submit_checkin_and_validation',{
  p_actor:actor,p_place_id:placeId,p_lat:coords.latitude,p_lng:coords.longitude,p_verdict:response,
  p_vibe_tags:response==='yes'?vibeTags:changeTags,p_comment:comment?.trim()||'',p_receipt_url:receiptPhotoUrl||null
 });
 if(error||!data?.success)return {success:false,...unknown,error:error?.message||data?.error||'Validation failed.'};
 // The write succeeded. Incomplete result fields trigger a read, not another write or a guessed value.
 let confidence=savedNumber(data.new_confidence),count=savedNumber(data.confirmations_count);
 if(confidence===null||count===null){
  const stored=await fetchSinglePlaceStatistics(placeId);
  if(stored.status==='available'){confidence=stored.confidence;count=stored.confirmations;}
 }
 const karma=savedNumber(data.karma_earned);
 return {success:true,response,confidenceChange:savedNumber(data.applied_confidence_delta),
 newConfidence:confidence,newConfirmationsCount:count,rewardPoints:savedNumber(data.vq_earned),...(karma===null?{}:{karmaEarned:karma})};
}
