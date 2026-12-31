import { supabase } from '@/lib/supabase';
import { PROFILE_COLUMNS } from '@/lib/profileColumns';
import { UserProfile, ProfileRegistration, RegistrationResult, ProfileEdits } from './types';
import { shareRequest } from '../../lib/requests';
import { queuePendingProfileAvatar, uploadPendingProfileAvatar, uploadProfileAvatar, stageProfileAvatar, compensateStagedAvatar, retryOwnAvatarCleanup, type StagedAvatar } from './profileAvatar';
import { saveProfileFields, ProfileSaveError } from '../d02_profiles';
import { beginProfileSession } from './profileSession';

type ProfileRow = Record<string, unknown>;

async function linkedProfile(authId: string, attachPending = true): Promise<UserProfile | null> {
  let row: ProfileRow | null = null;
  for (const id of ['usr_' + authId, authId]) {
    const { data, error } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', id).maybeSingle();
    if (error) throw new Error(error.message);
    if (data) { row = data; break; }
  }
  if (!row) {
    const { data: link, error } = await supabase.from('s00_test_identity_links')
      .select('legacy_profile_id').eq('auth_user_id', authId).maybeSingle();
    if (error) throw new Error(error.message);
    if (link) {
      const found = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', link.legacy_profile_id).maybeSingle();
      if (found.error) throw new Error(found.error.message);
      row = found.data;
    }
  }
  if (!row) return null;
  const { data: admin, error: adminError } = await supabase.from('vq_admin_assignments')
    .select('role').eq('auth_user_id', authId).eq('active', true).maybeSingle();
  if (adminError) throw new Error(adminError.message);
  const { data: prefs, error: preferencesError } = await supabase.from('profile_preferences')
    .select('telegram_handle,x_handle,preferred_contact_method,cozy_diary_mode')
    .eq('profile_id', String(row.id)).maybeSingle();
  if (preferencesError) throw new Error(preferencesError.message);
  let photo = String(row.photo_url || '');
  try {
    if (attachPending) await retryOwnAvatarCleanup(authId);
    const pending = attachPending ? await uploadPendingProfileAvatar(authId, String(row.id)) : null;
    if (pending) photo = pending;
  } catch (error) {
    console.warn('Pending avatar upload failed:', error);
  }
  return hydrateProfile(row, prefs, admin?.role === 'platform_admin', photo);
}

function hydrateProfile(row: ProfileRow, prefs: Record<string, unknown> | null, admin: boolean, photo = String(row.photo_url || '')): UserProfile {
  return {
    id: String(row.id),
    username: String(row.handle || ''),
    full_name: String(row.display_name || row.handle || ''),
    avatar_url: photo,
    bio: String(row.bio || ''),
    district: String(row.city || ''),
    city: String(row.city || ''),
    interests: Array.isArray(row.interests) ? row.interests : [],
    languages: Array.isArray(row.languages) ? row.languages : [],
    xHandle: String(prefs?.x_handle || ''),
    telegramHandle: String(prefs?.telegram_handle || ''),
    contactMethod: String(prefs?.preferred_contact_method || 'none'),
    cozyDiaryMode: Boolean(prefs?.cozy_diary_mode),
    accountType: String(row.account_type || 'vibe'),
    streaks: Number(row.streaks ?? 0),
    reputation: 0,
    role: admin ? 'admin' : row.account_type === 'pro' ? 'guardian' : 'explorer',
    created_at: String(row.created_at || ''),
  };
}

export async function getCurrentUserProfile(): Promise<UserProfile | null> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return linkedProfile(data.user.id);
}

/** Use VQgemini's real email or @username Supabase authentication paths. */
export async function signInWithEmail(identifier: string, password: string): Promise<UserProfile> {
  const value = identifier.trim();
  if (!value || !password) throw new Error('Email or @username and password are required.');
  if (value.includes('@') && !value.startsWith('@')) {
    const { error } = await supabase.auth.signInWithPassword({ email: value, password });
    if (error) throw new Error(error.message);
  } else {
    const username = value.replace(/^@/, '').toLowerCase();
    if (!/^[a-z0-9_]{3,32}$/.test(username)) throw new Error('Invalid username.');
    const { data, error } = await supabase.functions.invoke('sign-in-by-username', { body: { username, password } });
    if (error || !data?.access_token || !data?.refresh_token) {
      const status = (error as { context?: { status?: number } } | null)?.context?.status;
      if (status === 429) throw new Error('Too many sign-in attempts. Please wait a few minutes and try again.');
      throw new Error('Invalid username or password, or username sign-in is unavailable.');
    }
    const { error: sessionError } = await supabase.auth.setSession({
      access_token: data.access_token, refresh_token: data.refresh_token,
    });
    if (sessionError) throw new Error(sessionError.message);
  }
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('Authenticated session could not be verified.');
  const profile = await linkedProfile(data.user.id);
  if (!profile) {
    await supabase.auth.signOut();
    throw new Error('Your account exists but its profile is not linked or recognized. Contact the administrator.');
  }
  return profile;
}

