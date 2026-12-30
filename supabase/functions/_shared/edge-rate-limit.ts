type Endpoint = 'login' | 'nearby';

function ipv4(value: string): string | null {
  const parts = value.split('.');
  if (parts.length !== 4 || !parts.every(part => /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255)) return null;
  return parts.join('.');
}

// Normalize equivalent IP notation; IPv6 addresses in a /64 share a budget.
export function networkKey(raw: string): string {
  const value = raw.trim();
  const v4 = ipv4(value);
  if (v4) return 'v4:' + v4;
  if (!value.includes(':') || !/^[0-9a-f:.]+$/i.test(value)) return 'unknown';
  try {
    const normalized = new URL('http://[' + value + ']/').hostname.slice(1, -1);
    const [left, right] = normalized.split('::');
    const a = left ? left.split(':') : [];
    const b = right ? right.split(':') : [];
    const groups = right === undefined ? a : [...a, ...Array(8 - a.length - b.length).fill('0'), ...b];
    if (groups.length !== 8) return 'unknown';
    const n = groups.map(group => parseInt(group, 16));
    if (n.slice(0, 5).every(part => part === 0) && n[5] === 0xffff) {
      return 'v4:' + [n[6] >> 8, n[6] & 255, n[7] >> 8, n[7] & 255].join('.');
    }
    return 'v6:' + n.slice(0, 4).map(part => part.toString(16)).join(':') + '::/64';
  } catch {
    return 'unknown';
  }
}

export function clientNetwork(request: Request, supabaseUrl: string): string {
  // Supabase's hosted Cloudflare gateway supplies CF-Connecting-IP. Do not let
  // a caller rotate the first X-Forwarded-For entry on the hosted endpoint.
  const gatewayIp = request.headers.get('cf-connecting-ip');
  if (gatewayIp !== null) return networkKey(gatewayIp);
  // Local Supabase does not run behind that gateway; only local development
  // and the disposable load fixture may use the forwarded address.
  try {
    if (['localhost', '127.0.0.1', '[::1]', 'kong'].includes(new URL(supabaseUrl).hostname)) {
      return networkKey(request.headers.get('x-forwarded-for')?.split(',')[0] ?? '');
    }
  } catch { /* Missing trusted address shares a conservative bucket. */ }
  return 'unknown';
}

async function fingerprint(key: CryptoKey, value: string): Promise<string> {
  const bytes = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** Returns 0 when allowed, otherwise the seconds until retry. No raw IP, handle, password or location is stored. */
export async function consumeEdgeBudget(
  request: Request, endpoint: Endpoint, config: { url?: string; serviceKey?: string }, handle?: string
): Promise<number> {
  const { url, serviceKey } = config;
  if (!url || !serviceKey) throw new Error('Rate limit unavailable');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(serviceKey),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const [clientKey, handleKey] = await Promise.all([
    fingerprint(key, 'network:' + clientNetwork(request, url)),
    handle ? fingerprint(key, 'handle:' + handle) : Promise.resolve(null)
  ]);
  const response = await fetch(url.replace(/\/$/, '') + '/rest/v1/rpc/rpc_vq_edge_rate_limit', {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_endpoint: endpoint, p_client_key: clientKey, p_handle_key: handleKey })
  });
  if (!response.ok) throw new Error('Rate limit unavailable');
  const retry = await response.json();
  if (!Number.isInteger(retry) || retry < 0 || retry > 300) throw new Error('Rate limit unavailable');
  return retry;
}
