import React from 'react';
import { Crosshair } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FRESHNESS } from '../../lib/features';
import type { VibeCategory } from '../../domains/d05_places';
import { FIELD, LABEL, PlaceDraft, TEXT_ACTION, pinOf, tabClass } from './placeDraft';
import { PlacePhotoField } from './PlacePhotoField';

const CATEGORIES: VibeCategory[] = ['Food', 'Culture', 'Art', 'Night Owl', 'Spots'];

interface PlaceFormProps {
  draft: PlaceDraft;
  onChange: (change: Partial<PlaceDraft>) => void;
  onLocate: () => void;
  onPhotoBusy: (busy: boolean) => void;
  signedIn: boolean;
  busy: boolean;
  error: string | null;
  onSubmit: (event: React.FormEvent) => void;
}

/** The details that will be published. */
export function PlaceForm({ draft, onChange, onLocate, onPhotoBusy, signedIn, busy, error, onSubmit }: PlaceFormProps) {
  const { t } = useTranslation();
  const field = (key: 'name' | 'address' | 'phone' | 'hours', extra: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    <input type="text" value={draft[key]} onChange={event => onChange({ [key]: event.target.value })} className={FIELD} {...extra} />;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <label className={LABEL}>{t('addPlace.name')}{field('name', { required: true, maxLength: 160 })}</label>

      <div role="radiogroup" aria-label={t('addPlace.category')} className="flex gap-4 overflow-x-auto scrollbar-none">
        {CATEGORIES.map(category => (
          <button key={category} type="button" role="radio" aria-checked={draft.category === category} onClick={() => onChange({ category })} className={tabClass(draft.category === category)}>
            {t(`addPlace.categories.${category}`)}
          </button>
        ))}
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="text-xs text-[#65676B] dark:text-neutral-300">{t(pinOf(draft.lat, draft.lng) ? 'addPlace.pinSet' : 'addPlace.pinMissing')}</p>
          <button type="button" onClick={onLocate} className={`${TEXT_ACTION} inline-flex items-center gap-1.5 shrink-0`}><Crosshair aria-hidden className="w-4 h-4" />{t('addPlace.here')}</button>
        </div>
        <details className="text-xs text-[#65676B] dark:text-neutral-400">
          <summary className="min-h-11 flex items-center font-bold cursor-pointer">{t('addPlace.coordinates')}</summary>
          <div className="grid grid-cols-2 gap-3">
            {(['lat', 'lng'] as const).map(key => (
              <label key={key} className={LABEL}>{t(`addPlace.${key}`)}
                <input type="text" inputMode="text" dir="ltr" value={draft[key]} onChange={event => onChange({ [key]: event.target.value })} className={FIELD} />
              </label>
            ))}
          </div>
        </details>
      </div>

      <label className={LABEL}>{t('addPlace.address')}{field('address', { maxLength: 300 })}</label>
      <label className={LABEL}>{t('addPlace.phone')}{field('phone', { type: 'tel', dir: 'ltr', maxLength: 110 })}</label>
      {FRESHNESS && (
        <label className={LABEL}>{t('freshness.hoursLabel')}{field('hours', { dir: 'ltr', maxLength: 220 })}
          <span className="block font-normal">{t('freshness.hoursHint')}</span>
        </label>
      )}
      <label className={LABEL}>{t('addPlace.note')}
        <textarea rows={2} maxLength={600} value={draft.note} onChange={event => onChange({ note: event.target.value })} className={`${FIELD} h-auto py-2.5 resize-none`} />
      </label>
      <PlacePhotoField signedIn={signedIn} value={draft.imageUrl} onChange={imageUrl => onChange({ imageUrl })} onBusy={onPhotoBusy} />

      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      <button type="submit" disabled={busy} className="w-full min-h-11 rounded-xl bg-[#0866FF] text-white text-sm font-bold disabled:opacity-50 cursor-pointer">
        {t(busy ? 'addPlace.publishing' : 'addPlace.publish')}
      </button>
    </form>
  );
}
