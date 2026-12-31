import {resolve as baseResolve} from './mock-loader.mjs';
export async function resolve(specifier,context,nextResolve){
 if(specifier.endsWith('/lib/features')||specifier.endsWith('/lib/features.ts'))return {shortCircuit:true,url:'data:text/javascript,export const FRESHNESS=true;export const KARMA=false;export const AGE_GATE=false;'};
 return baseResolve(specifier,context,nextResolve);
}
