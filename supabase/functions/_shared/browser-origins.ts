// One browser-origin policy for the VQ Edge Functions. This is not authentication:
// native/server calls without Origin still need the endpoint's normal authorization.
const PRODUCTION = 'https://vqultimate.vercel.app';
const PROJECT_DEPLOYMENT = /^https:\/\/vqultimate(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?-crypt-templar-s-projects\.vercel\.app$/;

export function browserOriginAllowed(origin: string | null, extraOrigins = ''): boolean {
  if (origin === null) return true;
  if (origin === PRODUCTION || PROJECT_DEPLOYMENT.test(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin || !['https:', 'http:'].includes(parsed.protocol)) return false;
    return extraOrigins.split(',').some(value => value.trim() === origin);
  } catch {
    return false;
  }
}

export function browserRequest(request: Request, extraOrigins = '', methods = 'POST, OPTIONS') {
  const origin = request.headers.get('origin');
  const allowed = browserOriginAllowed(origin, extraOrigins);
  const headers: Record<string, string> = {
    'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Expose-Headers': 'Retry-After',
  };
  if (allowed && origin !== null) headers['Access-Control-Allow-Origin'] = origin;
  return { allowed, headers };
}
