import { supabase } from '@/lib/supabase';
import type { DriftAlias } from './types';

// Random handle prefixes & suffixes
const ALIAS_PREFIXES = [
  'velvet', 'desert', 'midnight', 'zen', 'neon', 'sunset',
  'carthage', 'solitary', 'mellow', 'pixel', 'oasis', 'twilight',
  'astral', 'medina', 'golden', 'shadow', 'cyber', 'aurora', 'mystic'
];

const ALIAS_SUFFIXES = [
  'nomad', 'echo', 'owl', 'wanderer', 'flaneur', 'drifter',
  'shadow', 'voyager', 'breeze', 'scout', 'djinn', 'rover',
  'ghost', 'seeker', 'sage', 'rider', 'poet', 'dreamer', 'pilot'
];

const AVATAR_COLORS = [
  '#06b6d4', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6',
  '#10b981', '#f97316', '#3b82f6', '#eab308', '#a855f7'
];

export function generateRandomHandle(): { handle: string; color: string } {
  const p = ALIAS_PREFIXES[Math.floor(Math.random() * ALIAS_PREFIXES.length)];
  const s = ALIAS_SUFFIXES[Math.floor(Math.random() * ALIAS_SUFFIXES.length)];
  const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
  return { handle: `@${p}_${s}`, color };
}

// Preserve the existing no-@ normalization and allow the optional @ prefix.
export function normalizeDriftHandle(input: string): string | null {
  const raw = input.trim();
  const handle = raw.startsWith('@') ? raw : '@' + raw.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  return /^@[A-Za-z0-9_]{1,24}$/.test(handle) ? handle : null;
}

// Aliases (Temporary 3-hour Identity with Gender selection)
export async function getOrCreateDriftAlias(
  roomId: string,
  userId: string,
  customHandle?: string,
  avatarColor?: string,
  gender?: 'M' | 'F' | null
): Promise<DriftAlias | null> {
  const now = new Date().toISOString();
  try {
    // Check if active alias already exists for this room & user
    const { data: existing, error } = await supabase
      .from('drift_aliases')
      .select('*')
      .eq('room_id', roomId)
      .eq('user_id', userId)
      .gt('expires_at', now)
      .maybeSingle();

    if (!error && existing) {
      return existing as DriftAlias;
    }

    // Otherwise create a new alias
    const chosenHandle = customHandle ? normalizeDriftHandle(customHandle) : generateRandomHandle().handle;
    if (!chosenHandle) return null;
    const chosenColor = avatarColor || generateRandomHandle().color;
    const expiresAt = new Date(Date.now() + 3 * 3600 * 1000).toISOString();

    const upsertData: any = {
      room_id: roomId,
      user_id: userId,
      handle: chosenHandle,
      avatar_color: chosenColor,
      avatar_mask: 'neon_mask',
      created_at: now,
      expires_at: expiresAt
    };

    const { data: created, error: insertErr } = await supabase
      .from('drift_aliases')
      .upsert(upsertData, { onConflict: 'room_id,user_id' })
      .select()
      .single();

    if (!insertErr && created) {
      return { ...created, gender } as DriftAlias;
    }
  } catch (err) {
    console.warn('getOrCreateDriftAlias exception:', err);
  }

  return null;
}

export async function updateDriftAlias(payload: {
  roomId: string;
  userId: string;
  handle: string;
  avatarColor?: string;
  gender?: 'M' | 'F' | null;
}): Promise<{ success: boolean; alias?: DriftAlias; error?: string }> {
  try {
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 3 * 3600 * 1000).toISOString();
    const cleanHandle = normalizeDriftHandle(payload.handle);
    if (!cleanHandle) return { success: false, error: 'Use 1–24 letters, numbers or underscores.' };

    const upsertData: any = {
      room_id: payload.roomId,
      user_id: payload.userId,
      handle: cleanHandle,
      avatar_color: payload.avatarColor || '#14b8a6',
      avatar_mask: 'neon_mask',
      created_at: now,
      expires_at: expiresAt
    };

    const { data, error } = await supabase
      .from('drift_aliases')
      .upsert(upsertData, { onConflict: 'room_id,user_id' })
      .select()
      .maybeSingle();

    if (error || !data) {
      console.warn('updateDriftAlias warning:', error);
      return { success: false, error: 'Your Drift identity was not saved.' };
    }
    return { success: true, alias: { ...data, gender: payload.gender } as DriftAlias };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to update alias' };
  }
}
