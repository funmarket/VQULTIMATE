/** Turns a shared short link into the place it points at. */
import { cacheValue } from './http.mjs';
import { checkedSourceUrl, isOpaqueShareStub, isShortLink, parsePlaceInput, unwrapGoogleConsent } from './links.mjs';
import { decodeEntities, usefulTitle } from './text.mjs';

const PAGE_LIMIT = 150_000;
/** All fallback readers run together; none may keep the person waiting longer than this. */
const FALLBACK_MS = 7000;

function titleFromHtml(rawHtml) {
  const html = String(rawHtml || '').slice(0, PAGE_LIMIT);
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    const key = tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!['og:title', 'twitter:title', 'title'].includes(String(key || '').toLowerCase())) continue;
    const title = usefulTitle(tag.match(/\bcontent\s*=\s*(["'])(.*?)\1/i)?.[2]);
    if (title) return title;
  }
  for (const block of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(block[1]);
      const queue = Array.isArray(data) ? data : (Array.isArray(data['@graph']) ? data['@graph'] : [data]);
      for (const entry of queue) {
        const title = entry && typeof entry === 'object' && typeof entry.name === 'string' && entry['@type'] ? usefulTitle(entry.name) : '';
        if (title) return title;
      }
    } catch (_) { /* malformed JSON-LD is not location evidence */ }
  }
  return usefulTitle(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]);
}

function namedGoogleMapsUrl(raw) {
  if (!raw) return null;
  const body = decodeEntities(String(raw).slice(0, PAGE_LIMIT)).replace(/\\u0026/gi, '&').replace(/\\\//g, '/');
  const versions = [body];
  try { versions.push(decodeURIComponent(body)); } catch (_) { /* not URL encoded */ }
  for (const text of versions) {
    for (const candidate of (text.match(/https:\/\/[^\s"'<>\\]+/gi) || []).slice(0, 30)) {
      try {
        const url = checkedSourceUrl(unwrapGoogleConsent(candidate.replace(/[),.;]+$/, '')));
        if (/\/maps\/(?:place|search)\//i.test(url.pathname) && parsePlaceInput(url.href).title) return url.href;
      } catch (_) { /* ignore untrusted or malformed embedded links */ }
    }
  }
  return null;
}

/** The place named by an address or page, or null when neither names one. */
function placeFrom(url, pageTitle = '', html = '') {
  for (const candidate of [url, namedGoogleMapsUrl(html), namedGoogleMapsUrl(url)]) {
    if (!candidate) continue;
    try {
      const resolvedUrl = checkedSourceUrl(unwrapGoogleConsent(candidate)).href;
      const { title, address, coordinates, osmRef } = parsePlaceInput(resolvedUrl);
      if (title || osmRef) return { title, address, coordinates, osmRef, resolvedUrl };
    } catch (_) { /* a generic page or a site we do not accept */ }
  }
  const title = usefulTitle(pageTitle) || titleFromHtml(html);
  return title ? { title, address: '', coordinates: null, osmRef: null, resolvedUrl: '' } : null;
}

/** Follows the link's own redirects. Every hop must stay on an accepted site. */
async function followRedirects(start) {
  let current = checkedSourceUrl(start);
  for (let hop = 0; hop < 5; hop++) {
    let res;
    try { res = await fetch(current.href, { redirect: 'manual', signal: AbortSignal.timeout(5000) }); } catch (_) { break; }
    if (res.status === 404 || res.status === 410) return { url: current.href, html: '', dead: true };
    const location = res.headers.get('location');
    if (!location) {
      const html = res.ok && typeof res.text === 'function' ? await res.text().catch(() => '') : '';
      return { url: current.href, html: html.slice(0, PAGE_LIMIT) };
    }
    void res.body?.cancel?.().catch(() => undefined);
    let next;
    try { next = checkedSourceUrl(unwrapGoogleConsent(new URL(location, current).href)); } catch (_) { break; }
    if (next.href === current.href) break;
    current = next;
    // share.google answers with a stub page on google.com; its own redirect is the one that names the place.
    if (!isShortLink(current) && !isOpaqueShareStub(current)) break;
  }
  return { url: current.href, html: '' };
}

/** For links that hide the place: four public page readers at once, first real name wins. */
async function askPageReaders(source) {
  const stop = new AbortController();
  const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(FALLBACK_MS)]);
  const link = encodeURIComponent(source);
  const read = async (url, as, pick) => {
    const res = await fetch(url, { headers: { Accept: as === 'json' ? 'application/json' : 'text/html' }, signal });
    const place = res.ok ? pick(await res[as]()) : null;
    if (!place) throw new Error('No place name');
    return place;
  };
  try {
    return await Promise.any([
      read(`https://api.allorigins.win/get?url=${link}`, 'json', data => placeFrom(data?.status?.url, '', data?.contents)),
      read(`https://api.microlink.io/?url=${link}`, 'json', data => data?.status === 'success' ? placeFrom(data.data?.url, data.data?.title, data.data?.description) : null),
      read(`https://r.jina.ai/${source}`, 'json', data => placeFrom(data?.data?.url, data?.data?.title, typeof data?.data?.content === 'string' ? data.data.content : '')),
      read(`https://api.codetabs.com/v1/proxy?quest=${link}`, 'text', html => placeFrom('', '', html)),
    ]);
  } catch (_) { return null; } finally { stop.abort(); }
}

/** Only accepted sites get here, and a link that named a place is remembered for a day. */
export async function readShortLink(link, { askReaders = true } = {}) {
  const source = checkedSourceUrl(link).href;
  try {
    return await cacheValue(`link:${askReaders}:${source}`, 24 * 60 * 60 * 1000, async () => {
      const { url, html, dead } = await followRedirects(source);
      const place = placeFrom(url, '', html) ?? (askReaders && !dead ? await askPageReaders(source) : null);
      if (!place) throw Object.assign(new Error('Link did not name a place'), { resolvedUrl: url });
      return { ...place, resolvedUrl: place.resolvedUrl || url };
    });
  } catch (error) {
    const resolvedUrl = error?.resolvedUrl || source;
    let coordinates = null;
    try { coordinates = parsePlaceInput(resolvedUrl).coordinates; } catch (_) { /* nothing readable */ }
    return { title: '', address: '', coordinates, osmRef: null, resolvedUrl };
  }
}
