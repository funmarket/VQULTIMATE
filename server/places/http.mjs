/** Outgoing calls to the open map services: one timeout, one identity, one in-memory cache. */
const memoryCache = new Map();

export function cacheValue(key, ms, factory) {
  const c = memoryCache.get(key);
  if (c && Date.now() < c.expiresAt) return c.promise;
  const promise = Promise.resolve().then(factory).catch((e) => { memoryCache.delete(key); throw e; });
  memoryCache.set(key, { promise, expiresAt: Date.now() + ms });
  if (memoryCache.size > 350) memoryCache.delete(memoryCache.keys().next().value);
  return promise;
}

export async function fetchJson(url, timeout = 9000) {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'VibeQuest/1.0 (place lookup; OpenStreetMap attribution shown)' },
    signal: AbortSignal.timeout(timeout), redirect: 'error'
  });
  if (!res.ok) throw new Error(`Data provider returned ${res.status}`);
  return res.json();
}
