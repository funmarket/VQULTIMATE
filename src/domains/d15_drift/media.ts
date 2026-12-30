import { createClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

const PRIVATE_BUCKET = 'drift-private-media';
const PRIVATE_PREFIX = 'drift-private:';
export async function uploadPrivateDriftMedia(file: Blob | File, type: 'photo' | 'voice', expectedActor: string): Promise<{ success: boolean; url?: string; error?: string }> {
  const mime = file.type.split(';')[0];
  const extensions: Record<string,string> = { 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','audio/webm':'webm','audio/ogg':'ogg','audio/mp4':'m4a' };
  const ext = extensions[mime];
  if (!ext || file.size === 0 || file.size > 5 * 1024 * 1024 || (type === 'photo' ? !mime.startsWith('image/') : !mime.startsWith('audio/'))) {
    return { success: false, error: 'Choose a supported image or audio file up to 5 MB.' };
  }
  // Bind upload to the captured session, even if a different account signs in mid-upload.
  const {data:{session}}=await supabase.auth.getSession();
  if (!session) return {success:false,error:'Sign in first.'};
  const scoped=createClient(import.meta.env.VITE_SUPABASE_URL,import.meta.env.VITE_SUPABASE_ANON_KEY,{accessToken:async()=>session.access_token});
  const {data:ids,error:identityError}=await scoped.rpc('vq_my_ids');
  if (identityError || !Array.isArray(ids) || !ids.includes(expectedActor)) return {success:false,error:'Account changed.'};
  const path = crypto.randomUUID() + '.' + ext;
  const { error } = await scoped.storage.from(PRIVATE_BUCKET).upload(path,file,{ contentType:mime,upsert:false });
  return error ? { success:false,error:error.message } : { success:true,url:PRIVATE_PREFIX+path };
}
export async function resolveDriftMedia<T extends {media_url?: string | null}>(rows: T[]): Promise<T[]> {
  const legacyPrefix = 'drift-legacy:';
  const requests = [
    {prefix: PRIVATE_PREFIX, field: 'paths'},
    {prefix: legacyPrefix, field: 'legacyPaths'}
  ];
  let result = rows;
  for (const {prefix, field} of requests) {
    const paths = [...new Set(rows.flatMap(row => row.media_url?.startsWith(prefix) ? [row.media_url.slice(prefix.length)] : []))];
    if (!paths.length) continue;
    const { data } = await supabase.functions.invoke('drift-media', { body: { [field]: paths } });
    const urls = new Map<string,string>((data?.urls ?? []).map((row: {path: string; signedUrl: string}) => [row.path,row.signedUrl]));
    result = result.map(row => row.media_url?.startsWith(prefix) ? { ...row, media_url: urls.get(row.media_url.slice(prefix.length)) || null } : row);
  }
  return result;
}
