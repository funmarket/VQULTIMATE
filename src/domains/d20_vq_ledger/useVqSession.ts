import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { resolveTransferActor } from './api';

// Session observations invalidate pending actor/profile lookups as well as mounted views.
export function useVqSession(profileId: string | null | undefined) {
  const [actor, setActor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const currentRef = useRef<string | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    let observed: string | null | undefined;
    const revision = ++generation.current;
    currentRef.current = null;
    setActor(null);
    setError(null);
    const invalidate = () => {
      ++generation.current;
      currentRef.current = null;
      setActor(null);
      setError('Account changed. Reopen with the original account.');
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      const id = session?.user.id ?? null;
      if (event === 'SIGNED_OUT' || (observed !== undefined && observed !== id) ||
          (currentRef.current !== null && currentRef.current !== id)) invalidate();
      observed = id;
    });
    if (profileId) {
      resolveTransferActor(profileId).then(id => {
        if (!active || generation.current !== revision) return;
        if (!id || (observed !== undefined && observed !== id)) {
          invalidate();
          return;
        }
        currentRef.current = id;
        setActor(id);
      }).catch(() => {
        if (active && generation.current === revision) setError('Sign in again to access your Purse.');
      });
    }
    return () => {
      active = false;
      ++generation.current;
      currentRef.current = null;
      subscription.unsubscribe();
    };
  }, [profileId]);
  return { actor, error, currentRef, generation };
}
