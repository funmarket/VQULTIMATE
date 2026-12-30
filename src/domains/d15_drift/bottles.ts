import { supabase } from '@/lib/supabase';
import type { DriftBottle } from './types';

// Message in a Bottle ("Cast a Drift" & "Pick Up Drift")
export async function castDriftBottle(payload: {
  roomId: string;
  senderAliasId?: string;
  senderAliasHandle: string;
  senderUserId: string;
  content: string;
}): Promise<{ success: boolean; bottle?: DriftBottle; error?: string }> {
  if (!payload.content || payload.content.length > 240) {
    return { success: false, error: 'Bottle message must be between 1 and 240 characters.' };
  }

  const { data, error } = await supabase.rpc('rpc_drift_write', { p_action: 'bottle', p_data: { room_id: payload.roomId, expected_actor: payload.senderUserId, content: payload.content } });
  return error || !data ? { success: false, error: error?.message || 'Bottle unavailable' } : { success: true, bottle: data as DriftBottle };
}

export async function fetchFloatingBottles(_roomId?: string): Promise<DriftBottle[]> {
  const { data, error } = await supabase.rpc('rpc_drift_read', { p_kind: 'bottles' });
  return error || !data ? [] : data as DriftBottle[];
}

export async function pickupDriftBottle(
  bottleId: string,
  _pickerUserId: string,
  pickerHandle: string
): Promise<{ success: boolean; threadId?: string; error?: string }> {
  // The server checks the bottle, opens the private thread and posts the message.
  const { data, error } = await supabase.rpc('rpc_pickup_drift_bottle', {
    p_bottle_id: bottleId,
    p_handle: pickerHandle
  });
  if (error || !data?.success) {
    return { success: false, error: error?.message || data?.error || 'Failed to pickup bottle' };
  }
  return { success: true, threadId: data.thread_id };
}
