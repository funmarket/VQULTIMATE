import {supabase} from '../../lib/supabase';
import {beginProfileSession} from '../d01_auth';
import type {Community,CommunityFilters,CommunityForm,CommunityMember,MembershipAction,ManagerAction,RosterStatus} from './types';

async function command<T>(actor:string, run:()=>PromiseLike<{data:unknown;error:{message:string}|null}>):Promise<T>{
 const scope=await beginProfileSession(actor);
 try {
   const {data,error}=await run();
   await scope.assertCurrent();
   if(error) throw new Error(error.message);
   if(data===null||data===undefined) throw new Error('Community unavailable');
   return data as T;
 } finally {scope.dispose()}
}
async function expectRead<T>(actor:string|null,run:()=>PromiseLike<{data:unknown;error:{message:string}|null}>):Promise<T>{
 if(actor) return command<T>(actor,run);
 const before=await supabase.auth.getSession();
 if(before.data.session) throw new Error('Account changed');
 const {data,error}=await run();
 const after=await supabase.auth.getSession();
 if(after.data.session) throw new Error('Account changed');
 if(error) throw new Error(error.message);
 return data as T;
}
export function listCommunities(actor:string|null,f:CommunityFilters,after:string|null=null){
 return expectRead<Community[]>(actor,()=>supabase.rpc('c01_list',{p_actor:actor,p_mine:f.mine,p_query:f.query,p_city:f.city,p_category:f.category,p_theme:f.theme,p_after:after}));
}
export function fetchCommunity(actor:string|null,id:string){
 return expectRead<Community|null>(actor,()=>supabase.rpc('c01_detail',{p_actor:actor,p_id:id}));
}
export function createCommunity(actor:string,intent:string,form:CommunityForm){
 return command<Community>(actor,()=>supabase.rpc('c01_create',{p_actor:actor,p_intent:intent,p_payload:form}));
}
export function changeMembership(actor:string,id:string,action:MembershipAction){
 return command<Community>(actor,()=>supabase.rpc('c01_member',{p_actor:actor,p_id:id,p_action:action}));
}
export function listCommunityMembers(actor:string,id:string,status:RosterStatus,after:string|null=null){
 return command<CommunityMember[]>(actor,()=>supabase.rpc('c01_roster',{p_actor:actor,p_id:id,p_status:status,p_after:after}));
}
export function manageCommunity(actor:string,id:string,action:ManagerAction,target:string|null){
 return command<Community>(actor,()=>supabase.rpc('c01_manage',{p_actor:actor,p_id:id,p_action:action,p_target:target}));
}
