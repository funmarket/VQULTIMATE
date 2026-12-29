import { useEffect, useRef, useState } from 'react';
import { DM_PAGE_SIZE, fetchDmThreadPage, type DirectMessage } from '../domains/d14_messaging';

/** Older history uses the server's stable time/id cursor. */
export function useOlderDmPage(threadKey: string, recipientId: string | null, viewerId: string, messages: DirectMessage[], prepend: (items: DirectMessage[]) => void) {
  const [busy, setBusy] = useState(false);
  const [finished, setFinished] = useState(false);
  const [error, setError] = useState(false);
  const generation = useRef(0);
  const inFlight = useRef(false);
  useEffect(() => {
    generation.current++;
    inFlight.current = false;
    setBusy(false); setFinished(false); setError(false);
    return () => { generation.current++; };
  }, [threadKey]);
  const load = async () => {
    if (!recipientId || inFlight.current || !messages.length) return;
    inFlight.current = true;
    const current = generation.current;
    setBusy(true); setError(false);
    try {
      const page = await fetchDmThreadPage(recipientId, messages[0],viewerId);
      if (current !== generation.current) return;
      if (page.length) prepend(page);
      if (page.length < DM_PAGE_SIZE) setFinished(true);
    } catch {
      if (current === generation.current) setError(true);
    } finally {
      if (current === generation.current) { inFlight.current = false; setBusy(false); }
    }
  };
  return { canLoad: !finished && messages.length >= DM_PAGE_SIZE, busy, error, load };
}
