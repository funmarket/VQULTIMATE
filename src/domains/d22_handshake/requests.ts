import { supabase } from '@/lib/supabase';
import { fetchProfilesByIds } from '../d02_profiles';

export interface HandshakeRequest {
  id: string;
  requesterId: string;
  name: string;
  handle: string;
  avatarUrl: string;
}

/** Requests waiting for this person's answer. A failed read is an error, not an empty list. */
export async function fetchIncomingRequests(userId: string): Promise<HandshakeRequest[]> {
  const { data, error } = await supabase
    .from('handshakes')
    .select('id,user_id')
    .eq('guardian_id', userId)
    .eq('status', 'pending')
    .order('issued_at', { ascending: false })
    .limit(50);
  if (error || !data) throw new Error('Could not load Handshake requests: ' + (error?.message || 'No result'));
  if (!data.length) return [];

  const profiles = await fetchProfilesByIds(data.map(row => row.user_id));
  const byId = new Map(profiles.map(p => [p.id, p]));
  return data.map(row => {
    const profile = byId.get(row.user_id);
    const handle = String(profile?.username || '').replace(/^@/, '');
    return {
      id: row.id,
      requesterId: row.user_id,
      name: profile?.full_name || handle || 'Explorer',
      handle: handle ? '@' + handle : '',
      avatarUrl: profile?.avatar_url || ''
    };
  });
}

/** How many requests wait for this person. Zero when it cannot be read: the list itself shows the error. */
export async function countIncomingRequests(userId: string, strict = false): Promise<number> {
  const { count, error } = await supabase
    .from('handshakes')
    .select('id', { count: 'exact', head: true })
    .eq('guardian_id', userId)
    .eq('status', 'pending');
  if (strict && (error || count === null)) throw new Error('Handshake count unavailable');
  if (error) console.warn('Unable to count Handshake requests:', error.message);
  return count ?? 0;
}
