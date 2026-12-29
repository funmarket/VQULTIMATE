import { supabase } from '@/lib/supabase';
import { fetchProfilesByIds, UserProfile } from '../d02_profiles';
import { FollowState, FollowStateResult, SocialFollowResult } from './types';

export async function followUser(followerId: string, targetUserId: string): Promise<SocialFollowResult> {
  if (!followerId) {
    return { success: false, following: false, error: 'Guests must authenticate before protected social actions.' };
  }
  if (followerId === targetUserId) {
    return { success: false, following: false, error: 'Users cannot ECHO themselves.' };
  }

  try {
    const { error } = await supabase
      .from('follows')
      .insert([{ follower_id: followerId, following_id: targetUserId, created_at: new Date().toISOString() }]);

    if (error) {
      console.warn('Supabase follow error:', error);
      return { success: false, following: false, error: error.message };
    }
    return { success: true, following: true };
  } catch (err: any) {
    return { success: false, following: false, error: err?.message || 'Failed to ECHO user' };
  }
}

export async function unfollowUser(followerId: string, targetUserId: string): Promise<SocialFollowResult> {
  if (!followerId) {
    return { success: false, following: true, error: 'Guests must authenticate before protected social actions.' };
  }

  try {
    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('follower_id', followerId)
      .eq('following_id', targetUserId);

    if (error) {
      console.warn('Supabase unfollow error:', error);
      return { success: false, following: true, error: error.message };
    }
    return { success: true, following: false };
  } catch (err: any) {
    return { success: false, following: true, error: err?.message || 'Failed to remove from Orbit' };
  }
}

export async function checkIsFollowing(followerId: string, targetUserId: string): Promise<boolean> {
  if (!followerId || !targetUserId || followerId === targetUserId) return false;
  try {
    const { data, error } = await supabase
      .from('follows')
      .select('id')
      .eq('follower_id', followerId)
      .eq('following_id', targetUserId)
      .maybeSingle();

    if (!error && data) return true;
    return false;
  } catch {
    return false;
  }
}

async function readIdForms(id: string): Promise<{ ids: string[]; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('vq_ids_of', { p_id: id });
    if (error) return { ids: [], error: error.message };
    const ids = [...new Set([id, ...((data as string[] | null) || [])].filter(Boolean))];
    return { ids };
  } catch (err: any) {
    return { ids: [], error: err?.message || 'Could not check ECHO.' };
  }
}

async function readFollowBetween(fromIds: string[], toIds: string[]): Promise<{ following: boolean; error?: string }> {
  if (fromIds.length === 0 || toIds.length === 0) return { following: false };
  try {
    const { data, error } = await supabase
      .from('follows')
      .select('id')
      .in('follower_id', fromIds)
      .in('following_id', toIds)
      .limit(1);

    if (error) return { following: false, error: error.message };
    return { following: Boolean(data && data.length > 0) };
  } catch (err: any) {
    return { following: false, error: err?.message || 'Could not check ECHO.' };
  }
}

/** none / i_echo / they_echo / mutual. Mutual uses the same linked-id rule as the database. */
export async function checkFollowState(me: string, other: string): Promise<FollowStateResult> {
  if (!me || !other) return { state: null, error: 'Could not check ECHO.' };
  if (me === other) return { state: 'none' };

  const [myForms, theirForms, mutual] = await Promise.all([
    readIdForms(me),
    readIdForms(other),
    supabase.rpc('vq_is_mutual_echo', { p_other: other })
  ]);
  if (myForms.error || theirForms.error) {
    return { state: null, error: myForms.error || theirForms.error };
  }
  if (mutual.error) {
    return { state: null, error: mutual.error.message };
  }
  if (myForms.ids.some(id => theirForms.ids.includes(id))) return { state: 'none' };

  const [mine, theirs] = await Promise.all([
    readFollowBetween(myForms.ids, theirForms.ids),
    readFollowBetween(theirForms.ids, myForms.ids)
  ]);
  if (mine.error || theirs.error) {
    return { state: null, error: mine.error || theirs.error };
  }

  if (mutual.data === true) return { state: 'mutual' };

  let state: FollowState = 'none';
  if (mine.following && theirs.following) state = 'mutual';
  else if (mine.following) state = 'i_echo';
  else if (theirs.following) state = 'they_echo';
  return { state };
}

export async function fetchOrbitProfiles(userId: string): Promise<UserProfile[]> {
  if (!userId) return [];
  try {
    const { data: followRows, error } = await supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', userId)
      .order('created_at', { ascending: false })
      .limit(150);

    if (error || !followRows || followRows.length === 0) return [];
    const followingIds = followRows.map((r: any) => r.following_id);

    return fetchProfilesByIds(followingIds);
  } catch {
    return [];
  }
}

export async function fetchEchoProfiles(userId: string): Promise<UserProfile[]> {
  if (!userId) return [];
  try {
    const { data: followRows, error } = await supabase
      .from('follows')
      .select('follower_id')
      .eq('following_id', userId)
      .order('created_at', { ascending: false })
      .limit(150);

    if (error || !followRows || followRows.length === 0) return [];
    const followerIds = followRows.map((r: any) => r.follower_id);

    return fetchProfilesByIds(followerIds);
  } catch {
    return [];
  }
}
