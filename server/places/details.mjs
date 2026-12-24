/** What OpenStreetMap, Wikidata and Wikimedia Commons say about one chosen place. */
import { cacheValue, fetchJson } from './http.mjs';
import { clean, normalized, okCoord } from './text.mjs';

function validRef(ref) {
  const type = String(ref?.type || '');
  const id = String(ref?.id || '');
  if (!['node', 'way', 'relation'].includes(type) || !/^\d{1,16}$/.test(id)) throw new Error('Invalid OpenStreetMap place reference.');
  return { type, id };
}

/** The object and, for a building outline, its middle as a starting pin. One request either way. */
export async function getOsmElement(ref) {
  const r = validRef(ref);
  return cacheValue(`osm:${r.type}:${r.id}`, 60 * 60 * 1000, async () => {
    const raw = await fetchJson(`https://api.openstreetmap.org/api/0.6/${r.type}/${r.id}${r.type === 'way' ? '/full' : ''}.json`);
    const element = (raw.elements || []).find(v => v.type === r.type && String(v.id) === r.id);
    if (!element) throw new Error('That OpenStreetMap object is no longer available.');
    const corners = r.type === 'way' ? raw.elements.filter(n => n.type === 'node' && okCoord(n.lat, n.lon)) : [];
    if (!corners.length) return element;
    const middle = values => (Math.min(...values) + Math.max(...values)) / 2;
    return { ...element, lat: middle(corners.map(n => n.lat)), lon: middle(corners.map(n => n.lon)) };
  });
}

