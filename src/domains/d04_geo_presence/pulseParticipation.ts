import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { beginProfileSession, toAuthId } from '../d01_auth';

type ConsentState = {
  scope: string;
  actor: string | null;
  cityId: string | null;
  status: 'loading' | 'ready' | 'unavailable';
  pending: boolean;
  error: string | null;
};

export interface PulseParticipation {
  status: ConsentState['status'] | 'guest';
  cityId: string | null;
  pending: boolean;
  error: string | null;
  changeCity: (cityId: string | null) => Promise<boolean>;
  retry: () => void;
}

const empty = (scope: string): ConsentState => ({
  scope, actor: null, cityId: null, status: 'loading', pending: false, error: null
});

async function cityCommand(actor: string, name: 'd04_pulse_my_city' | 'd04_pulse_set_city' | 'd04_pulse_interact', cityId?: string | null): Promise<string | null> {
  const guard = await beginProfileSession(actor);
  try {
    await guard.assertCurrent();
    const { data, error } = await supabase.rpc(name, name === 'd04_pulse_set_city' ? { p_actor:actor,p_city_id:cityId ?? null } : { p_actor:actor });
    await guard.assertCurrent();
    if (error || (data !== null && typeof data !== 'string')) throw Error('Pulse participation unavailable. Please retry.');
    return data as string | null;
  } finally { guard.dispose(); }
}

const HEARTBEAT_MIN_MS = 5 * 60 * 1000;

export function usePulsePresence(profileId?: string): PulseParticipation {
  const scope = profileId || '';
  const currentScope = useRef(scope);
  currentScope.current = scope;
  const active = useRef(true);
  const version = useRef(0);
  const changing = useRef(false);
  const lastInteraction = useRef(0);
  const [state, setState] = useState<ConsentState>(()=>empty(scope));
  const own = state.scope === scope ? state : empty(scope);

  const load = useCallback(async () => {
    if (!profileId || !active.current) return;
    const run = ++version.current;
    changing.current = false;
    setState(empty(profileId));
    try {
      const actor = await toAuthId(profileId);
      if (!actor) throw Error('Profile unavailable.');
      const cityId = await cityCommand(actor,'d04_pulse_my_city');
      if (active.current && version.current === run && currentScope.current === profileId) {
        setState({ scope:profileId, actor, cityId, status:'ready', pending:false,error:null });
      }
    } catch {
      if (active.current && version.current === run && currentScope.current === profileId) {
        setState({ ...empty(profileId),status:'unavailable',error:'Pulse participation unavailable.' });
      }
    }
  }, [profileId]);

  useEffect(() => {
    active.current = true;
    lastInteraction.current = 0;
    if (profileId) void load();
    else setState(empty(''));
    return () => { active.current=false; version.current++; changing.current=false; };
  }, [profileId,load]);

  const changeCity = async (cityId: string | null) => {
    if (!scope || own.status !== 'ready' || !own.actor || changing.current) return false;
    const actor = own.actor, run = ++version.current;
    changing.current = true;
    setState(old=>old.scope===scope?{...old,pending:true,error:null}:old);
    try {
      const saved = await cityCommand(actor,'d04_pulse_set_city',cityId);
      if (saved !== cityId) throw Error('Pulse participation was not confirmed.');
      if (!active.current || version.current!==run || currentScope.current!==scope) return false;
      lastInteraction.current = Date.now();
      setState({scope,actor,cityId:saved,status:'ready',pending:false,error:null});
      return true;
    } catch {
      if (active.current && version.current===run && currentScope.current===scope) {
        // Re-read on ambiguous response; do not claim a withdrawal or consent was saved.
        try {
          const saved = await cityCommand(actor,'d04_pulse_my_city');
          if (active.current && version.current===run && currentScope.current===scope) {
            const confirmed = saved===cityId;
            setState({scope,actor,cityId:saved,status:'ready',pending:false,error:confirmed?null:'Change not saved. Please retry.'});
            if (confirmed) lastInteraction.current=Date.now();
            return confirmed;
          }
        } catch {
          if (active.current && version.current===run && currentScope.current===scope)
            setState({...empty(scope),status:'unavailable',error:'Pulse participation could not be confirmed. Retry to check your setting.'});
        }
      }
      return false;
    } finally {
      if (version.current===run) changing.current=false;
    }
  };

  // Explicit consent must already exist. Only real foreground user input renews
  // activity; no GPS, page-open, background/idle timer, or cross-account renewal.
  useEffect(() => {
    const actor=own.actor;
    if (!scope || own.status!=='ready' || !actor || !own.cityId) return;
    let stopped=false;
    const interaction = (event: Event) => {
      if (stopped || !event.isTrusted || document.visibilityState !== 'visible' || changing.current ||
        currentScope.current!==scope || Date.now()-lastInteraction.current<HEARTBEAT_MIN_MS) return;
      lastInteraction.current=Date.now();
      const run=version.current;
      void cityCommand(actor,'d04_pulse_interact').then(cityId=>{
        if (!stopped && active.current && version.current===run && currentScope.current===scope)
          setState(old=>old.scope===scope ? {...old,cityId}:old);
      }).catch(()=>undefined);
    };
    window.addEventListener('pointerdown',interaction,{capture:true,passive:true});
    window.addEventListener('keydown',interaction,true);
    return ()=>{stopped=true;window.removeEventListener('pointerdown',interaction,true);window.removeEventListener('keydown',interaction,true);};
  },[scope,own.actor,own.cityId,own.status]);

  return { status:scope?own.status:'guest',cityId:own.cityId,pending:own.pending,error:own.error,changeCity,retry:()=>void load() };
}
