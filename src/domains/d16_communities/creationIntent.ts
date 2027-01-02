import type {CommunityForm} from './types';
export type CommunityCreationIntent={id:string;form:CommunityForm};
const key=(actor:string)=>'vq-c01-create:'+actor;
export function readCommunityCreationIntent(actor:string):CommunityCreationIntent|null{
 try{const p=JSON.parse(sessionStorage.getItem(key(actor))||'null');return p&&typeof p.id==='string'&&p.form?p:null}catch{return null}
}
export function retainCommunityCreationIntent(actor:string,intent:CommunityCreationIntent){
 try{sessionStorage.setItem(key(actor),JSON.stringify(intent))}catch{/* storage can be unavailable */}
}
export function clearErasedCommunityDraft(actor:string){
 try{sessionStorage.removeItem(key(actor))}catch{/* optional session storage */}
}
