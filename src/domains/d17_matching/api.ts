import { supabase } from '@/lib/supabase';
import { ConnectionPull, ConfirmedVibe, PullActionResult } from './types';

export async function sendConnectionPull(
  senderId: string,
  recipientId: string,
  reason?: string
): Promise<PullActionResult> {
  if (!senderId) {
    return { success: false, error: 'Guests must authenticate before protected social actions.' };
  }
  if (senderId === recipientId) {
    return { success: false, error: 'Users cannot PULL themselves.' };
  }

  try {
    // Check if pending pull already exists between users
    const { data: existing } = await supabase
      .from('connection_pulls')
      .select('id, status')
      .or(`and(sender_id.eq.${senderId},recipient_id.eq.${recipientId}),and(sender_id.eq.${recipientId},recipient_id.eq.${senderId})`)
      .maybeSingle();

    if (existing) {
      return { success: false, error: 'A connection pull is already pending or established with this explorer.' };
    }

    const { data, error } = await supabase
      .from('connection_pulls')
      .insert([
        {
          sender_id: senderId,
          recipient_id: recipientId,
          reason: reason || 'Sent connection Pull to expand mutual district orbit.',
          status: 'pending',
          created_at: new Date().toISOString()
        }
      ])
      .select()
      .single();

    if (error) {
      console.warn('Supabase sendConnectionPull error:', error);
      if (error.code === '23505' || error.message?.includes('unique') || error.message?.includes('duplicate')) {
        return { success: false, error: 'A connection pull is already pending with this explorer.' };
      }
      return { success: false, error: error.message };
    }
    return { success: true, pull: data as ConnectionPull };
  } catch (err: any) {
    const msg = err?.message || '';
    if (msg.includes('unique') || msg.includes('duplicate')) {
      return { success: false, error: 'A connection pull is already pending with this explorer.' };
    }
    return { success: false, error: msg || 'Failed to send Connection Pull' };
  }
}

async function answerPull(pullId: string, accept: boolean): Promise<PullActionResult> {
  const { error } = await supabase.rpc('rpc_respond_connection_pull', { p_pull_id: pullId, p_accept: accept });
  if (error) {
    console.warn('Connection pull answer was not saved:', error.message);
    return { success: false, error: 'Your answer could not be saved. Please try again.' };
  }
  return { success: true };
}

/** Accepting also creates the Confirmed Vibe that unlocks direct messages, in one server step. */
export const acceptConnectionPull = (pullId: string) => answerPull(pullId, true);
export const passConnectionPull = (pullId: string) => answerPull(pullId, false);

export async function fetchPendingPulls(userId: string): Promise<ConnectionPull[]> {
  if (!userId) return [];
  try {
    const { data, error } = await supabase
      .from('connection_pulls')
      .select('*')
      .eq('recipient_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error || !data) return [];
    return data as ConnectionPull[];
  } catch {
    return [];
  }
}

export async function fetchConfirmedVibes(userId: string): Promise<ConfirmedVibe[]> {
  if (!userId) return [];
  try {
    const { data, error } = await supabase
      .from('confirmed_vibes')
      .select('*')
      .or(`user_1_id.eq.${userId},user_2_id.eq.${userId}`)
      .order('unlocked_at', { ascending: false })
      .limit(200);

    if (error || !data) return [];
    return data as ConfirmedVibe[];
  } catch {
    return [];
  }
}

export async function checkHasConfirmedVibe(user1Id: string, user2Id: string): Promise<boolean> {
  if (!user1Id || !user2Id) return false;
  try {
    const { data, error } = await supabase
      .from('confirmed_vibes')
      .select('id')
      .or(`and(user_1_id.eq.${user1Id},user_2_id.eq.${user2Id}),and(user_1_id.eq.${user2Id},user_2_id.eq.${user1Id})`)
      .maybeSingle();

    if (!error && data) return true;
    return false;
  } catch {
    return false;
  }
}
