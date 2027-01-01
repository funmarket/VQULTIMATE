import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { UserProfile, getCurrentUserProfile, subscribeAuthProfile, beginProfileSession, toAuthId } from '../domains/d01_auth';

import { resumeMediaCleanup } from '../domains/d13_media';

interface UserContextValue {
  user: UserProfile | null;
  loading: boolean;
  refreshUser: () => Promise<void>;
}
const UserContext = createContext<UserContextValue | undefined>(undefined);

// One owned subscription per standalone consumer or mounted provider, with actual cleanup.
function useOwnedProfile(enabled: boolean): UserContextValue {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const generation = useRef(0);
  const active = useRef(false);
  useEffect(() => {
    if (!enabled) return;
    active.current = true;
    setLoading(true);
    const unsubscribe = subscribeAuthProfile(profile => {
      generation.current++;
      if (active.current) { setUser(profile); setLoading(false); }
    });
    return () => { active.current = false; generation.current++; unsubscribe(); };
  }, [enabled]);
  async function refreshUser() {
    if (!active.current) return;
    const run = ++generation.current;
    const guard = await beginProfileSession().catch(() => null);
    if (!guard) {
      if (active.current && run === generation.current) { setUser(null); setLoading(false); }
      return;
    }
    try {
      const profile = await getCurrentUserProfile();
      if (await guard.current() && active.current && run === generation.current) setUser(profile);
    } catch {
      if (await guard.current() && active.current && run === generation.current) setUser(null);
    } finally {
      guard.dispose();
      if (active.current && run === generation.current) setLoading(false);
    }
  }
  return { user, loading, refreshUser };
}

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const value = useOwnedProfile(true);
  useEffect(()=>{
    let current=true;
    if(value.user)void toAuthId(value.user.id).then(actor=>{if(current&&actor)return resumeMediaCleanup(actor);}).catch(()=>undefined);
    return ()=>{current=false;};
  },[value.user?.id]);
  return <UserContext.Provider value={value}>{children}</UserContext.Provider>;
};

export function useUser(): UserContextValue {
  const context = useContext(UserContext);
  const fallback = useOwnedProfile(context === undefined);
  return context ?? fallback;
}
