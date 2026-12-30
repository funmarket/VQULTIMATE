import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchRoomAnnouncement, subscribeRoomAnnouncement, type DriftRoom } from '../../domains/d15_drift';

/** One displayed snapshot per room. Failed reads retain it; saved null clears it. */
export function useDriftAnnouncement(room: DriftRoom) {
  const initial = room.pinned_announcement ?? null;
  const [pinnedAnnouncement, setPinnedAnnouncement] = useState<string | null>(initial);
  const [pinnedBannerDismissed, setPinnedBannerDismissed] = useState(false);
  const saved = useRef(initial);
  const activeRoom = useRef<string | null>(null);
  const revision = useRef(0);

  const commit = useCallback((value: string | null, reveal = false) => {
    if (activeRoom.current !== room.id) return;
    if (reveal || saved.current !== value) setPinnedBannerDismissed(false);
    saved.current = value;
    setPinnedAnnouncement(value);
  }, [room.id]);

  const refresh = useCallback(async () => {
    if (activeRoom.current !== room.id) return;
    const request = ++revision.current;
    try {
      const value = await fetchRoomAnnouncement(room.id);
      if (request === revision.current) commit(value);
    } catch {
      // A failed refresh is not a saved null. Keep the last displayed snapshot.
    }
  }, [room.id, commit]);

  const applySavedAnnouncement = useCallback((value: string | null) => {
    if (activeRoom.current !== room.id) return;
    ++revision.current;
    commit(value, true);
    // A concurrent moderator may have superseded this write. Read the actual row.
    void refresh();
  }, [room.id, commit, refresh]);

  useEffect(() => {
    activeRoom.current = room.id;
    saved.current = initial;
    setPinnedAnnouncement(initial);
    setPinnedBannerDismissed(false);
    void refresh();
    let active = true;
    const stop = subscribeRoomAnnouncement(room.id, () => { if (active) void refresh(); });
    const onVisible = () => { if (active && document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      active = false;
      activeRoom.current = null;
      ++revision.current;
      stop();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [room.id, initial, refresh]);

  return { pinnedAnnouncement, pinnedBannerDismissed, setPinnedBannerDismissed, applySavedAnnouncement };
}
