import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { VibePlace, publishPlace } from '../domains/d05_places';
import { UserProfile, askForAccount } from '../domains/d01_auth';
import { FRESHNESS } from '../lib/features';
import { EMPTY_DRAFT, PlaceDraft, pinOf, tabClass } from './addPlace/placeDraft';
import { PlaceForm } from './addPlace/PlaceForm';
import { PlaceLookup } from './addPlace/PlaceLookup';
import { usePlaceLookup } from './addPlace/usePlaceLookup';

type Pin = { lat: number; lng: number };
interface AddPlaceCardProps {
  initiallyOpen?: boolean;
  user: UserProfile | null;
  onPlaceAdded: (newPlace: VibePlace) => void;
  onToast: (msg: string) => void;
  draftCoords: Pin | null;
  onUpdateDraftCoords: (coords: Pin | null) => void;
  onFocusDraftCoords?: (coords: Pin) => void;
  onDraftModeChange?: (active: boolean) => void;
}

/** Add a place from a link or a name, or by putting a pin on the map. */
export function AddPlaceCard({ initiallyOpen = false, user, onPlaceAdded, onToast, draftCoords, onUpdateDraftCoords, onFocusDraftCoords, onDraftModeChange }: AddPlaceCardProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(initiallyOpen);
  const disclosureRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!initiallyOpen) return;
    // Wait until App has reset the newly mounted tab's scroll position.
    const frame = requestAnimationFrame(() => {
      disclosureRef.current?.scrollIntoView({ block: 'start' });
      disclosureRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [initiallyOpen]);
  const [way, setWay] = useState<'link' | 'pin'>('link');
  const [draft, setDraft] = useState<PlaceDraft>(EMPTY_DRAFT);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const foundNote = useRef('');

  const lookup = usePlaceLookup(() => { setDraft(EMPTY_DRAFT); onUpdateDraftCoords(null); foundNote.current = ''; }, (found, pin) => {
    // Choosing another match replaces a note that came with the last one, never one the person wrote.
    const replaced = foundNote.current;
    foundNote.current = found.note ?? '';
    setDraft(current => ({ ...current, ...found, note: current.note === replaced ? found.note ?? '' : current.note }));
    onUpdateDraftCoords(pin);
    onFocusDraftCoords?.(pin);
  });
  // The form follows the link: nothing to fill in until something was found.
  const showForm = way === 'pin' || lookup.state === 'fromLink' || lookup.state === 'pinOnly' || lookup.state === 'chosen' || pinOf(draft.lat, draft.lng) !== null;

  // The pin on the map can be moved whenever the form is visible.
  useEffect(() => { onDraftModeChange?.(open && showForm); }, [open, showForm, onDraftModeChange]);
  useEffect(() => {
    if (draftCoords) setDraft(current => ({ ...current, lat: draftCoords.lat.toFixed(6), lng: draftCoords.lng.toFixed(6) }));
  }, [draftCoords]);

  const change = (next: Partial<PlaceDraft>) => {
    setDraft(current => ({ ...current, ...next }));
    if ('lat' in next || 'lng' in next) {
      const pin = pinOf(next.lat ?? draft.lat, next.lng ?? draft.lng);
      // Typed numbers move the map pin once they are finished, not while a digit is being typed.
      if (pin && /\.\d{4,}$/.test((next.lat ?? next.lng)!)) onUpdateDraftCoords(pin);
    }
  };

  const locate = () => {
    if (!navigator.geolocation) { setError(t('addPlace.errors.location')); return; }
    setError(null);
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const pin = { lat: coords.latitude, lng: coords.longitude };
      onUpdateDraftCoords(pin);
      onFocusDraftCoords?.(pin);
    }, () => setError(t('addPlace.errors.location')), { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  };

  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) { askForAccount(); return; }
    const pin = pinOf(draft.lat, draft.lng);
    if (!draft.name.trim() || !pin) { setError(t(pin ? 'addPlace.errors.name' : 'addPlace.errors.pin')); return; }
    setBusy(true);
    setError(null);
    try {
      const placePayload = {
        name: draft.name.trim(),
        category: draft.category,
        description: draft.note.trim(),
        image_url: draft.imageUrl.trim() || null,
        lat: pin.lat,
        lng: pin.lng,
        created_by: user.id,
        address: draft.address.trim(),
        phone: draft.phone.trim() || undefined,
        ...(FRESHNESS && draft.hours.trim() ? { opening_hours: draft.hours.trim() } : {}),
      };
      const published = await publishPlace(placePayload);
      onPlaceAdded(published);
      onToast(t('addPlace.published', { name: published.title }));
      setDraft(EMPTY_DRAFT);
      lookup.reset();
      setOpen(false);
    } catch {
      setError(t('addPlace.errors.publish'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800">
      <button ref={disclosureRef} type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="w-full min-h-14 px-4 py-3 flex items-center gap-3 text-start cursor-pointer">
        <Plus aria-hidden className="w-5 h-5 shrink-0 text-[#075CE5] dark:text-blue-400" />
        <span className="flex-1 min-w-0">
          <span className="block text-base font-black text-[#050505] dark:text-white">{t('addPlace.title')}</span>
          <span className="block text-xs text-[#65676B] dark:text-neutral-400">{t('addPlace.hint')}</span>
        </span>
        <ChevronDown aria-hidden className={`w-5 h-5 shrink-0 text-[#65676B] dark:text-neutral-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-4">
          <div role="tablist" aria-label={t('addPlace.title')} className="flex gap-6 border-b border-[#E4E6EB] dark:border-neutral-800">
            {(['link', 'pin'] as const).map(value => (
              <button key={value} type="button" role="tab" aria-selected={way === value} onClick={() => setWay(value)} className={tabClass(way === value)}>{t(`addPlace.ways.${value}`)}</button>
            ))}
          </div>
          {way === 'link' && <PlaceLookup lookup={lookup} />}
          {showForm && <PlaceForm draft={draft} onChange={change} onLocate={locate} onPhotoBusy={setPhotoBusy} signedIn={Boolean(user)}
            busy={busy || photoBusy} error={error} onSubmit={publish} />}
        </div>
      )}
    </section>
  );
}

