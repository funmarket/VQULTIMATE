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

  try {
    // 12-Hour float for global floating bottles
    const expiresAt = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    const newBottleData = {
      room_id: payload.roomId,
      sender_alias_id: payload.senderAliasId,
      sender_alias_handle: payload.senderAliasHandle,
      sender_user_id: payload.senderUserId,
      content: payload.content.trim(),
      picked_up: false,
      created_at: new Date().toISOString(),
      expires_at: expiresAt
    };

    const { data, error } = await supabase
      .from('drift_bottles')
      .insert([newBottleData])
      .select()
      .single();

    if (error) {
      console.warn('castDriftBottle Supabase error:', error.message);
      return { success: false, error: error.message };
    }
    return { success: true, bottle: data as DriftBottle };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to cast bottle' };
  }
}

// Global Floating Bottles across all 12 rooms (12-hour expiration)
export async function fetchFloatingBottles(_roomId?: string): Promise<DriftBottle[]> {
  try {
    const now = new Date().toISOString();
    // Active floating bottles across ALL 12 rooms
    const { data, error } = await supabase
      .from('drift_bottles')
      .select('*')
      .eq('picked_up', false)
      .gt('expires_at', now)
      .order('created_at', { ascending: false })
      .limit(50);

    if (!error && data) {
      return data as DriftBottle[];
    }
  } catch (err) {
    console.warn('fetchFloatingBottles error:', err);
  }
  return [];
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
