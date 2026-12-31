import { supabase } from '@/lib/supabase';
import { PROFILE_COLUMNS } from '@/lib/profileColumns';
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
    reputation: 0,
    role: row.account_type === 'pro' ? 'guardian' : 'explorer',
    created_at: String(row.created_at || ''),
  };
}

export async function fetchDemoProfiles(): Promise<UserProfile[]> {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS)
    .order('created_at', { ascending: true }).limit(30);
  if (error) { console.warn('Unable to read public profiles:', error.message); return []; }
  return (data || []).map(fromProfile);
}

export async function fetchPublicProfile(userId: string): Promise<UserProfile | null> {
  const { data, error } = await supabase.from('profiles')
    .select(PROFILE_COLUMNS).eq('id', userId).maybeSingle();
  if (error) { console.warn('Unable to read profile:', error.message); return null; }
  return data ? fromProfile(data) : null;
}

export async function fetchPublicProfileByHandle(handle: string): Promise<UserProfile | null> {
  const cleanHandle = handle.replace(/^@/, '').trim();
  if (!cleanHandle) return null;
  const { data, error } = await supabase.from('profiles')
    .select(PROFILE_COLUMNS).ilike('handle', cleanHandle.replace(/[\\%_]/g, '\\$&')).maybeSingle();
  if (error) { console.warn('Unable to read profile by handle:', error.message); return null; }
  return data ? fromProfile(data) : null;
}

/** Profiles in the order asked for; unknown ids are left out. */
export async function fetchProfilesByIds(ids: string[]): Promise<UserProfile[]> {
  if (!ids.length) return [];
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).in('id', ids);
  if (error) { console.warn('Unable to read profiles:', error.message); return []; }
  const byId = new Map((data || []).map(row => [String(row.id), fromProfile(row)]));
  return ids.flatMap(id => byId.get(id) ?? []);
}

/** D02's single transactional edit command. The server returns only owner's permitted snapshot. */
export class ProfileSaveError extends Error {
  constructor(message: string, readonly definitive: boolean) { super(message); }
}
export type SavedProfileSnapshot = { profile: Record<string, unknown>; preferences: Record<string, unknown>; admin: boolean };
export async function saveProfileFields(actor: string, profileId: string, fields: Record<string, unknown>): Promise<SavedProfileSnapshot> {
  const { data, error } = await supabase.rpc('rpc_save_profile', { p_actor: actor, p_profile_id: profileId, p_edits: fields });
  if (error) throw new ProfileSaveError(error.message, /^(22|23|42|P0)[0-9A-Z]{3}$/.test(error.code || ''));
  if (!data?.profile || data.profile.id !== profileId || !data.preferences || typeof data.admin !== 'boolean') {
    throw new ProfileSaveError('Profile save acknowledgement unavailable.', false);
  }
  return data;
}
