/** Small helpers that keep many open apps from asking the server the same thing at the same moment. */

const shared = new Map<string, { until: number; result: Promise<unknown> }>();

/** Calls with the same key share one request, and its answer for `ttlMs`. Failures are never kept. */
export function shareRequest<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const known = shared.get(key);
  if (known && known.until > Date.now()) return known.result as Promise<T>;
  if (shared.size > 200) shared.clear();
  const result = load();
  shared.set(key, { until: Date.now() + ttlMs, result });
  result.catch(() => { if (shared.get(key)?.result === result) shared.delete(key); });
  return result;
}

/** Forget shared answers after a write, so the person sees their own change. */
export function forgetRequests(prefix: string): void {
  for (const key of shared.keys()) if (key.startsWith(prefix)) shared.delete(key);
}

/**
 * Turns a burst of live events into one refresh after a random 1–4 s, so one change does not make
 * every open app reload in the same instant.
 */
export function spreadOut(refresh: () => void, minMs = 1000, spreadMs = 3000): { trigger: () => void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return {
    trigger: () => { timer ??= setTimeout(() => { timer = undefined; refresh(); }, minMs + Math.random() * spreadMs); },
    cancel: () => { clearTimeout(timer); timer = undefined; }
  };
}

/** Repeats while the page is on screen; a hidden tab makes no requests and refreshes on return. */
export function pollWhileVisible(refresh: () => void, everyMs: number): () => void {
  const run = () => { if (document.visibilityState === 'visible') refresh(); };
  const timer = setInterval(run, everyMs);
  document.addEventListener('visibilitychange', run);
  return () => { clearInterval(timer); document.removeEventListener('visibilitychange', run); };
}
