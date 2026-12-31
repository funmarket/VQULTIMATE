import { supabase } from '../../lib/supabase';

/** Scoped guard for an in-flight profile operation, not a second identity store. */
export async function beginProfileSession(expectedActor?: string) {
  let valid = true;
  let actor: string | undefined = expectedActor;
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION' && !actor) return;
    if (actor && session?.user.id !== actor) valid = false;
    if (event === 'SIGNED_OUT') valid = false;
  });
  const { data } = await supabase.auth.getSession();
  actor ??= data.session?.user.id;
  if (!actor || data.session?.user.id !== actor || !valid) {
    subscription.unsubscribe();
    throw new Error('Account changed. Sign in again.');
  }
  const captured = actor;
  return {
    actor: captured,
    async current() {
      const { data: latest } = await supabase.auth.getSession();
      return valid && latest.session?.user.id === captured;
    },
    async assertCurrent() {
      const { data: latest } = await supabase.auth.getSession();
      if (!valid || latest.session?.user.id !== captured) throw new Error('Account changed.');
    },
    dispose() { valid = false; subscription.unsubscribe(); },
  };
}
