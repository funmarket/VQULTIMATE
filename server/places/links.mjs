/** Reads what a pasted link or name already says. Never contacts the network. */
import { clean, decodeEntities, okCoord, usefulTitle } from './text.mjs';

const SHORT_HOSTS = new Set(['share.google', 'maps.app.goo.gl', 'goo.gl', 'g.page', 'g.co', 'maps.apple']);
const GOOGLE_COUNTRIES = ('ae at be bf bg bi bj ca cd cf cg ch ci cl cm cv cz de dj dk dz ee es fi fr ga gm gr hr hu ie iq it jo kg kz li lt lu lv ' +
  'mg ml mn mu mw ne nl no pl ps pt ro rs ru rw sc se si sk sn so st td tg tn ' +
  'co.ao co.bw co.id co.il co.in co.jp co.ke co.kr co.ls co.ma co.mz co.nz co.th co.tz co.ug co.uk co.uz co.za co.zm co.zw ' +
  'com.ar com.au com.bd com.bh com.br com.co com.cy com.ec com.eg com.et com.gh com.hk com.kw com.lb com.ly com.mt com.mx com.my ' +
  'com.na com.ng com.om com.pe com.ph com.pk com.qa com.sa com.sg com.sl com.tr com.tw com.ua com.uy com.vn').split(' ');
const GOOGLE_HOSTS = new Set(['google.com', ...GOOGLE_COUNTRIES.map(country => `google.${country}`)]);
const OTHER_HOSTS = new Set(['openstreetmap.org', 'osm.org', 'maps.apple.com', 'tripadvisor.com', 'yelp.com']);

const sourceHost = (host) => String(host || '').toLowerCase().replace(/^www\./, '');
const isGoogleHost = (host) => GOOGLE_HOSTS.has(host.replace(/^maps\./, ''));
const isAllowedHost = (host) => SHORT_HOSTS.has(host) || OTHER_HOSTS.has(host) || isGoogleHost(host);
export const isShortLink = (url) => SHORT_HOSTS.has(sourceHost(url.hostname));

/** Google "share" pages whose q is a random token, not a name. */
export function isOpaqueShareStub(url) {
  return isGoogleHost(sourceHost(url.hostname)) && /^\/(?:share\.google|knowledgegraphshares)\/?$/i.test(url.pathname) &&
    /^[A-Za-z0-9_-]{8,}$/.test(url.searchParams.get('q') || '');
}

/** Google's cookie page carries the real address inside it. */
export function unwrapGoogleConsent(input) {
  let current = String(input || '');
  for (let i = 0; i < 4; i++) {
    let u;
    try { u = new URL(decodeEntities(current)); } catch (_) { break; }
    const host = sourceHost(u.hostname);
    if (!/^consent\.google\./.test(host) && !isAllowedHost(host)) break;
    const nested = ['continue', 'url', 'u', 'target'].map(k => u.searchParams.get(k)).find(Boolean);
    if (!nested || !/^https:\/\//i.test(nested)) break;
    current = nested;
  }
  return current;
}

export function checkedSourceUrl(input) {
  const url = new URL(input);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !isAllowedHost(sourceHost(url.hostname))) {
    throw new Error('Paste a link from Google Maps, Apple Maps, OpenStreetMap, Tripadvisor or Yelp, or type the place name.');
  }
  return url;
}

const PAIR = /^(?:loc:)?\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*\+?(-?\d{1,3}(?:\.\d+)?)$/;
function coordinatePair(text) {
  const match = String(text || '').trim().match(PAIR);
  return match && okCoord(+match[1], +match[2]) ? { lat: +match[1], lng: +match[2] } : null;
}

