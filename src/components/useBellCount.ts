import type { NotificationInbox } from '../domains/d23_notifications';
/** Both header and Profile consume the one shell-owned D23 count. */
export function useBellCount(inbox: NotificationInbox): number | null {
  return inbox.count;
}