/**
 * Keep the UI synchronized with real Supabase login/logout and token sessions.
 * The callback receives null for signed-out users, never a manufactured guest.
 */
export function subscribeAuthProfile(onChange: (profile: UserProfile | null) => void): () => void {
  let active = true;
  let generation = 0;
  let actor: string | null | undefined;
  async function refresh(expected: string | null | undefined) {
    const currentGeneration = ++generation;
    try {
      const profile = await getCurrentUserProfile();
      const { data } = await supabase.auth.getSession();
      if (active && currentGeneration === generation && (expected === undefined || (data.session?.user.id ?? null) === expected)) onChange(profile);
    } catch (error) {
      console.warn('Authenticated profile refresh failed:', error);
      if (active && currentGeneration === generation) onChange(null);
    }
  }
  const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
    const next = session?.user.id ?? null;
    // Invalidate synchronously on the auth event, before any queued old profile read can publish.
    const changed = actor !== undefined && actor !== next;
    actor = next; generation++;
    if (!active) return;
    if (changed || !next) onChange(null);
    if (next) Promise.resolve().then(() => { if (active && actor === next) void refresh(next); });
  });
  // Supabase supplies INITIAL_SESSION to the subscription. It is the one initial read.
  return () => { active = false; generation++; subscription.unsubscribe(); };
}

/** Tables keyed by auth id are shown with the profile id the app uses (linked accounts keep theirs). */
export async function getAppIdMapper(): Promise<(authId: string) => string> {
  const { data } = await supabase.auth.getSession();
  const myAuthId = data.session?.user.id;
  // Every live meetup and flash refresh needs this, so the profile is read at most once a minute.
  const me = myAuthId ? await shareRequest(`me:${myAuthId}`, 60_000, () => linkedProfile(myAuthId)).catch(() => null) : null;
  return (authId) => (me && authId === myAuthId ? me.id : `usr_${authId}`);
}

/** Same profile-provisioning contract and verification handoff as VQgemini. */
export async function registerProfile(data: ProfileRegistration): Promise<RegistrationResult> {
  const handle = data.handle.trim().toLowerCase().replace(/^@/, '');
  const displayName = data.displayName.trim();
  const email = data.email.trim();
  if (!/^[a-z0-9_]{3,32}$/.test(handle)) throw new Error('Choose a username of 3–32 letters, numbers or underscores.');
  if (!displayName || displayName.length > 80) throw new Error('Display name must be 1–80 characters.');
  if (!email || !data.password || data.password.length < 8) throw new Error('Email and password of at least 8 characters are required.');
  if (data.cozyDiaryMode && (!data.bio?.trim() || !data.city?.trim() ||
    !(data.telegramHandle?.trim() || data.xHandle?.trim()))) {
    throw new Error('Cozy Diary Mode requires a bio, broad city and at least one contact handle.');
  }
  const { data: existing, error: lookupError } = await supabase.from('profiles')
    .select('id').ilike('handle', handle.replace(/_/g, '\\_')).maybeSingle();
  if (lookupError) throw new Error('Could not verify username availability.');
  if (existing) throw new Error('Username is already taken.');
  const { data: signup, error: signupError } = await supabase.auth.signUp({
    email, password: data.password,
    options: {
      emailRedirectTo: window.location.origin + '/',
      data: {
        handle, display_name: displayName, photo_url: data.photoUrl || '',
        bio: data.bio || '', city: data.city || '', interests: data.interests || [],
        languages: data.languages || [],
        telegram_handle: data.telegramHandle || '', x_handle: data.xHandle || '',
        preferred_contact_method: data.contactMethod || 'none',
        cozy_diary_mode: Boolean(data.cozyDiaryMode),
      },
    },
  });
  if (signupError) {
    // Someone may have taken the name between the check and the sign-up.
    const { data: taken } = await supabase.from('profiles')
      .select('id').ilike('handle', handle.replace(/_/g, '\\_')).maybeSingle();
    throw new Error(taken ? 'Username is already taken.' : signupError.message);
  }
  if (!signup.user) throw new Error('Account creation failed.');
  if (!signup.session) {
    let avatarUploadNote: string | undefined;
    if (data.avatarFile) {
      try { await queuePendingProfileAvatar(signup.user.id, data.avatarFile); }
      catch {
        avatarUploadNote = 'Account created, but the selected photo could not be retained. Upload after verifying your email.';
      }
    }
    return { pendingVerification: true, email, avatarUploadNote };
  }
  const profile = await linkedProfile(signup.user.id);
  if (!profile) throw new Error('Account created, but profile provisioning is pending.');
  let avatarUploadNote: string | undefined;
  if (data.avatarFile) {
    try {
      profile.avatar_url = await uploadProfileAvatar(data.avatarFile, profile.id, signup.user.id);
    } catch (error) {
      avatarUploadNote = 'Your account is ready, but photo upload failed. Try Edit Profile.';
      console.warn('Avatar upload failed:', error);
    }
  }
  return { pendingVerification: false, profile, avatarUploadNote };
}

