import { supabase } from '@/lib/supabase';

export type PlaceStatsStatus = 'loading'|'available'|'unavailable'|'missing';
export interface PlaceStatistics {
  status:PlaceStatsStatus;
  confidence:number|null;
  confirmations:number|null;
  checkins:number|null;
  reward:number|null;
  pool:number|null;
}
export const unknownPlaceStats=(status:Exclude<PlaceStatsStatus,'available'>):PlaceStatistics=>({status,confidence:null,confirmations:null,checkins:null,reward:null,pool:null});
type StatsRow={place_id:string;confidence:unknown;confirmations:unknown;checkins:unknown;reward:unknown;pool:unknown};
export function savedNumber(value:unknown):number|null {
  if((typeof value!=='number'&&typeof value!=='string')||value==='')return null;
  const n=Number(value);return Number.isFinite(n)?n:null;
}
export async function fetchPlaceStatistics(ids:readonly string[],signal?:AbortSignal):Promise<Map<string,PlaceStatistics>>{
  const unique=[...new Set(ids.filter(Boolean))];
  const result=new Map(unique.map(id=>[id,unknownPlaceStats('loading')]));
  for(let i=0;i<unique.length;i+=200){
    const batch=unique.slice(i,i+200);
    try{
      const request=supabase.rpc('vq_place_stats',{p_place_ids:batch});
      const {data,error}=await (signal?request.abortSignal(signal):request);
      signal?.throwIfAborted();
      if(error||!Array.isArray(data))throw Error('Place statistics unavailable');
      const rows=new Map((data as StatsRow[]).map(row=>[row.place_id,row]));
      for(const id of batch){
        const row=rows.get(id);
        if(!row){result.set(id,unknownPlaceStats('missing'));continue;}
        const confirmations=savedNumber(row.confirmations),checkins=savedNumber(row.checkins);
        if(confirmations===null||checkins===null){result.set(id,unknownPlaceStats('unavailable'));continue;}
        result.set(id,{status:'available',confidence:savedNumber(row.confidence),confirmations,checkins,reward:savedNumber(row.reward),pool:savedNumber(row.pool)});
      }
    }catch(error){
      if(signal?.aborted)throw error;
      for(const id of batch)result.set(id,unknownPlaceStats('unavailable'));
    }
  }
  return result;
}
export async function fetchSinglePlaceStatistics(placeId:string):Promise<PlaceStatistics>{
  if(!placeId)return unknownPlaceStats('missing');
  return (await fetchPlaceStatistics([placeId])).get(placeId)??unknownPlaceStats('missing');
}
