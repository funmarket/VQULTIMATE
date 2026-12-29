export async function resolve(specifier, context, nextResolve) {
  if (
    specifier === '@/lib/supabase' ||
    specifier.endsWith('/lib/supabase') ||
    specifier.endsWith('/lib/supabase.ts')
  ) {
    return {
      shortCircuit: true,
      url: new URL('./supabase-mock.mjs', import.meta.url).href
    };
  }
  return nextResolve(specifier, context);
}
