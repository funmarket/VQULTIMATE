import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { fetchGatheringReminder, setGatheringReminder, type GatheringReminder, type GatheringReminderKind } from './gatheringReminders';

type Session = { actor: string | null | undefined; epoch: number };
type View = { scope: string; status: 'loading' | 'ready' | 'unavailable'; value: GatheringReminder | null; error: string | null };
type Operation = { scope: string; run: number };

/** Scoped read model; no second preference store or client-side eligibility authority. */
export function useGatheringReminder(profileId: string | null | undefined, kind: GatheringReminderKind, id: string, revision: string) {
  const [session, setSession] = useState<Session>({ actor: undefined, epoch: 0 });
  const sessionRef = useRef(session);
  const [view, setView] = useState<View | null>(null);
  const [saving, setSaving] = useState<Operation | null>(null);
  const live = useRef(false);
  const latest = useRef(0);
  const read = useRef<(Operation & { revision: string }) | null>(null);
  const write = useRef<Operation | null>(null);
  const key = JSON.stringify([profileId, session.actor, session.epoch, kind, id]);
  const keyRevision = useRef({ key, revision: 0 });
  if (keyRevision.current.key !== key) keyRevision.current = { key, revision: keyRevision.current.revision + 1 };
  const scope = JSON.stringify([key, keyRevision.current.revision]);
  const scopeRef = useRef(scope); scopeRef.current = scope;
  const revisionRef = useRef(revision); revisionRef.current = revision;

  useEffect(() => {
    live.current = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const actor = nextSession?.user.id ?? null;
      if (!live.current || sessionRef.current.actor === actor) return;
      const next = { actor, epoch: sessionRef.current.epoch + 1 };
      // Invalidate commands and snapshots synchronously, even before D01's profile reloads.
      sessionRef.current = next;
      ++latest.current;
      read.current = null; write.current = null;
      setSession(next); setView(null); setSaving(null);
    });
    return () => { live.current = false; ++latest.current; read.current = null; write.current = null; subscription.unsubscribe(); };
  }, []);

  const isCurrent = useCallback(() => live.current && scopeRef.current === scope &&
    sessionRef.current.epoch === session.epoch && sessionRef.current.actor === session.actor, [scope, session]);

  const refresh = useCallback(async () => {
    const actor = session.actor;
    if (!profileId || !actor || !isCurrent() || write.current?.scope === scope) return;
    if (read.current?.scope === scope && read.current.revision === revisionRef.current) return;
    const run = ++latest.current;
    read.current = { scope, run, revision: revisionRef.current };
    const valid = () => isCurrent() && latest.current === run;
    setView({ scope, status: 'loading', value: null, error: null });
    try {
      const value = await fetchGatheringReminder(profileId, actor, kind, id);
      if (valid()) setView({ scope, status: 'ready', value, error: null });
    } catch {
      if (valid()) setView({ scope, status: 'unavailable', value: null, error: null });
    } finally { if (read.current?.run === run) read.current = null; }
  }, [profileId, session.actor, scope, kind, id, isCurrent]);

  useEffect(() => { void refresh(); }, [refresh, revision]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('focus', onVisible); window.addEventListener('online', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.removeEventListener('focus', onVisible); window.removeEventListener('online', onVisible); document.removeEventListener('visibilitychange', onVisible); };
  }, [refresh]);

  const visible = view?.scope === scope ? view : null;
  const toggle = async () => {
    const actor = session.actor;
    if (!profileId || !actor || !isCurrent() || write.current?.scope === scope ||
      visible?.status !== 'ready' || !visible.value || (!visible.value.enabled && !visible.value.eligible)) return;
    const desired = !visible.value.enabled;
    const startedRevision = revisionRef.current;
    const run = ++latest.current;
    read.current = null;
    write.current = { scope, run };
    setSaving({ scope, run });
    const valid = () => isCurrent() && latest.current === run;
    try {
      const value = await setGatheringReminder(profileId, actor, kind, id, desired);
      if (valid()) setView({ scope, status: 'ready', value, error: value.enabled === desired ? null : 'Reminder change was refused.' });
    } catch {
      // A lost acknowledgement may have committed. Read the saved state, never guess or flip.
      if (valid()) {
        try {
          const value = await fetchGatheringReminder(profileId, actor, kind, id);
          if (valid()) setView({ scope, status: 'ready', value, error: value.enabled === desired ? null : 'Reminder change was not confirmed. Try again.' });
        } catch {
          if (valid()) setView({ scope, status: 'unavailable', value: null, error: 'Reminder change was not confirmed.' });
        }
      }
    } finally {
      if (write.current?.run === run) {
        write.current = null;
        if (valid()) {
          setSaving(null);
          if (startedRevision !== revisionRef.current) void refresh();
        }
      }
    }
  };

  return { status: visible?.status ?? 'loading', value: visible?.value ?? null,
    error: visible?.error ?? null, saving: saving?.scope === scope, refresh, toggle };
}
