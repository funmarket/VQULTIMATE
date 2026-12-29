import { useEffect, useState } from 'react';
import { fetchNotifications } from '../domains/d23_notifications';
import { countIncomingRequests } from '../domains/d22_handshake';
import { countIncomingDmRequests } from '../domains/d14_messaging';

/**
 * The bell's number: unread notifications plus Handshake and message requests waiting for an answer.
 * Recounted at sign-in, when the notifications window closes and when the app is shown again.
 */
export function useBellCount(userId: string | undefined, windowOpen: boolean): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let active = true;
    let latest = 0;
    const recount = async () => {
      const run = ++latest;
      const [items, requests, dmRequests] = await Promise.all([
        fetchNotifications(),
        userId ? countIncomingRequests(userId) : 0,
        userId ? countIncomingDmRequests(userId) : 0
      ]);
      const unread = items.filter(item => !item.read && item.type !== 'dm_request').length;
      if (active && run === latest) setCount(unread + requests + dmRequests);
    };
    const onShow = () => { if (document.visibilityState === 'visible') void recount(); };

    if (!windowOpen) void recount();
    document.addEventListener('visibilitychange', onShow);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [userId, windowOpen]);

  return count;
}
