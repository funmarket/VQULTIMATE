import { supabase } from '@/lib/supabase';

// Media & Voice Upload to dedicated `drift_media` bucket
export async function uploadDriftMedia(
  file: Blob | File,
  type: 'photo' | 'voice'
): Promise<{ success: boolean; url?: string; error?: string }> {
  try {
    const ext = type === 'voice' ? 'webm' : 'jpg';
    const fileName = `${type}_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
    const filePath = `drift_uploads/${fileName}`;

    const { error } = await supabase.storage
      .from('drift_media')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false
      });

    if (error) {
      return { success: false, error: 'Media upload failed: ' + error.message };
    }

    const { data: publicUrlData } = supabase.storage
      .from('drift_media')
      .getPublicUrl(filePath);

    return { success: true, url: publicUrlData.publicUrl };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Media upload encountered an unexpected error.' };
  }
}
