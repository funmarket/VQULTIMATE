import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMatchingSnapshot } from './api';
import type { MatchingSnapshot } from './types';

const empty: MatchingSnapshot = { pending: [], vibes: [] };
type State = { owner: string; snapshot: MatchingSnapshot; status: 'loading' | 'ready' | 'unavailable' };

export function useMatchingInbox(profileId: string, tab: string) {
  const [state, setState] = useState<State>({ owner: '', snapshot: empty, status: 'loading' });
  const owner = useRef(profileId);
  owner.current = profileId;
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    if (!profileId || owner.current !== profileId) return;
    const ticket = ++generation.current;
    const result = await fetchMatchingSnapshot(profileId);
    if (ticket !== generation.current || owner.current !== profileId) return;
    setState(previous => ({ owner: profileId, snapshot: result ?? (previous.owner === profileId ? previous.snapshot : empty), status: result ? 'ready' : 'unavailable' }));
  }, [profileId]);
  useEffect(() => {
    if (!profileId) { setState({ owner: '', snapshot: empty, status: 'ready' }); return; }
    void refresh();
    const onResume = () => { void refresh(); };
    window.addEventListener('focus', onResume); window.addEventListener('online', onResume);
    return () => {
      ++generation.current;
      window.removeEventListener('focus', onResume); window.removeEventListener('online', onResume);
    };
  }, [profileId, refresh]);
  useEffect(() => {
    if (tab === 'pulls' || tab === 'vibes') void refresh();
  }, [tab, refresh]);
  return { ...(state.owner === profileId ? state : { owner: profileId, snapshot: empty, status: 'loading' as const }), refresh };
}
