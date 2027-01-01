import {supabase} from '../../lib/supabase';
import {beginProfileSession,toAuthId} from '../d01_auth';
import type {OrganizerAuthority,VerifiedBusiness} from './types';
export async function fetchEventAuthority(profileId:string|null):Promise<OrganizerAuthority>{
 if(!profileId)return {pro:false,businesses:[]};
 const actor=await toAuthId(profileId);if(!actor)throw Error('Account changed.');
 const guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('d09_event_authority');await guard.assertCurrent();
  if(error||!data||typeof data.pro!=='boolean'||!Array.isArray(data.businesses))throw error||Error('Organizer authority unavailable.');
  return data;
 }finally{guard.dispose();}
}
async function adminCall(name:string,args:Record<string,unknown>={}){
 const {data:session}=await supabase.auth.getSession();const actor=session.session?.user.id;
 if(!actor)throw Error('Sign in as administrator.');
 const guard=await beginProfileSession(actor);
 try{const {data,error}=await supabase.rpc(name,args);await guard.assertCurrent();if(error)throw error;return data;}finally{guard.dispose();}
}
export async function fetchVerifiedBusinesses():Promise<VerifiedBusiness[]>{const data=await adminCall('d09_admin_list_businesses');if(!Array.isArray(data))throw Error('Organizations unavailable.');return data;}
export async function registerVerifiedBusiness(id:string,name:string,kind:'business'|'venue',placeId:string|null,handle:string){return adminCall('d09_admin_register_business',{p_id:id,p_name:name,p_kind:kind,p_place:placeId,p_handle:handle});}
export async function setBusinessOperator(id:string,handle:string,active:boolean){return adminCall('d09_admin_set_operator',{p_business:id,p_handle:handle,p_active:active});}
export async function setBusinessActive(id:string,active:boolean){return adminCall('d09_admin_set_business',{p_id:id,p_active:active});}
