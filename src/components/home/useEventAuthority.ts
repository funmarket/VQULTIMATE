import {useEffect,useState} from 'react';
import {fetchEventAuthority,type OrganizerAuthorityRead} from '../../domains/d09_business';
import type {UserProfile} from '../../domains/d01_auth';
export function useEventAuthority(user:UserProfile|null){
 const scope=user?.id||'guest';
 const [state,setState]=useState<{scope:string;read:OrganizerAuthorityRead}|null>(null);
 useEffect(()=>{
  let active=true,run=0;
  const load=()=>{const current=++run;setState(old=>old?.scope===scope?old:null);void fetchEventAuthority(user?.id??null).then(data=>{if(active&&run===current)setState({scope,read:{status:'ready',data}});}).catch(()=>{if(active&&run===current)setState({scope,read:{status:'unavailable',data:null}});});};
  load();window.addEventListener('focus',load);window.addEventListener('online',load);
  return()=>{active=false;window.removeEventListener('focus',load);window.removeEventListener('online',load);};
 },[scope]);
 return state?.scope===scope?state.read:{status:'loading',data:null} as const;
}
