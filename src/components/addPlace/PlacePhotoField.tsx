import { useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { uploadPlacePhoto } from '../../domains/d05_places';
import { askForAccount } from '../../domains/d01_auth';
import { FIELD, LABEL, TEXT_ACTION } from './placeDraft';

const MAX_BYTES = 5 * 1024 * 1024;

/** One optional photo: picked from the device and stored at once, or the address of an image. */
export function PlacePhotoField({ signedIn, value, onChange, onBusy }: { signedIn: boolean; value: string; onChange: (url: string) => void; onBusy: (busy: boolean) => void }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pick = async (file?: File) => {
    if (!file) return;
    setError('');
    if (file.size > MAX_BYTES) { setError(t('addPlace.photoTooBig')); return; }
    setBusy(true); onBusy(true);
    try { onChange(await uploadPlacePhoto(file)); } catch { setError(t('addPlace.photoFailed')); }
    setBusy(false); onBusy(false);
  };

  return (
    <div>
    <div className="flex items-center gap-3 flex-wrap">
      {/^https?:\/\/\S+$/.test(value) && <img src={value} alt={t('addPlace.photo')} className="w-16 h-16 object-cover rounded-xl" />}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={event => { void pick(event.target.files?.[0]); event.target.value = ''; }} />
      <button type="button" disabled={busy} onClick={() => value ? onChange('') : signedIn ? input.current?.click() : askForAccount()} className={`${TEXT_ACTION} inline-flex items-center gap-2`}>
        <Camera aria-hidden className="w-4 h-4" />{t(busy ? 'addPlace.photoBusy' : value ? 'addPlace.photoRemove' : 'addPlace.photoAdd')}
      </button>
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
    <details className="text-xs text-[#65676B] dark:text-neutral-400">
      <summary className="min-h-11 flex items-center font-bold cursor-pointer">{t('addPlace.photoLink')}</summary>
      <label className={LABEL}><span className="sr-only">{t('addPlace.photoLink')}</span>
        <input type="url" dir="ltr" placeholder="https://" value={value} onChange={event => onChange(event.target.value)} className={FIELD} /></label>
    </details>
    </div>
  );
}
