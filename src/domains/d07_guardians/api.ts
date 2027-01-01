import { supabase } from '@/lib/supabase';
import { getCurrentUserProfile, toAuthId } from '../d01_auth';
import { publishMediaIntent, acknowledgeMediaIntent, recoverMediaIntent, cancelMediaIntent } from '../d13_media';
import type { VibeGuardian } from '../d06_trails';

export interface GuardianRegistration {
  guardianType: 'pro' | 'local';
  city: string;
  bio: string;
  pricingType?: 'hourly' | 'flat';
  rate?: number;
  linkedTrailIds: string[];
  selfie: Blob;
}
type PublicProfile = {id:string;handle:string;display_name:string|null;photo_url:string|null};
type GuardianRow = {profile_id:string;guardian_type:'pro'|'local';city:string;bio:string;pricing_mode:'hourly'|'flat'|null;rate:number|null;currency:string;linked_trail_ids:string[];selfie_captured_at:string};
async function profileMap(ids:string[]):Promise<Map<string,PublicProfile>> {
  const {data,error}=await supabase.from('profiles').select('id,handle,display_name,photo_url').in('id',ids);
  if(error) throw new Error('Could not resolve Guardian profiles: '+error.message);
  return new Map((data||[]).map((p:PublicProfile)=>[p.id,p]));
}
function toGuardian(row:GuardianRow, profiles:Map<string,PublicProfile>):VibeGuardian {
  const profile=profiles.get(row.profile_id);
  if(!profile) throw new Error('Registered Guardian has no real profile: '+row.profile_id);
  return {
    id:profile.id,name:profile.display_name||profile.handle,handle:'@'+profile.handle.replace(/^@/,''),
    avatarUrl:profile.photo_url||'',avatar_url:profile.photo_url||'',
    selfieCapturedAt:row.selfie_captured_at,type:row.guardian_type,
    city:row.city,bio:row.bio,
    pricingType:row.pricing_mode||undefined,
    hourlyRate:row.pricing_mode==='hourly'?Number(row.rate):undefined,
    flatRate:row.pricing_mode==='flat'?Number(row.rate):undefined,
    currency:row.currency,
    offeredTrailId:row.linked_trail_ids?.[0],
    curated_trail_ids:row.linked_trail_ids||[]
  };
}
export async function fetchVibeGuardians():Promise<VibeGuardian[]> {
  const {data,error}=await supabase.from('guardian_profiles').select('*')
    .order('selfie_captured_at',{ascending:false}).limit(100);
  if(error) throw new Error('Could not load real Guardian directory: '+error.message);
  const rows=(data||[]) as GuardianRow[];
  const profiles=await profileMap(rows.map(r=>r.profile_id));
  // One missing profile must not hide everyone else.
  return rows.filter(r=>profiles.has(r.profile_id)).map(r=>toGuardian(r,profiles));
}
export async function registerGuardian(input:GuardianRegistration):Promise<VibeGuardian> {
  const profile=await getCurrentUserProfile();
  if(!profile) throw new Error('Sign in to become a Guardian.');
  if(input.guardianType==='pro' && profile.accountType!=='pro') throw new Error('Pro Guardian registration requires an eligible Pro profile.');
  if(input.selfie.type!=='image/jpeg'||!input.selfie.size) throw new Error('A fresh front-camera selfie is required.');
  const {data:auth,error:authError}=await supabase.auth.getUser();
  if(authError||!auth.user) throw new Error('Your authenticated session is unavailable.');
  const actor=auth.user.id;
  if(await toAuthId(profile.id)!==actor)throw new Error('Account changed.');
  const data=await publishMediaIntent(actor,'guardian',profile.id,{
    profile_id:profile.id,guardian_type:input.guardianType,city:input.city,bio:input.bio,
    pricing_mode:input.guardianType==='pro'?input.pricingType:null,
    rate:input.guardianType==='pro'?input.rate:null,linked_trail_ids:input.linkedTrailIds
  },input.selfie);
  if ((await supabase.auth.getSession()).data.session?.user.id !== actor) throw new Error('Account changed.');
  const guardian=toGuardian(data as GuardianRow,await profileMap([profile.id]));
  if ((await supabase.auth.getSession()).data.session?.user.id !== actor) throw new Error('Account changed.');
  return guardian;
}

export async function recoverGuardianPublication(profileId:string){
 const actor=await toAuthId(profileId);if(!actor)return null;
 const data=await recoverMediaIntent(actor,'guardian',profileId);
 if(!data)return null;
 const result=toGuardian(data as GuardianRow,await profileMap([profileId]));
 if((await supabase.auth.getSession()).data.session?.user.id!==actor)return null;
 return result;
}
export async function acknowledgeGuardianPublication(profileId:string){
 const actor=await toAuthId(profileId);if(actor&&(await supabase.auth.getSession()).data.session?.user.id===actor)acknowledgeMediaIntent(actor,'guardian',profileId);
}
export async function cancelGuardianPublication(profileId:string){
 const actor=await toAuthId(profileId);if(actor)await cancelMediaIntent(actor,'guardian',profileId);
}
