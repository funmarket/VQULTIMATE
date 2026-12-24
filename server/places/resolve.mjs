/** From a pasted link or a typed name to a place the person can confirm. Nothing is published here. */
import { clean } from './text.mjs';
import { parsePlaceInput } from './links.mjs';
import { readShortLink } from './shortLinks.mjs';
import { searchPlaces } from './search.mjs';
import { getPlaceDetails } from './details.mjs';

export async function resolvePlaceInput(input, hint = '') {
  let place = parsePlaceInput(input);
  let resolvedUrl = place.sourceUrl;
  const link = place.sourceUrl;
  // A short link is opened for its name and pin. When the name was copied with it, only the pin is still needed.
  if (link && (place.short || !(place.title || place.osmRef || place.pastedLabel || place.coordinates))) {
    const found = await readShortLink(link, { askReaders: !place.pastedLabel });
    resolvedUrl = found.resolvedUrl || link;
    place = { ...place, title: found.title, address: found.address, osmRef: found.osmRef, coordinates: found.coordinates || place.coordinates };
  }
  const area = clean(hint, 100);
  const answer = { sourceUrl: link, resolvedUrl, query: place.title, hint: area, candidates: [], needsName: false, linkPlace: null };

  if (place.osmRef) {
    const details = await getPlaceDetails(place.osmRef);
    return { ...answer, query: details.title, directPlace: details, candidates: [details],
      notice: 'This link points at one exact place. Check its details before publishing.' };
  }

  const title = place.title || place.pastedLabel || '';
  if (!title) {
    const pin = place.coordinates && place.coordinates.source !== 'camera-only' ? place.coordinates : null;
    return { ...answer, query: '', needsName: true, linkPlace: pin ? { title: '', address: '', lat: pin.lat, lng: pin.lng } : null,
      notice: pin ? 'The link gives a position but no name. The pin is set; type the name of the place.'
        : 'This link hides the name of the place. Type its name and city.' };
  }

  // The link itself names the place and holds its pin: that is the answer, a map match only adds detail.
  const exact = link && place.coordinates && place.coordinates.source !== 'camera-only' ? place.coordinates : null;
  const linkPlace = exact ? { title, address: place.address, lat: exact.lat, lng: exact.lng } : null;
  let candidates = [];
  try { candidates = await searchPlaces({ title, address: place.address, area, coordinates: place.coordinates }); }
  catch (error) { if (!linkPlace) throw error; }
  return { ...answer, query: title, candidates, linkPlace,
    notice: linkPlace ? 'Name and pin come from your link. Check them before publishing.'
      : candidates.length ? 'Choose the right place. Similar names can be different places.'
        : 'No match found. Add the city, try another spelling, or place the pin yourself.' };
}
