import { supabase } from '@/lib/supabase';
import { VibePostItem, VibeComment } from './types';
import { storedUrl } from '../../lib/mediaUrl';

export const VIBE_POSTS_PAGE = 50;

// New Share uploads use the existing public Share bucket, never anonymous Drift storage.
export async function uploadVibeMedia(file: Blob | File): Promise<{success: boolean; url?: string; error?: string}> {
  const ext = file.type.includes('mp4') ? 'mp4' : file.type.includes('webm') ? 'webm' : 'jpg';
  const path = 'share/' + crypto.randomUUID() + '.' + ext;
  const {error} = await supabase.storage.from('vibe-media').upload(path,file,{upsert:false,contentType:file.type});
  if (error) return {success:false,error:error.message};
  return {success:true,url:supabase.storage.from('vibe-media').getPublicUrl(path).data.publicUrl};
}
const legacyPath = (url?: string) => url?.match(/^https:\/\/[^/]+\/storage\/v1\/object\/public\/drift_media\/(drift_uploads\/(?:photo|voice)_[0-9]+_[a-z0-9]*\.(?:jpg|webm))$/)?.[1];
async function resolveLegacyShareMedia(rows: VibePostItem[]): Promise<VibePostItem[]> {
  const paths = [...new Set(rows.flatMap(row => [row.image_url,row.selfie_url,row.avatar_url].map(legacyPath).filter((path): path is string => !!path)))];
  if (!paths.length) return rows;
  const {data} = await supabase.functions.invoke('drift-media',{body:{sharePaths:paths}});
  const urls = new Map<string,string>((data?.urls ?? []).map((row: {path:string;signedUrl:string}) => [row.path,row.signedUrl]));
  const resolve = (url?: string) => { const path=legacyPath(url); return path ? urls.get(path) ?? '' : url; };
  return rows.map(row => ({...row,image_url:resolve(row.image_url) ?? '',selfie_url:resolve(row.selfie_url),avatar_url:resolve(row.avatar_url) ?? ''}));
}


/** Newest first. Pass the oldest loaded post's date to read the page before it. */
export async function fetchVibePosts(before?: string): Promise<VibePostItem[]> {
  let remotePosts: VibePostItem[] = [];
  try {
    let query = supabase
      .from('vibe_posts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(VIBE_POSTS_PAGE);
    if (before) query = query.lt('created_at', before);
    const { data, error } = await query;

    if (!error && data) {
      remotePosts = (data as any[]).map((row) => ({
        id: String(row.id),
        user_id: row.user_id || row.author_id || '',
        username: row.username || row.handle || row.author_name || 'explorer',
        avatar_url: storedUrl(row.avatar_url || row.avatar),
        caption: row.caption || row.content || '',
        image_url: storedUrl(row.image_url || row.image),
        selfie_url: storedUrl(row.selfie_url) || storedUrl(row.avatar_url),
        composite_url: storedUrl(row.composite_url) || undefined,
        lat: row.lat !== undefined && row.lat !== null ? Number(row.lat) : undefined,
        lng: row.lng !== undefined && row.lng !== null ? Number(row.lng) : undefined,
        created_at: row.created_at || new Date().toISOString(),
        reactions_count: row.reactions_count || row.likes_count || 0,
        comments_count: row.comments_count || 0
      }));
    }
  } catch (err) {
    console.warn('Error fetching vibe posts from Supabase:', err);
  }

  return resolveLegacyShareMedia(remotePosts);
}

export async function createVibePost(post: VibePostItem): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('vibe_posts')
      .insert([{
        id: post.id,
        user_id: post.user_id,
        username: post.username,
        avatar_url: post.avatar_url,
        caption: post.caption,
        image_url: post.image_url,
        selfie_url: post.selfie_url,
        created_at: post.created_at,
        reactions_count: post.reactions_count,
        comments_count: post.comments_count
      }]);
    if (error) {
      console.warn('Supabase vibe_posts insert warning:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Supabase vibe_posts insert exception:', err);
    return false;
  }
}

export async function addReactionToPost(postId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('vibe_reactions')
      .insert([{ post_id: postId, created_at: new Date().toISOString() }]);
    // 23505: already liked, so the like is in place.
    return !error || error.code === '23505';
  } catch {
    return false;
  }
}

export async function removeReactionFromPost(postId: string): Promise<boolean> {
  // The database only lets you delete your own reaction.
  const { error } = await supabase.from('vibe_reactions').delete().eq('post_id', postId);
  return !error;
}

export async function fetchCommentsForPost(postId: string): Promise<VibeComment[]> {
  try {
    const { data, error } = await supabase
      .from('vibe_comments')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data) {
      console.warn('fetchCommentsForPost error:', error);
      return [];
    }

    // The newest 200, shown oldest first.
    return (data as any[]).reverse().map((row) => ({
      id: String(row.id),
      post_id: row.post_id,
      user_id: row.user_id ?? undefined,
      username: row.username || row.handle || 'explorer',
      avatar_url: row.avatar_url || row.avatar || '',
      content: row.content || row.comment || '',
      created_at: row.created_at || new Date().toISOString()
    }));
  } catch (err) {
    console.warn('fetchCommentsForPost exception:', err);
    return [];
  }
}

export async function addCommentToPost(
  postId: string,
  content: string,
  user: { username: string; avatar_url: string }
): Promise<VibeComment | null> {
  if (!content.trim()) return null;

  try {
    const commentId = 'comm_' + crypto.randomUUID();
    const payload = {
      id: commentId,
      post_id: postId,
      username: user.username,
      avatar_url: user.avatar_url,
      content: content.trim(),
      created_at: new Date().toISOString()
    };

    const { data, error } = await supabase
      .from('vibe_comments')
      .insert([payload])
      .select()
      .single();

    if (error || !data) {
      console.warn('Supabase addCommentToPost error:', error);
      return null;
    }

    return data as VibeComment;
  } catch (err) {
    console.warn('Supabase addCommentToPost exception:', err);
    return null;
  }
}
