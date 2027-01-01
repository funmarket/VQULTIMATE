import { supabase } from '@/lib/supabase';
import type { AppNotification, NotificationSnapshot, NotificationDestination } from './types';

/** Parse the owned inbox's action contract. Only DM notices may use a legacy
 * bare recipient; all other actions must match a known destination exactly. */
export function notificationDestination(type: unknown, action: unknown): NotificationDestination | undefined {
  if (typeof action !== 'string') return undefined;
  if (action === 'requests') return { kind: 'requests' };
  const gathering = /^(activity|event):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(action);
  if (gathering && (type === 'system' || type === 'alert')) {
    return { kind: gathering[1].toLowerCase() as 'activity' | 'event', id: gathering[2].toLowerCase() };
  }
  if (type === 'dm') {
    const id = action.startsWith('dm:') ? action.slice(3) : action;
    if (/^[A-Za-z0-9_-]{1,160}$/.test(id)) return { kind: 'dm', id };
  }
  return undefined;
}

function toNotification(row: Record<string, unknown>): AppNotification {
  return {
    id: String(row.id), title: String(row.title || 'Notification'),
    message: String(row.message || ''), type: (row.type || 'system') as AppNotification['type'],
    created_at: String(row.created_at), read: row.read === true,
    action_label: typeof row.action_label === 'string' ? row.action_label : undefined,
    action_url: typeof row.action_url === 'string' ? row.action_url : undefined,
    destination: notificationDestination(row.type, row.action_url)
  };
}

/** A single owner-scoped read provides an exact count independently of the page. */
export async function fetchNotificationSnapshot(actor: string): Promise<NotificationSnapshot> {
  const { data, error } = await supabase.rpc('rpc_notification_inbox', { p_actor: actor });
  if (error || !data || !Array.isArray(data.items) || !Array.isArray(data.owner_ids) ||
      !Number.isSafeInteger(data.unread_count) || data.unread_count < 0) {
    throw new Error('Notifications unavailable');
  }
  return { items: data.items.map(toNotification), ownerIds: data.owner_ids, unreadCount: data.unread_count };
}

export async function fetchNotifications(actor: string): Promise<AppNotification[]> {
  return (await fetchNotificationSnapshot(actor)).items;
}

/** Null is a refused or unknown row; a transport failure is not success. */
export async function saveNotificationRead(actor: string, id: string): Promise<AppNotification | null> {
  const { data, error } = await supabase.rpc('rpc_notification_mark_read', { p_actor: actor, p_id: id });
  if (error) throw new Error('Could not mark notification read');
  return data && data.id === id && data.read === true ? toNotification(data) : null;
}

export async function markNotificationRead(id: string, actor: string): Promise<boolean> {
  return (await saveNotificationRead(actor,id)) !== null;
}
