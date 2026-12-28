/** Who checked in where lately, and the switch that hides your own. Signed-in people only. */
import { supabase } from '@/lib/supabase';

export interface RecentCheckin {
  id: string;
  place_id: string;
  place_name: string;
  user_name: string | null;
  user_avatar: string | null;
  mine: boolean;
  created_at: string;
}

export async function fetchRecentCheckins(): Promise<RecentCheckin[]> {
  const { data, error } = await supabase.rpc('vq_recent_checkins');
  if (error) throw error;
  return (data ?? []) as RecentCheckin[];
}

/** The place of your own latest check-in, however old. Null when you have none. */
export async function fetchMyLastCheckin(): Promise<string | null> {
  const { data, error } = await supabase.from('place_checkins').select('place_title')
    .order('created_at', { ascending: false }).limit(1);
  if (error) throw error;
  return data?.[0]?.place_title ?? null;
}

export async function fetchCheckinsHidden(): Promise<boolean> {
  const { data, error } = await supabase.rpc('rpc_my_checkins_hidden');
  if (error) throw error;
  return Boolean(data);
}

export async function setCheckinsHidden(hidden: boolean): Promise<boolean> {
  const { error } = await supabase.rpc('rpc_set_checkins_hidden', { p_hidden: hidden });
  if (error) console.warn('Check-in privacy not saved:', error.message);
  return !error;
}
