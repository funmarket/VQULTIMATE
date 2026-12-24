import { supabase } from '../../lib/supabase';

const MAX_PER_VISIT = 10;
const sent = new Set<string>();

/** What kind of error, and where in our own code. Never the message: it can contain what someone wrote. */
export function describeError(error: unknown): { name: string; place: string } {
  const name = error instanceof Error && /^[A-Za-z]{1,60}$/.test(error.name) ? error.name : 'Unknown';
  const stack = error instanceof Error ? error.stack ?? '' : '';
  return { name, place: stack.match(/([A-Za-z0-9_.-]{1,80}\.(?:js|tsx?)):(\d{1,9}):(\d{1,9})/)?.slice(1).join(':') ?? '' };
}

/** The one place failures are recorded. Each kind is sent once per visit. */
export function reportError(area: string, error: unknown): void {
  const { name, place } = describeError(error);
  const key = `${area}|${name}|${place}`;
  if (sent.has(key) || sent.size >= MAX_PER_VISIT) return;
  sent.add(key);
  void supabase.rpc('rpc_report_error', { p_area: area, p_name: name, p_place: place }).then(undefined, () => undefined);
}

export function reportUncaughtErrors(): void {
  window.addEventListener('error', event => { if (event.error) reportError('background', event.error); });
  window.addEventListener('unhandledrejection', event => reportError('background', event.reason));
}

export interface AppErrorCount { day: string; area: string; name: string; place: string; times: number }

/** Null means the list could not be loaded. */
export async function fetchAppErrors(): Promise<AppErrorCount[] | null> {
  const { data, error } = await supabase.from('app_errors')
    .select('day, area, name, place, times').order('day', { ascending: false }).order('times', { ascending: false }).limit(20);
  return error || !data ? null : data;
}
