/** Small text and coordinate checks shared by the place modules. */
export const clean = (text, max = 250) => String(text || '').trim().replace(/\s+/g, ' ').slice(0, max);
export const normalized = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const okCoord = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
export function decodeEntities(input) {
  return String(input || '').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
}
export function usefulTitle(raw) {
  const title = clean(decodeEntities(raw).replace(/\s*[-|·]\s*(?:Google Maps|Google Search|Google|Tripadvisor|Yelp)\s*$/i, ''), 170);
  if (title.length < 3 || title.length > 160 || /^(?:Google|Google Maps|Google Search|Share|Search|Before you continue(?: to Google)?|Avant de continuer|Error|404|Knowledge Graph|Untitled)$/i.test(title)) return '';
  if (/^(?:https?:\/\/|[A-Za-z0-9_-]{14,})$/.test(title)) return '';
  if (/^(?:Google Maps|Google Search|share\.google)\s*[:|-]/i.test(title)) return '';
  // The title of an error, sign-in or robot-check page is not a place.
  if (/dynamic link|\bnot found\b|\bintrouvable\b|^(?:sign in|log ?in|access denied|forbidden|just a moment|attention required|too many requests|bad request|sorry\b)/i.test(title)) return '';
  return title;
}