/** source: 'place' is the pin of the place itself; 'camera-only' is just where the map was looking. */
export function coordinatesFromMapUrl(url) {
  // !8m2 marks the pin of the opened place when a link holds more than one.
  const pin = url.match(/!8m2!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) || url.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (pin && okCoord(+pin[1], +pin[2])) return { lat: +pin[1], lng: +pin[2], source: 'place' };
  try {
    const parsed = new URL(url);
    const apple = sourceHost(parsed.hostname) === 'maps.apple.com';
    for (const key of ['coordinate', 'q', 'query', 'destination', 'daddr', 'll']) {
      const pair = coordinatePair(parsed.searchParams.get(key));
      if (pair) return { ...pair, source: apple ? 'place' : 'coordinate-query' };
    }
    const inPath = coordinatePair(decodeURIComponent(parsed.pathname.match(/\/maps\/(?:place|search)\/([^/@]+)/i)?.[1] || ''));
    if (inPath) return { ...inPath, source: 'coordinate-query' };
    const lat = parsed.searchParams.get('mlat');
    const lng = parsed.searchParams.get('mlon');
    if (lat && lng && okCoord(+lat, +lng)) return { lat: +lat, lng: +lng, source: 'coordinate-query' };
    const center = (parsed.pathname + parsed.hash).match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) ||
      parsed.hash.match(/(?:^|#)map=\d+(?:\.\d+)?\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/);
    if (center && okCoord(+center[1], +center[2])) return { lat: +center[1], lng: +center[2], source: 'camera-only' };
  } catch (_) { /* input may be text */ }
  return null;
}

/** Google writes shared places as "Name, street, city". The name alone is what a map search understands. */
function splitNameAndAddress(title) {
  const [name, ...rest] = title.split(/\s*[,،]\s*/).filter(Boolean);
  return name && name.length > 2 && rest.length ? { title: name, address: rest.join(', ') } : { title, address: '' };
}

const looksLikeCoordinates = (text) => /^[-+\d.,\s]+$/.test(text) || /\d+°\s*\d+['′]/.test(text) || /^loc:/i.test(text);

export function parsePlaceInput(raw) {
  let input = clean(raw, 2048);
  if (!input) throw new Error('Paste a place link or type a place name.');
  // People copy links without https://, and old links still say http://.
  if (/^(?:www\.|maps\.)?(?:share\.google|maps\.app\.goo\.gl|goo\.gl|g\.page|google\.[a-z.]+|openstreetmap\.org|osm\.org|apple\.com)\/\S+$/i.test(input)) input = `https://${input}`;
  input = input.replace(/\bhttp:\/\//i, 'https://');
  if (!/^https:\/\//i.test(input)) {
    // A phone's share sheet can copy "Place name\nhttps://share.google/…".
    const link = input.match(/https:\/\/[^\s<>"']+/i);
    if (link) {
      const parsed = parsePlaceInput(link[0].replace(/[.,;!?]+$/, ''));
      const pastedLabel = usefulTitle(input.slice(0, link.index).replace(/[\s\-–:]+$/, ''));
      return { ...parsed, pastedLabel };
    }
    if (input.includes('://')) throw new Error('Only HTTPS links are supported.');
    const typed = coordinatePair(input);
    return { input, sourceUrl: '', title: typed ? '' : input, address: '', coordinates: typed ? { ...typed, source: 'coordinate-query' } : null,
      osmRef: null, short: false, locationOnly: Boolean(typed) };
  }
  const url = checkedSourceUrl(unwrapGoogleConsent(input));
  const host = sourceHost(url.hostname);
  const refMatch = url.pathname.match(/^\/(node|way|relation)\/(\d+)(?:\/?$)/);
  const osmRef = (host === 'openstreetmap.org' || host === 'osm.org') && refMatch ? { type: refMatch[1], id: refMatch[2] } : null;
  const fromQuery = isOpaqueShareStub(url) ? '' : ['q', 'query', 'name', 'destination', 'daddr'].map(k => url.searchParams.get(k))
    .find(value => value && !looksLikeCoordinates(value) && !/^(?:ChIJ|place_id:)/.test(value));
  const inPath = url.pathname.match(/\/maps\/(?:place|search)\/([^/@?]+)/i)?.[1];
  const yelp = url.pathname.match(/\/biz\/([^/?#]+)/);
  const trip = url.pathname.match(/-Reviews-([^-]+)-([^.?]+)/);
  let title = fromQuery || '';
  if (!title) {
    title = inPath || yelp?.[1].replace(/-/g, ' ') || (trip ? `${trip[1]} ${trip[2]}`.replace(/_/g, ' ') : '');
    try { title = decodeURIComponent(title.replace(/\+/g, ' ')); } catch { /* leave text as is */ }
  }
  // Google's share redirects write spaces as underscores: q=La_Granja_by_saf.
  if (isGoogleHost(host) && !/\s/.test(title)) title = title.replace(/_+/g, ' ');
  title = looksLikeCoordinates(title) ? '' : clean(title, 400);
  const split = splitNameAndAddress(title);
  const name = usefulTitle(split.title);
  const coordinates = coordinatesFromMapUrl(url.href);
  return { input, sourceUrl: url.href, title: name, address: name ? split.address || clean(url.searchParams.get('address'), 200) : '', coordinates, osmRef,
    short: SHORT_HOSTS.has(host), locationOnly: !name && Boolean(coordinates) };
}
