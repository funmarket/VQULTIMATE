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


// Share's existing public post upload stays unchanged. Anonymous Drift uses a
// different, private bucket and an opaque object path with no account ids.
const PRIVATE_BUCKET = 'drift-private-media';
const PRIVATE_PREFIX = 'drift-private:';
export async function uploadPrivateDriftMedia(file: Blob | File, type: 'photo' | 'voice'): Promise<{ success: boolean; url?: string; error?: string }> {
  const mime = file.type.split(';')[0];
  const extensions: Record<string,string> = { 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','audio/webm':'webm','audio/ogg':'ogg','audio/mp4':'m4a' };
  const ext = extensions[mime];
  if (!ext || file.size === 0 || file.size > 5 * 1024 * 1024 || (type === 'photo' ? !mime.startsWith('image/') : !mime.startsWith('audio/'))) {
    return { success: false, error: 'Choose a supported image or audio file up to 5 MB.' };
  }
  const path = crypto.randomUUID() + '.' + ext;
  const { error } = await supabase.storage.from(PRIVATE_BUCKET).upload(path,file,{ contentType:mime,upsert:false });
  return error ? { success:false,error:error.message } : { success:true,url:PRIVATE_PREFIX+path };
}
export async function resolveDriftMedia<T extends {media_url?: string | null}>(rows: T[]): Promise<T[]> {
  const paths = [...new Set(rows.flatMap(row => row.media_url?.startsWith(PRIVATE_PREFIX) ? [row.media_url.slice(PRIVATE_PREFIX.length)] : []))];
  if (!paths.length) return rows;
  const { data } = await supabase.functions.invoke('drift-media', { body: { paths } });
  const urls = new Map<string,string>((data?.urls ?? []).map((row: {path: string; signedUrl: string}) => [row.path,row.signedUrl]));
  return rows.map(row => row.media_url?.startsWith(PRIVATE_PREFIX) ? { ...row, media_url: urls.get(row.media_url.slice(PRIVATE_PREFIX.length)) || null } : row);
}
