import { supabase } from '@/lib/supabase';
import { SharePostPayload } from './types';

export async function publishVibePost(payload: SharePostPayload): Promise<boolean> {
  try {
    const { error } = await supabase.from('vibe_posts').insert([
      {
        ...payload,
        created_at: new Date().toISOString()
      }
    ]);
    if (error) {
      console.warn('Supabase insert post error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Publish post exception:', err);
    return false;
  }
}