export function commonsFileFromTags(tags = {}) {
  const raw = clean(tags.wikimedia_commons || tags.image || '', 500);
  let file = raw;
  if (/^https:\/\/commons\.wikimedia\.org\/wiki\//.test(raw)) {
    file = raw.slice(raw.indexOf('/wiki/') + 6);
    try { file = decodeURIComponent(file); } catch (_) { return null; }
  }
  if (!/^File:/i.test(file)) return null;
  if (/\u0000|\?|#/.test(file)) return null;
  return file.replace(/^File:/i, 'File:').replace(/_/g, ' ').slice(0, 250);
}

const stripHtml = text => clean(String(text || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'"), 300);
function licensedCommonsPhoto(page) {
  const info = page?.imageinfo?.[0];
  if (!info?.url || !/^https:\/\/upload\.wikimedia\.org\//.test(info.url)) return null;
  const meta = info.extmetadata || {};
  const license = stripHtml(meta.LicenseShortName?.value || '');
  if (!/^(CC BY(?:-SA)?(?: \d(?:\.\d)?)?|CC0(?: \d(?:\.\d)?)?|Public domain|PD(?:-|$))/i.test(license)) return null;
  return {
    url: info.thumburl || info.url, originalUrl: info.url, title: clean(page.title || '', 255),
    credit: stripHtml(meta.Artist?.value || meta.Credit?.value || 'Wikimedia Commons contributor'),
    license, licenseUrl: meta.LicenseUrl?.value?.startsWith('https://') ? meta.LicenseUrl.value : '',
    pageUrl: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
    source: 'Wikimedia Commons'
  };
}

async function getCommonsFile(file) {
  const uri = new URL('https://commons.wikimedia.org/w/api.php');
  uri.searchParams.set('action', 'query');
  uri.searchParams.set('prop', 'imageinfo');
  uri.searchParams.set('iiprop', 'url|extmetadata');
  uri.searchParams.set('iiurlwidth', '1000');
  uri.searchParams.set('titles', file);
  uri.searchParams.set('format', 'json');
  const raw = await cacheValue(`commons:${file}`, 30 * 60 * 1000, () => fetchJson(uri.toString(), 10000));
  return Object.values(raw.query?.pages || {}).map(licensedCommonsPhoto).find(Boolean) || null;
}

// Some exact OSM features point to a Wikidata item rather than carrying
// wikimedia_commons=File:* directly. P18 is a photo of that item, not an
// arbitrary name-search result, but the file's reuse license must still be
// checked through the Wikimedia Commons imageinfo endpoint.
async function getWikidataLinkedMedia(id) {
  if (!/^Q[1-9]\d{0,11}$/.test(String(id || ''))) return null;
  return cacheValue(`wikidata:${id}`, 60 * 60 * 1000, async () => {
    const url = new URL('https://www.wikidata.org/w/api.php');
    url.searchParams.set('action', 'wbgetentities');
    url.searchParams.set('ids', id);
    url.searchParams.set('props', 'claims|descriptions');
    url.searchParams.set('languages', 'en|fr|ar');
    url.searchParams.set('format', 'json');
    const raw = await fetchJson(url.toString(), 9000);
    const entity = raw.entities?.[id];
    if (!entity || entity.missing !== undefined) return null;
    const imageName = entity.claims?.P18?.map(v => v?.mainsnak?.datavalue?.value)
      .find(value => typeof value === 'string' && value.trim().length > 0);
    const file = imageName ? commonsFileFromTags({ wikimedia_commons: `File:${imageName}` }) : null;
    const description = clean(entity.descriptions?.en?.value || entity.descriptions?.fr?.value ||
      entity.descriptions?.ar?.value || '', 400);
    return { file, description };
  });
}

export async function getPlaceDetails(ref, fallback = {}) {
  const r = validRef(ref);
  const element = await getOsmElement(r);
  const t = element.tags || {};
  const center = okCoord(element.lat, element.lon) ? { lat: element.lat, lng: element.lon } : null;

  // OSM POIs vary widely in completeness. Return only fields on the selected
  // OSM object (or the link's confirmed Wikidata item), never guessed listing
  // details, arbitrary Google photos or unverified Commons search results.
  const street = clean([t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), 170);
  const constructedAddress = [street, t['addr:suburb'], t['addr:city'], t['addr:postcode'],
    t['addr:country']].filter(Boolean).join(', ');
  const address = clean(t['addr:full'] || constructedAddress || fallback.address || '', 400);
  const wikidataId = /^Q[1-9]\d{0,11}$/.test(String(t.wikidata || '')) ? String(t.wikidata) : '';
  let linkedData = null;
  if (wikidataId) {
    try { linkedData = await getWikidataLinkedMedia(wikidataId); }
    catch (_) { /* optional Wikidata lookup cannot suppress OSM details */ }
  }

  let photo = null;
  let photoSource = 'no-licensed-photo';
  const commonsFile = commonsFileFromTags(t);
  if (commonsFile) {
    try { photo = await getCommonsFile(commonsFile); } catch (_) { /* continue to another verified source */ }
    if (photo) photoSource = 'osm-commons-tag';
  }
  if (!photo && linkedData?.file) {
    try { photo = await getCommonsFile(linkedData.file); } catch (_) { /* optional photo remains missing */ }
    if (photo) photoSource = 'wikidata-p18';
  }

  const candidateWebsite = t.website || t['contact:website'] || '';
  const website = /^https?:\/\//.test(candidateWebsite) ? candidateWebsite.slice(0, 400) : null;
  const osmDescription = clean(t.description || t['description:en'] || '', 550);
  const description = osmDescription || clean(linkedData?.description || '', 400);
  return {
    title: clean(t.name || t['name:en'] || fallback.title || 'Unnamed place'),
    address,
    lat: center?.lat ?? fallback.lat,
    lng: center?.lng ?? fallback.lng,
    kind: clean(t.tourism || t.amenity || t.leisure || t.historic || t.shop || fallback.kind || 'place'),
    description,
    descriptionSource: osmDescription ? 'OpenStreetMap' : (description ? 'Wikidata' : ''),
    phone: clean(t.phone || t['contact:phone'] || '', 110),
    website,
    openingHours: clean(t.opening_hours || '', 220),
    cuisine: clean(t.cuisine || '', 200),
    wheelchair: clean(t.wheelchair || '', 60),
    outdoorSeating: clean(t.outdoor_seating || '', 60),
    wikipedia: clean(t.wikipedia || '', 200),
    wikidata: wikidataId,
    photo,
    photoSource,
    approximateCenter: r.type === 'way',
    osmRef: r,
    osmUrl: `https://www.openstreetmap.org/${r.type}/${r.id}`,
    attribution: '© OpenStreetMap contributors (ODbL)'
  };
}

export async function searchCommonsImages(query) {
  const q = clean(query, 160);
  if (q.length < 3) throw new Error('Enter a place name to search for photos.');
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrsearch', `${q} filetype:bitmap`);
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrlimit', '9');
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|extmetadata');
  url.searchParams.set('iiurlwidth', '600');
  url.searchParams.set('format', 'json');
  const raw = await cacheValue(`photo-search:${normalized(q)}`, 20 * 60 * 1000, () => fetchJson(url.toString(), 10000));
  return Object.values(raw.query?.pages || {}).map(licensedCommonsPhoto).filter(Boolean).slice(0, 6);
}
