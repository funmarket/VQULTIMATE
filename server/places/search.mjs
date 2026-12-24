/** Finds OpenStreetMap places by name (Photon) and ranks them. */
import { cacheValue, fetchJson } from './http.mjs';
import { clean, normalized, okCoord } from './text.mjs';

let lastPhotonCall = 0;
let photonQueue = Promise.resolve();
const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export function normalizePhotonFeature(f) {
  const props = f?.properties || {};
  const [lng, lat] = f?.geometry?.coordinates || [];
  const type = { N: 'node', W: 'way', R: 'relation' }[String(props.osm_type || '').toUpperCase()];
  const id = Number(props.osm_id);
  if (!type || !Number.isSafeInteger(id) || id <= 0 || !okCoord(+lat, +lng)) return null;
  const title = clean(props.name || props.street || props.city || props.district || 'Unnamed location');
  const address = [props.housenumber && props.street ? `${props.housenumber} ${props.street}` : props.street,
    props.district, props.city, props.state, props.country].filter(Boolean);
  return {
    osmRef: { type, id: String(id) }, osmUrl: `https://www.openstreetmap.org/${type}/${id}`,
    title, lat: +lat, lng: +lng, address: [...new Set(address)].join(', ') || title,
    kind: clean(props.osm_value || props.osm_key || 'place', 100),
    city: clean(props.city || props.district || props.state || '', 120),
    country: clean(props.country || '', 120),
    street: props.osm_key === 'highway'
  };
}

/** Photon asks for about one request a second, so requests from this server wait their turn. */
function askPhoton(query, pin) {
  return cacheValue(`photon:${normalized(query)}:${pin ? `${pin.lat},${pin.lng}` : ''}`, 10 * 60 * 1000, () => {
    const task = photonQueue.then(async () => {
      const interval = Date.now() - lastPhotonCall;
      if (interval < 1100) await delay(1100 - interval);
      lastPhotonCall = Date.now();
      const url = new URL('https://photon.komoot.io/api/');
      url.searchParams.set('q', query);
      url.searchParams.set('limit', '8');
      url.searchParams.set('lang', 'en');
      if (pin) {
        url.searchParams.set('lat', String(pin.lat));
        url.searchParams.set('lon', String(pin.lng));
      }
      const found = new Map();
      for (const place of ((await fetchJson(url.toString(), 6000)).features || []).map(normalizePhotonFeature)) {
        const key = place && `${place.osmRef.type}/${place.osmRef.id}`;
        if (place && !found.has(key)) found.set(key, place);
      }
      return [...found.values()];
    });
    photonQueue = task.catch(() => {});
    return task;
  });
}

function kmBetween(a, b) {
  return Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 111 * Math.cos(b.lat * Math.PI / 180));
}

/** "12 Rue Habib, Sidi Bou Said 2026, Tunisia" -> "Sidi Bou Said Tunisia" */
const townOf = (address) => clean(String(address || '').split(/\s*[,،]\s*/).slice(-2).join(' ').replace(/\d+/g, ' '), 100);

/** With a pin, only places within a kilometre count: the same name across town is another branch. */
export async function searchPlaces({ title, address = '', area = '', coordinates = null }) {
  const pin = coordinates && coordinates.source !== 'camera-only' ? coordinates : null;
  const town = area || townOf(address);
  const queries = pin ? [title] : [...new Set([clean(`${title} ${town}`, 220), title])];
  let places = [];
  for (const query of queries) {
    places = await askPhoton(clean(query, 220), pin);
    if (pin) places = places.filter(place => kmBetween(place, pin) <= 1);
    if (places.length) break;
  }
  return places.map(place => ({ ...place, matchWarning: candidateKindWarning(title, place) }))
    .sort((a, b) => scoreCandidate(b, title, pin) - scoreCandidate(a, title, pin));
}

// OSM contains separate POIs with overlapping names. Treat a conflicting
// explicit restaurant/café type as a warning, not as a verified identity.
function candidateKindWarning(query, candidate) {
  const wanted = normalized(query);
  const found = normalized(`${candidate.title} ${candidate.kind}`);
  const wantRestaurant = /\b(?:restaurant|resto|ristorante)\b|مطعم/u.test(wanted);
  const wantCafe = /\b(?:cafe|coffee|cafeteria)\b|مقهى|قهوة/u.test(wanted);
  const isRestaurant = /\b(?:restaurant|resto|ristorante)\b|مطعم/u.test(found);
  const isCafe = /\b(?:cafe|coffee|cafeteria)\b|مقهى|قهوة/u.test(found);
  if (wantRestaurant && isCafe && !isRestaurant) {
    return 'You searched for a restaurant, but this OSM result is a café. It may be a different business.';
  }
  if (wantCafe && isRestaurant && !isCafe) {
    return 'You searched for a café, but this OSM result is a restaurant. It may be a different business.';
  }
  return null;
}

function scoreCandidate(candidate, title, center) {
  const queryTokens = normalized(title).split(' ').filter(t => t.length > 2);
  const result = normalized(candidate.title);
  const overlap = queryTokens.length ? queryTokens.filter(t => result.includes(t)).length / queryTokens.length : 0;
  let score = overlap * 10 + (result === normalized(title) ? 10 : 0);
  // Do not rank a café ahead of the requested restaurant solely because
  // their names contain the same family/business word.
  if (candidate.matchWarning) score -= 14;
  // A street often carries the name of the place on it; people add places, not streets.
  if (candidate.street) score -= 14;
  if (center) score += Math.max(0, 7 - kmBetween(candidate, center) / 2);
  return score;
}
