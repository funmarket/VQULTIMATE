import type { VibeCategory } from './types';

/** The app's category for an OpenStreetMap kind such as "cafe" or "museum". */
export function categoryForKind(value: string, title = ''): VibeCategory {
  const text = `${value || ''} ${title || ''}`.toLowerCase();
  if (/restaurant|cafe|café|barbecue|bakery|pizza|food|deli|bistro|\bpub\b|ice_cream/.test(text)) return 'Food';
  if (/nightclub|night club|lounge|\bbar\b|music_venue/.test(text)) return 'Night Owl';
  if (/gallery|\barts?\b|artwork|theatre|theater|cinema|sculpture/.test(text)) return 'Art';
  if (/museum|historic|heritage|palace|archaeolog|monument|memorial|castle|culture/.test(text)) return 'Culture';
  return 'Spots';
}
