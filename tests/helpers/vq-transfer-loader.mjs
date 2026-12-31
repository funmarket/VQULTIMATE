import { resolve as sharedResolve } from './mock-loader.mjs';

// Match the currently disabled product flags in the isolated Purse component test.
export async function resolve(specifier, context, nextResolve) {
  if (specifier.endsWith('/lib/features') || specifier.endsWith('/lib/features.ts')) {
    return {shortCircuit:true,url:'data:text/javascript,export%20const%20KARMA=false,FRESHNESS=false,AGE_GATE=false;'};
  }
  return sharedResolve(specifier,context,nextResolve);
}
