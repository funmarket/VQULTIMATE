import { supabase } from '@/lib/supabase';
import { spreadOut } from '../../lib/requests';

let listener = 0;

/** Realtime carries invalidations only; the UI rereads under the existing participant RLS. */
export function subscribeToDirectMessageChanges(refresh: () => void): () => void {
  const live = spreadOut(refresh, 100, 100);
  // Participant-only RLS protects both published tables. Avoid DELETE subscriptions
  // (Postgres Changes cannot apply row policies to deleted rows).
  const channel = supabase.channel(`d14-private-invalidation:${++listener}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, live.trigger)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'direct_messages' }, live.trigger)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_requests' }, live.trigger)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'dm_requests' }, live.trigger)
    .subscribe(status => { if (status === 'SUBSCRIBED') live.trigger(); });
  const onFocus = () => live.trigger();
  const onVisibility = () => { if (document.visibilityState === 'visible') live.trigger(); };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    live.cancel();
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVisibility);
    void supabase.removeChannel(channel);
  };
}
