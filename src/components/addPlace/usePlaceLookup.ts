import { useRef, useState } from 'react';
import { categoryForKind, readOsmPlaceDetails, resolvePlaceLink, searchLicensedPlacePhotos } from '../../domains/d05_places';
import type { LicensedPhoto, OSMCandidate, OSMDetails } from '../../domains/d05_places';
import type { PlaceDraft } from './placeDraft';

export type LookupState = 'idle' | 'reading' | 'needsName' | 'pinOnly' | 'fromLink' | 'choose' | 'chosen' | 'none' | 'failed';
export const candidateKey = (candidate: OSMCandidate) => `${candidate.osmRef.type}/${candidate.osmRef.id}`;

/** Reads a link or name and fills the draft. Only the newest request may change anything. */
export function usePlaceLookup(clear: () => void, fill: (found: Partial<PlaceDraft>, pin: { lat: number; lng: number }) => void) {
  const [state, setState] = useState<LookupState>('idle');
  const [candidates, setCandidates] = useState<OSMCandidate[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [photos, setPhotos] = useState<LicensedPhoto[]>([]);
  const [photo, setPhoto] = useState<LicensedPhoto | null>(null);
  const [photoSearch, setPhotoSearch] = useState<'idle' | 'busy' | 'none'>('idle');
  const latest = useRef(0);
  const chosenName = useRef('');

  const reset = () => {
    latest.current += 1;
    setState('idle'); setCandidates([]); setChosen(null); setLoading(null); setPhotos([]); setPhoto(null); setPhotoSearch('idle');
  };

  // Suggestions only: a photo found by name is never taken as a photo of this place.
  const findPhotos = async (area = '') => {
    const request = latest.current;
    setPhotoSearch('busy');
    const found = await searchLicensedPlacePhotos(`${chosenName.current} ${area}`.trim()).then(result => result.photos || []).catch(() => []);
    if (latest.current !== request) return;
    setPhotos(found);
    setPhotoSearch(found.length ? 'idle' : 'none');
  };

  const adopt = (candidate: OSMCandidate, details: OSMDetails) => {
    const pin = Number.isFinite(details.lat) && Number.isFinite(details.lng) ? details : candidate;
    if (!Number.isFinite(pin.lat) || !Number.isFinite(pin.lng)) { setState('failed'); return; }
    const name = details.title || candidate.title;
    fill({
      name, category: categoryForKind(details.kind || candidate.kind, name), address: details.address || candidate.address || '',
      phone: details.phone || '', hours: details.openingHours || '', note: details.description || '',
    }, { lat: pin.lat, lng: pin.lng });
    setChosen(candidateKey(candidate));
    setState('chosen');
    setPhoto(details.photo ?? null);
    setPhotos([]);
    chosenName.current = name;
    if (!details.photo) void findPhotos();
  };

  const read = async (input: string, area: string, name: string) => {
    if (!input.trim()) return;
    reset();
    clear(); // a new link is a new place: nothing of the last one may stay in the form
    const request = latest.current;
    setState('reading');
    try {
      const result = await resolvePlaceLink(input.trim(), area.trim(), name.trim());
      if (latest.current !== request) return;
      setCandidates(result.candidates || []);
      if (result.directPlace) { adopt(result.candidates[0], result.directPlace); return; }
      if (result.linkPlace) {
        const { title, address, lat, lng } = result.linkPlace;
        fill({ name: title, address, category: categoryForKind(result.candidates[0]?.kind ?? '', title) }, { lat, lng });
      }
      setState(result.needsName ? (result.linkPlace ? 'pinOnly' : 'needsName') : result.linkPlace ? 'fromLink' : result.candidates.length ? 'choose' : 'none');
    } catch {
      if (latest.current === request) setState('failed');
    }
  };

  const choose = async (candidate: OSMCandidate) => {
    const request = ++latest.current;
    setLoading(candidateKey(candidate));
    try {
      const details = await readOsmPlaceDetails(candidate.osmRef, candidate);
      if (latest.current === request) adopt(candidate, details);
    } catch {
      if (latest.current === request) setState('failed');
    } finally {
      if (latest.current === request) setLoading(null);
    }
  };

  return { state, candidates, chosen, loading, photos, photo, setPhoto, photoSearch, findPhotos, read, choose, reset };
}
