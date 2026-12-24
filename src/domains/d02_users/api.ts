import { supabase } from '@/lib/supabase';
import { UserProfile } from './types';

/** Hydrate actual published Supabase profile records without invented values. */
function fromProfile(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    username: String(row.handle || ''),
    full_name: String(row.display_name || row.handle || ''),
    avatar_url: typeof row.photo_url === 'string' ? row.photo_url : '',
    bio: typeof row.bio === 'string' ? row.bio : '',
    city: typeof row.city === 'string' ? row.city : '',
    district: typeof row.city === 'string' ? row.city : '',
    interests: Array.isArray(row.interests) ? row.interests as string[] : [],
    vq_balance: Number(row.points ?? 0),
    reputation: 0,
    role: row.account_type === 'pro' ? 'guardian' : 'explorer',
    created_at: String(row.created_at || ''),
  };
}

export async function fetchDemoProfiles(): Promise<UserProfile[]> {
  const { data, error } = await supabase.from('profiles').select('*')
    .order('created_at', { ascending: true }).limit(30);
  if (error) { console.warn('Unable to read public profiles:', error.message); return []; }
  return (data || []).map(fromProfile);
}

export async function fetchPublicProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await supabase.from('profiles')
    .select('*').eq('id', userId).maybeSingle();
  if (error) { console.warn('Unable to read profile:', error.message); return null; }
  return data ? fromProfile(data) : null;
}

export async function fetchPublicProfileByHandle(handle: string): Promise<UserProfile | null> {
  const cleanHandle = handle.replace(/^@/, '').trim();
  if (!cleanHandle) return null;
  const { data, error } = await supabase.from('profiles')
    .select('*').ilike('handle', cleanHandle.replace(/[\\%_]/g, '\\$&')).maybeSingle();
  if (error) { console.warn('Unable to read profile by handle:', error.message); return null; }
  return data ? fromProfile(data) : null;
}

/** Profiles in the order asked for; unknown ids are left out. */
export async function fetchProfilesByIds(ids: string[]): Promise<UserProfile[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase.from('profiles').select('*').in('id', ids);
  if (error) { console.warn('Unable to read profiles:', error.message); return []; }
  const byId = new Map((data || []).map(row => [String(row.id), fromProfile(row)]));
  return ids.flatMap(id => byId.get(id) ?? []);
}
