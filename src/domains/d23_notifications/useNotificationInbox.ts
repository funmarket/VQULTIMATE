import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { countIncomingRequests, onHandshakeRequestChanged } from '../d22_handshake';
import { countIncomingDmRequests, onDmRequestChanged } from '../d14_messaging';
import { fetchNotificationSnapshot, saveNotificationRead } from './api';
import type { NotificationSnapshot } from './types';

type Scope = { actor: string | null | undefined; epoch: number };
type View = {
  epoch: number; profile: string; snapshot: NotificationSnapshot | null;
  count: number | null; status: 'loading' | 'ready' | 'unavailable';
  readError: boolean;
};

/** One instance at the application shell. Profile identity alone is not a session. */
export function useNotificationInbox(profileId: string | undefined, windowOpen: boolean) {
  const current = useRef<Scope>({ actor: undefined, epoch: 0 });
  const [scope, setScope] = useState(current.current);
  const [view, setView] = useState<View | null>(null);
  const profileRef = useRef(profileId);
  profileRef.current = profileId;
  const live = useRef(false);
  const latest = useRef(0);
  const pending = useRef<{ epoch: number; profile: string; promise: Promise<void> } | null>(null);

  useEffect(() => {
    live.current = true;
    try { localStorage.removeItem('vq_notifications_local'); } catch { /* browser storage optional */ }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!live.current) return;
      const actor = session?.user.id ?? null;
      if (event === 'SIGNED_OUT' || current.current.actor !== actor) {
        current.current = { actor, epoch: current.current.epoch + 1 };
        ++latest.current;
        pending.current = null;
        setView(null);
        setScope(current.current);
      }
    });
    return () => {
      live.current = false;
      ++latest.current;
      current.current = { actor: undefined, epoch: current.current.epoch + 1 };
      pending.current = null;
      subscription.unsubscribe();
    };
  }, []);

  const isCurrent = useCallback((epoch: number, profile: string) =>
    live.current && current.current.epoch === epoch && profileRef.current === profile, []);

  const refresh = useCallback((force = false): Promise<void> => {
    const { actor, epoch } = current.current;
    const profile = profileRef.current;
    if (!actor || !profile || !live.current) return Promise.resolve();
    if (!force && pending.current?.epoch === epoch && pending.current.profile === profile) return pending.current.promise;
    const run = ++latest.current;
    const valid = () => isCurrent(epoch,profile) && run === latest.current;
    setView(old => old?.epoch === epoch && old.profile === profile ? old :
      { epoch, profile, snapshot: null, count: null, status: 'loading', readError: false });
    const promise = (async () => {
      try {
        const snapshot = await fetchNotificationSnapshot(actor);
        if (!valid()) return;
        // D01's profile can still belong to the previous actor while it reloads.
        if (!snapshot.ownerIds.includes(profile)) {
          setView(null);
          return;
        }
        const counts = await Promise.allSettled([
          countIncomingRequests(profile,true), countIncomingDmRequests(profile,true)
        ]);
        if (!valid()) return;
        const count = counts[0].status === 'fulfilled' && counts[1].status === 'fulfilled'
          ? snapshot.unreadCount + counts[0].value + counts[1].value : null;
        setView(old => ({epoch,profile,snapshot,count,status:'ready',readError:old?.epoch===epoch && old.profile===profile ? old.readError : false}));
      } catch {
        if (valid()) setView(old => ({epoch,profile,
          snapshot:old?.epoch===epoch && old.profile===profile ? old.snapshot : null,
          count:null,status:'unavailable',readError:old?.epoch===epoch && old.profile===profile ? old.readError : false}));
      } finally {
        if (valid()) pending.current = null;
      }
    })();
    pending.current = {epoch,profile,promise};
    return promise;
  }, [isCurrent]);

  useEffect(() => { void refresh(); }, [scope,profileId,windowOpen,refresh]);
  useEffect(() => onDmRequestChanged(() => void refresh(true)), [refresh]);
  useEffect(() => onHandshakeRequestChanged(() => void refresh(true)), [refresh]);
  useEffect(() => {
    const onShow = () => { if (document.visibilityState === 'visible') void refresh(); };
    const online = () => { void refresh(true); };
    document.addEventListener('visibilitychange',onShow);
    window.addEventListener('focus',onShow);
    window.addEventListener('online',online);
    return () => {
      document.removeEventListener('visibilitychange',onShow);
      window.removeEventListener('focus',onShow);
      window.removeEventListener('online',online);
    };
  }, [refresh]);

  const markRead = useCallback(async (id: string) => {
    const {actor,epoch} = current.current;
    const profile = profileRef.current;
    if (!actor || !profile || epoch !== scope.epoch || !isCurrent(epoch,profile) ||
        view?.epoch !== epoch || view.profile !== profile || !view.snapshot?.ownerIds.includes(profile) ||
        !view.snapshot.items.some(n => n.id === id)) return;
    // Retire earlier in-flight reads so an older unread snapshot cannot overwrite a saved result.
    ++latest.current; pending.current = null;
    try {
      const saved = await saveNotificationRead(actor,id);
      if (!isCurrent(epoch,profile)) return;
      if (!saved) throw new Error('Notification unavailable');
      setView(old => old?.epoch===epoch && old.profile===profile && old.snapshot ?
        {...old,readError:false,count:null,snapshot:{...old.snapshot,items:old.snapshot.items.map(n=>n.id===id?saved:n)}} : old);
      await refresh(true);
    } catch {
      if (isCurrent(epoch,profile)) {
        setView(old => old?.epoch===epoch && old.profile===profile ? {...old,readError:true} : old);
        await refresh(true);
      }
    }
  },[isCurrent,refresh,scope.epoch,view]);

  const visible = view && view.epoch===scope.epoch && view.profile===profileId &&
    scope.actor && view.snapshot?.ownerIds.includes(view.profile) ? view : null;
  const status = !profileId || scope.actor === null ? 'guest' :
    visible?.status ?? (view?.epoch===scope.epoch && view.profile===profileId && view.status==='unavailable' ? 'unavailable' : 'loading');
  return {
    items:visible?.snapshot?.items ?? [], count:visible?.count ?? null, status,
    readError:visible?.readError ?? false, sessionKey:scope.epoch,
    profile:visible?.profile, refresh, markRead,
    canAct: () => Boolean(visible && isCurrent(scope.epoch,visible.profile))
  };
}

export type NotificationInbox = ReturnType<typeof useNotificationInbox>;
