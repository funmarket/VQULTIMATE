import { supabase } from '@/lib/supabase';
import { HandshakeRecord, HandshakeStatus, HandshakeSnapshot } from './types';

const requestChanges = new Set<() => void>();
export function onHandshakeRequestChanged(listener: () => void): () => void {
  requestChanges.add(listener);
  return () => { requestChanges.delete(listener); };
}
function notifyHandshakeRequestChanged() { for (const listener of requestChanges) listener(); }

async function authenticatedActor(expected?: string): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  const actual = data.session?.user.id;
  if (error || !actual || (expected && actual !== expected)) throw new Error('Handshake session unavailable.');
  return actual;
}

export async function getHandshakeStatus(currentUserId: string, guardianId: string, expectedActor?: string): Promise<HandshakeSnapshot> {
  if (!currentUserId || !guardianId) return { status:'none', eligible:false };
  const actor = await authenticatedActor(expectedActor);
  const { data, error } = await supabase.rpc('rpc_handshake_pair', {
    p_actor:actor, p_profile:currentUserId, p_other:guardianId
  });
  if (error || !data) throw new Error('Handshake status unavailable.');
  const snapshot = data as HandshakeSnapshot;
  if (!['none','pending_sent','pending_received','accepted','declined'].includes(snapshot.status)) throw new Error('Invalid Handshake state.');
  return snapshot;
}

export async function initiateHandshake(requesterId: string, guardianId: string, expectedActor?: string): Promise<{success:boolean;handshake?:HandshakeRecord;error?:string}> {
  try {
    const actor=await authenticatedActor(expectedActor);
    const { data,error }=await supabase.rpc('rpc_handshake_request',{
      p_actor:actor,p_profile:requesterId,p_other:guardianId,p_id:'hs_'+crypto.randomUUID()
    });
    if(error || !data) return {success:false,error:error?.message||'Handshake request was not saved.'};
    notifyHandshakeRequestChanged();
    return {success:true,handshake:data as HandshakeRecord};
  } catch { return {success:false,error:'Handshake request unavailable.'}; }
}

async function decideHandshake(handshakeId:string, guardianId:string, accept:boolean, expectedActor?:string):Promise<{success:boolean;handshake?:HandshakeRecord;error?:string}> {
  try {
    const actor=await authenticatedActor(expectedActor);
    const {data,error}=await supabase.rpc('rpc_handshake_decide',{
      p_actor:actor,p_recipient:guardianId,p_id:handshakeId,p_accept:accept
    });
    if(error||!data) return {success:false,error:error?.message||'Handshake decision was not saved.'};
    notifyHandshakeRequestChanged();
    return {success:true,handshake:data as HandshakeRecord};
  } catch { return {success:false,error:'Handshake decision unavailable.'}; }
}

export async function acceptHandshake(handshakeId:string,guardianId:string,expectedActor?:string) {
  return decideHandshake(handshakeId,guardianId,true,expectedActor);
}
export async function declineHandshake(handshakeId:string,guardianId:string,expectedActor?:string) {
  return decideHandshake(handshakeId,guardianId,false,expectedActor);
}
export async function hasCompletedHandshake(user1Id:string,user2Id:string,expectedActor?:string):Promise<boolean> {
  return (await getHandshakeStatus(user1Id,user2Id,expectedActor)).eligible;
}
