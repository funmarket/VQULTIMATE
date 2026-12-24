/**
 * Deletes the signed-in person's own account. Every step can be repeated, so a failed run is safe to retry.
 * The login goes last: until then the person can sign in and try again.
 */
import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

// Set ALLOWED_ORIGINS (comma separated) to restrict browsers to the app's own addresses.
function corsFor(request: Request): Record<string, string> {
  const allowed = (Deno.env.get('ALLOWED_ORIGINS') ?? '').split(',').map((value) => value.trim()).filter(Boolean);
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
  };
  if (allowed.length === 0) return { ...headers, 'Access-Control-Allow-Origin': '*' };
  const origin = request.headers.get('origin') ?? '';
  headers.Vary = 'Origin';
  if (allowed.includes(origin)) headers['Access-Control-Allow-Origin'] = origin;
  return headers;
}

Deno.serve(async (request: Request) => {
  const cors = corsFor(request);
  const reply = (status: number, body: Record<string, unknown>) => new Response(JSON.stringify(body), { status, headers: cors });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') return reply(405, { error: 'method' });

  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return reply(503, { error: 'unavailable' });
  const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const { data, error: authError } = await admin.auth.getUser(token);
  if (authError || !data.user) return reply(401, { error: 'sign_in' });
  const accountId = data.user.id;

  const { error: eraseError } = await admin.rpc('vq_erase_account', { p_account_id: accountId });
  if (eraseError) {
    console.error('erase failed', eraseError.code);
    return reply(eraseError.code === '22023' ? 409 : 500, { error: eraseError.code === '22023' ? 'administrator' : 'failed' });
  }

  // Files go through the storage service; deleting their rows would leave the files behind.
  for (let round = 0; round < 50; round++) {
    const { data: files, error } = await admin.rpc('vq_account_files', { p_account_id: accountId });
    if (error) return reply(500, { error: 'failed' });
    if (!files?.length) break;
    const byBucket = new Map<string, string[]>();
    for (const file of files as { bucket_id: string; name: string }[]) byBucket.set(file.bucket_id, [...(byBucket.get(file.bucket_id) ?? []), file.name]);
    for (const [bucket, names] of byBucket) {
      const { error: removeError } = await admin.storage.from(bucket).remove(names);
      if (removeError) {
        console.error('file removal failed', bucket);
        return reply(500, { error: 'failed' });
      }
    }
    if (round === 49) return reply(500, { error: 'failed' });
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(accountId);
  if (deleteError) {
    console.error('login removal failed', deleteError.status);
    return reply(500, { error: 'failed' });
  }
  return reply(200, { deleted: true });
});
