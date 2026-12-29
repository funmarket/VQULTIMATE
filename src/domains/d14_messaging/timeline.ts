import type { DirectMessage } from './types';

/** Dates are server timestamps. The id gives equal-time rows a consistent order. */
export function orderDirectMessages(messages: readonly DirectMessage[]): DirectMessage[] {
  return [...messages].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function directMessagePartner(message: DirectMessage, userId: string): string | null {
  if (message.partner_id) return message.partner_id;
  if (message.sender_id === userId) return message.recipient_id;
  if (message.recipient_id === userId) return message.sender_id;
  return null;
}

export function latestDirectConversations(messages: readonly DirectMessage[], userId: string): DirectMessage[] {
  const seen = new Set<string>();
  return orderDirectMessages(messages).reverse().filter(message => {
    const partner = directMessagePartner(message, userId);
    if (!partner || seen.has(partner)) return false;
    seen.add(partner);
    return true;
  });
}

export function mergeDirectMessages(current: readonly DirectMessage[], incoming: readonly DirectMessage[]): DirectMessage[] {
  const byId = new Map(current.map(message => [message.id, message]));
  for (const message of incoming) byId.set(message.id, message);
  return orderDirectMessages([...byId.values()]);
}

/** Replace the latest authoritative page, retaining only earlier loaded history. */
export function refreshDirectMessagePage(current: readonly DirectMessage[], page: readonly DirectMessage[], pageSize: number): DirectMessage[] {
  if (page.length < pageSize) return orderDirectMessages(page);
  const oldest = page[0];
  const earlier = current.filter(message => Date.parse(message.created_at) < Date.parse(oldest.created_at)
    || (message.created_at === oldest.created_at && message.id < oldest.id));
  return mergeDirectMessages(earlier, page);
}
