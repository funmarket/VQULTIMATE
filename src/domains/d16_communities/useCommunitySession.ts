import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {supabase} from '../../lib/supabase';
import {toAuthId} from '../d01_auth';
type Scope={actor:string|null|undefined;profile:string|undefined;epoch:number};
/** A D16 operation scope only; Supabase/D01 still own authentication. */
export function useCommunitySession(profile:string|undefined){
 const ref=useRef<Scope>({actor:undefined,profile,epoch:0});
 const [scope,setScope]=useState(ref.current);
 useLayoutEffect(()=>{
   if(ref.current.profile!==profile){ref.current={actor:undefined,profile,epoch:ref.current.epoch+1};setScope(ref.current)}
 },[profile]);
 useEffect(()=>{
   let live=true,version=0;
   const publish=(actor:Scope['actor'])=>{
     ref.current={actor,profile,epoch:ref.current.epoch+1};setScope(ref.current);
   };
   const resolve=(actor:string|null)=>{
     const run=++version;publish(actor===null?null:undefined);
     if(actor&&profile) void toAuthId(profile).then(mapped=>{
       if(live&&run===version&&mapped===actor) publish(actor);
     }).catch(()=>{});
   };
   const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
     const actor=session?.user.id??null;
     if(event!=='SIGNED_OUT'&&ref.current.actor===actor&&ref.current.profile===profile)return;
     resolve(actor);
   });
   return ()=>{live=false;version++;ref.current={actor:undefined,profile:undefined,epoch:ref.current.epoch+1};subscription.unsubscribe()};
 },[profile]);
 // Never display a prior profile's scoped state during rerender before effects.
 return scope.profile===profile?scope:{actor:undefined,profile,epoch:ref.current.epoch+1};
}
