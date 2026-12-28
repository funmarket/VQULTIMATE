import { useEffect, useState } from 'react';
import { fetchNotifications } from '../domains/d23_notifications';
import { countIncomingRequests } from '../domains/d22_handshake';

/**
 * The bell's number: unread notifications plus Handshake requests waiting for an answer.
 * Recounted at sign-in, when the notifications window closes and when the app is shown again.
 */
export function useBellCount(userId: string | undefined, windowOpen: boolean): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let active = true;
    let latest = 0;
    const recount = async () => {
      const run = ++latest;
      const [items, requests] = await Promise.all([
        fetchNotifications(),
        userId ? countIncomingRequests(userId) : 0
      ]);
      if (active && run === latest) setCount(items.filter(item => !item.read).length + requests);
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
