import { supabase } from '../../lib/supabase';
import { saveProfileFields, ProfileSaveError } from '../d02_profiles';
import { beginProfileSession } from './profileSession';

const DB_NAME = 'vq-profile-pending-media';
const STORE_NAME = 'avatars';
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function validateAvatar(file: File): void {
  if (!Object.hasOwn(MIME_EXTENSIONS, file.type)) {
    throw new Error('Select a JPG, PNG, or WebP image.');
  }
  if (file.size === 0 || file.size > MAX_FILE_BYTES) {
    throw new Error('Avatar must be between 1 byte and 5 MB.');
  }
}

function openAvatarDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('Your browser cannot retain an avatar until email verification.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
}

async function avatarRecord<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openAvatarDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const req = action(tx.objectStore(STORE_NAME));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Keep a selected signup avatar in this browser until the email is verified. */
export async function queuePendingProfileAvatar(authUserId: string, file: File): Promise<void> {
  validateAvatar(file);
  await avatarRecord('readwrite', store => store.put(file, authUserId));
}

export type StagedAvatar = { actor: string; path: string; url: string };
/** Stage a unique object; never publish a profile field from this upload. */
export async function stageProfileAvatar(file: File, actor: string): Promise<StagedAvatar> {
  validateAvatar(file);
  const guard = await beginProfileSession(actor);
  try {
    await guard.assertCurrent();
    const path = `${actor}/${crypto.randomUUID()}.${MIME_EXTENSIONS[file.type]}`;
    const staged = { actor, path, url: supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl };
    try {
      const { error } = await supabase.storage.from('avatars').upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw new Error(`Avatar upload failed: ${error.message}`);
      return staged;
    } catch (error) {
      // No attachment was attempted, so even an uncertain Storage upload is safe to compensate.
      await compensateStagedAvatar(staged);
      throw error;
    }
  } finally { guard.dispose(); }
}

/** Only a definitive refusal can compensate; Storage RLS additionally protects attached objects. */
export async function discardStagedAvatar(staged: StagedAvatar): Promise<void> {
  const guard = await beginProfileSession(staged.actor);
  try {
    await guard.assertCurrent();
    const { data, error } = await supabase.from('profiles').select('id').eq('photo_url', staged.url).limit(1);
    if (error || !data) throw new Error('Cannot confirm unreferenced avatar.');
    if (data.length) return;
    await guard.assertCurrent();
    const removed = await supabase.storage.from('avatars').remove([staged.path]);
    if (removed.error) throw removed.error;
  } finally { guard.dispose(); }
}

/** Keep only exact failed-attempt paths in the existing owner-scoped browser store.
 * An account switch prevents cleanup under the new account; retry only as the original actor.
 */
const cleanupKey = (staged: StagedAvatar) => `cleanup:${staged.actor}:${staged.path}`;
export async function compensateStagedAvatar(staged: StagedAvatar): Promise<void> {
  try { await avatarRecord('readwrite', store => store.put(staged, cleanupKey(staged))); }
  catch (error) { console.warn('Could not retain failed avatar cleanup:', error); }
  try {
    await discardStagedAvatar(staged);
    await avatarRecord('readwrite', store => store.delete(cleanupKey(staged))).catch(console.warn);
  } catch { /* Retain exact cleanup for the same actor, never delete as another account. */ }
}
export async function retryOwnAvatarCleanup(actor: string): Promise<void> {
  const prefix = `cleanup:${actor}:`;
  const records = await avatarRecord<StagedAvatar[]>('readonly', store => store.getAll(IDBKeyRange.bound(prefix,prefix+'\uffff'))).catch(() => []);
  for (const staged of records) if (staged.actor === actor && staged.path.startsWith(actor+'/')) await compensateStagedAvatar(staged);
}

/** Signup/verified pending avatars attach through the same D02 writer. */
export async function uploadProfileAvatar(file: File, profileId: string, actor: string): Promise<string> {
  const guard = await beginProfileSession(actor);
  let staged: StagedAvatar | undefined;
  let submitted = false;
  try {
    staged = await stageProfileAvatar(file, actor);
    await guard.assertCurrent();
    submitted = true;
    const snapshot = await saveProfileFields(actor, profileId, { photo_url: staged.url, avatar_path: staged.path });
    if (snapshot.profile.photo_url !== staged.url) throw new Error('Avatar attachment could not be confirmed.');
    await guard.assertCurrent();
    return staged.url;
  } catch (error) {
    if (staged && (!submitted || error instanceof ProfileSaveError && error.definitive)) {
      await compensateStagedAvatar(staged);
    } else if (staged && await guard.current()) {
      const { data, error: readError } = await supabase.from('profiles').select('photo_url').eq('id', profileId).maybeSingle();
      if (!readError && data?.photo_url === staged.url) return staged.url;
    }
    throw error;
  } finally { guard.dispose(); }
}

/** Called only after a verified authenticated session has loaded the user profile. */
const pendingUploads = new Map<string, Promise<string | null>>();
export function uploadPendingProfileAvatar(authUserId: string, profileId: string): Promise<string | null> {
  const existing = pendingUploads.get(authUserId);
  if (existing) return existing;
  const job = attachPending(authUserId, profileId).finally(() => pendingUploads.delete(authUserId));
  pendingUploads.set(authUserId, job);
  return job;
}
async function attachPending(authUserId: string, profileId: string): Promise<string | null> {
  let queued: File | undefined;
  try {
    queued = await avatarRecord<File | undefined>('readonly', store => store.get(authUserId));
  } catch (error) {
    console.warn('Pending avatar unavailable in this browser:', error);
    return null;
  }
  if (!queued) return null;
  const url = await uploadProfileAvatar(queued, profileId, authUserId);
  await avatarRecord('readwrite', store => store.delete(authUserId));
  return url;
}
