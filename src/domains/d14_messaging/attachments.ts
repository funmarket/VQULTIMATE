import { supabase } from '@/lib/supabase';
import type { DirectMessage, DmAttachment } from './types';

const BUCKET = 'pulse-dm-media';
export const DM_ATTACHMENT_LIMIT = 5 * 1024 * 1024;
export const DM_ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'audio/webm', 'audio/ogg', 'audio/mp4'] as const;
export const DM_FILE_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,audio/webm,audio/ogg,audio/mp4';

export function validateDmAttachment(file: File): string {
  const mime = file.type.split(';')[0];
  if (!(DM_ATTACHMENT_TYPES as readonly string[]).includes(mime))
    throw new Error('Choose a JPG, PNG, WebP, PDF or supported audio file.');
  if (!file.size || file.size > DM_ATTACHMENT_LIMIT) throw new Error('Attachments must be no larger than 5 MB.');
  return mime;
}

export function dmAttachmentLabel(mime: string): string {
  return mime.startsWith('image/') ? 'Photo' : mime.startsWith('audio/') ? 'Voice message' : 'Attachment';
}

export function directMessagePreview(message: DirectMessage): string {
  return message.attachment
    ? (message.content.trim() || dmAttachmentLabel(message.attachment.mime))
    : message.content;
}

export async function prepareDmAttachment(recipientId: string, messageId: string, file: File): Promise<DmAttachment> {
  const mime = validateDmAttachment(file);
  const { data: path, error: pathError } = await supabase.rpc('rpc_dm_attachment_path', {
    p_other: recipientId, p_message_id: messageId, p_mime: mime,
  });
  if (pathError && ['PGRST202','42883'].includes(pathError.code)) throw new Error('Private attachments are not enabled in this environment yet.');
  if (pathError || typeof path !== 'string') throw new Error(pathError?.message || 'Attachment permissions could not be verified.');
  const name = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, '_').trim().slice(0, 120) || 'attachment';
  const bucket = supabase.storage.from(BUCKET);
  const { error } = await bucket.upload(path, file, { contentType: mime, upsert: false });
  if (error) {
    // A retry of the same draft may find the object already uploaded. Compare
    // actual bytes before reusing it; never overwrite another attachment.
    const existing = await bucket.download(path);
    if (existing.error || !existing.data || existing.data.size !== file.size) throw new Error(error.message);
    const [oldHash, newHash] = await Promise.all([
      existing.data.arrayBuffer().then(bytes => crypto.subtle.digest('SHA-256', bytes)),
      file.arrayBuffer().then(bytes => crypto.subtle.digest('SHA-256', bytes)),
    ]);
    if (new Uint8Array(oldHash).some((value, i) => value !== new Uint8Array(newHash)[i])) throw new Error(error.message);
  }
  return { path, mime, name, size: file.size };
}

export async function readDmAttachment(attachment: DmAttachment): Promise<Blob> {
  if (!(DM_ATTACHMENT_TYPES as readonly string[]).includes(attachment.mime) || !attachment.size || attachment.size > DM_ATTACHMENT_LIMIT) throw new Error("Attachment is unavailable.");
  const { data, error } = await supabase.storage.from(BUCKET).download(attachment.path);
  if (error || !data) throw new Error('Attachment is unavailable.');
  if (data.size !== attachment.size || data.size > DM_ATTACHMENT_LIMIT) throw new Error('Attachment could not be verified.');
  // Force the server-validated safe media MIME, not a supplied HTML payload.
  return new Blob([data], { type: attachment.mime });
}

export async function discardUnattachedDmMedia(attachment: DmAttachment): Promise<void> {
  await supabase.storage.from(BUCKET).remove([attachment.path]);
}