/** D01 validates the initiating identity; D02 owns the atomic persistence command. */
export async function updateExistingProfile(profile: UserProfile, edits: ProfileEdits): Promise<UserProfile> {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error('Sign in to edit your profile.');
  const guard = await beginProfileSession(auth.user.id);
  let staged: StagedAvatar | undefined;
  let submitted = false;
  const fields: Record<string, unknown> = {};
  try {
    const current = await linkedProfile(guard.actor, false);
    if (!current || current.id !== profile.id) throw new Error('This profile is not linked to your account.');
    if (edits.displayName !== undefined) fields.display_name = edits.displayName.trim();
    if (edits.bio !== undefined) fields.bio = edits.bio.trim();
    if (edits.city !== undefined) fields.city = edits.city.trim();
    if (edits.interests !== undefined) fields.interests = [...new Set(edits.interests.map(t => t.toLowerCase().trim()))];
    if (edits.languages !== undefined) fields.languages = edits.languages;
    if (edits.telegramHandle !== undefined) fields.telegram_handle = edits.telegramHandle.trim();
    if (edits.xHandle !== undefined) fields.x_handle = edits.xHandle.trim();
    if (edits.contactMethod !== undefined) fields.preferred_contact_method = edits.contactMethod;
    if (edits.cozyDiaryMode !== undefined) fields.cozy_diary_mode = edits.cozyDiaryMode;
    if (typeof edits.photoUrl === 'string') fields.photo_url = edits.photoUrl.trim();
    await guard.assertCurrent();
    if (edits.avatarFile) {
      staged = await stageProfileAvatar(edits.avatarFile, guard.actor);
      fields.photo_url = staged.url; fields.avatar_path = staged.path;
    }
    await guard.assertCurrent();
    submitted = true;
    const saved = await saveProfileFields(guard.actor, profile.id, fields);
    await guard.assertCurrent();
    return hydrateProfile(saved.profile, saved.preferences, saved.admin);
  } catch (error) {
    const definitive = !submitted || error instanceof ProfileSaveError && error.definitive;
    if (staged && definitive) await compensateStagedAvatar(staged);
    if (submitted && !definitive && await guard.current()) {
      // A lost acknowledgement is not a rollback. Only accept real readback matching the requested fields.
      const actual = await linkedProfile(guard.actor, false).catch(() => null);
      await guard.assertCurrent();
      if (actual?.id === profile.id) {
        const values: Record<string, unknown> = { display_name: actual.full_name, bio: actual.bio, city: actual.city,
          interests: actual.interests, languages: actual.languages, photo_url: actual.avatar_url,
          telegram_handle: actual.telegramHandle, x_handle: actual.xHandle,
          preferred_contact_method: actual.contactMethod, cozy_diary_mode: actual.cozyDiaryMode };
        if (Object.entries(fields).every(([key, value]) => key === 'avatar_path' || JSON.stringify(values[key]) === JSON.stringify(value))) return actual;
      }
      throw new Error('Save acknowledgement unavailable. Reload your profile before retrying.');
    }
    throw error;
  } finally { guard.dispose(); }
}

export async function signInWithGoogle(): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google', options: { redirectTo: window.location.origin },
  });
  if (error) throw new Error(error.message);
}

export async function signOutUser(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(error.message);
}

/** The server decides who is an administrator. Signed out, or on any error: no. */
export async function checkPlatformAdmin(): Promise<boolean> {
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return false;
  const { data, error } = await supabase.rpc('vq_is_platform_admin');
  return !error && data === true;
}

/** Exact match whatever the capitals. Throws when it cannot be checked, so a name is never wrongly called free. */
export async function isHandleAvailable(handle: string): Promise<boolean> {
  const { data, error } = await supabase.from('profiles')
    .select('id').ilike('handle', handle.trim().replace(/[\\%_]/g, '\\$&')).limit(1);
  if (error) throw new Error('Could not verify username availability.');
  return data.length === 0;
}

/** The auth id behind a profile id, or null when only the server can know it (someone else's linked account). */
export async function toAuthId(profileId: string): Promise<string | null> {
  const id = profileId.replace(/^usr_/, '');
  if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return id;
  const { data } = await supabase.auth.getSession();
  const mine = data.session?.user.id;
  return mine && (await getAppIdMapper())(mine) === profileId ? mine : null;
}

/** Everything for a signed-in person, only the listed columns for a visitor. The database enforces the same. */
export async function columnsFor(visitorColumns: string): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return data.session ? '*' : visitorColumns;
}
