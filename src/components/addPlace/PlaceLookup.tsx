import { useState } from 'react';
import { Link as LinkIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FIELD, LABEL, TEXT_ACTION } from './placeDraft';
import { candidateKey, usePlaceLookup } from './usePlaceLookup';

const looksLikeLink = (text: string) => /https?:\/\/\S+|^(?:maps\.app\.goo\.gl|share\.google|goo\.gl)\/\S+/i.test(text);

/** Paste a link or type a name. A pasted link is read at once. */
export function PlaceLookup({ lookup }: { lookup: ReturnType<typeof usePlaceLookup> }) {
  const { t } = useTranslation();
  const [input, setInput] = useState('');
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const { state, candidates, chosen, loading, photos, photo, photoSearch } = lookup;
  const reading = state === 'reading';
  // A match of another kind needs a second tap, so it is never adopted by accident.
  const [confirm, setConfirm] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <form onSubmit={event => { event.preventDefault(); void lookup.read(input, area, name); }} className="space-y-3">
        <div className="flex items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <LinkIcon aria-hidden className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#65676B] dark:text-neutral-400" />
            <input type="text" enterKeyHint="search" autoComplete="off" value={input} aria-label={t('addPlace.linkLabel')} placeholder={t('addPlace.linkLabel')}
              onChange={event => { setInput(event.target.value); if (state !== 'idle') { lookup.reset(); setName(''); setArea(''); } }}
              onPaste={event => {
                const text = event.clipboardData.getData('text').trim();
                if (!looksLikeLink(text)) return;
                event.preventDefault();
                setInput(text); setName(''); setArea('');
                void lookup.read(text, '', '');
              }}
              className={`${FIELD} ps-9`} />
          </div>
          <button type="submit" disabled={reading || !input.trim()} className={TEXT_ACTION}>{t('addPlace.find')}</button>
        </div>
        {input.trim() && !reading && (
          <div className="grid grid-cols-2 gap-3">
            {looksLikeLink(input) && <label className={LABEL}>{t('addPlace.nameHint')}
              <input type="text" value={name} enterKeyHint="search" onChange={event => setName(event.target.value)} className={FIELD} /></label>}
            <label className={LABEL}>{t('addPlace.city')}
              <input type="text" value={area} enterKeyHint="search" onChange={event => setArea(event.target.value)} className={FIELD} /></label>
          </div>
        )}
      </form>

      {state !== 'idle' && (
        <p role={state === 'failed' ? 'alert' : 'status'} className={`text-xs ${state === 'failed' ? 'text-red-600 dark:text-red-400' : 'text-[#65676B] dark:text-neutral-300'}`}>{t(`addPlace.state.${state}`)}</p>
      )}

      {candidates.length > 0 && (
        <ul aria-label={t('addPlace.matches')} className="divide-y divide-[#E4E6EB] dark:divide-neutral-800">
          {candidates.map(candidate => {
            const key = candidateKey(candidate);
            return (
              <li key={key}>
                <button type="button" aria-pressed={chosen === key} disabled={loading !== null} onClick={() => {
                  if (candidate.matchWarning && confirm !== key) { setConfirm(key); return; }
                  setConfirm(null); void lookup.choose(candidate);
                }}
                  className={`w-full min-h-11 py-2 ps-3 border-s-2 text-start cursor-pointer disabled:opacity-60 ${chosen === key ? 'border-[#0866FF] dark:border-blue-400' : 'border-transparent'}`}>
                  <span className="block text-sm font-bold text-[#050505] dark:text-white">{candidate.title}</span>
                  <span className="block text-xs text-[#65676B] dark:text-neutral-400">{candidate.kind.replace(/_/g, ' ')} · {candidate.address}</span>
                  {candidate.matchWarning && <span className="block text-xs text-amber-700 dark:text-amber-300">{t(confirm === key ? 'addPlace.confirmKind' : 'addPlace.otherKind')}</span>}
                </button>
                <a href={candidate.osmUrl} target="_blank" rel="noopener noreferrer" className={`${TEXT_ACTION} inline-flex items-center ps-3 text-xs underline`}>{t('addPlace.inspect')}</a>
              </li>
            );
          })}
        </ul>
      )}

      {chosen && (
        <button type="button" disabled={photoSearch === 'busy'} onClick={() => void lookup.findPhotos(area)} className={`${TEXT_ACTION} block`}>
          {t(photoSearch === 'busy' ? 'addPlace.photoSearching' : 'addPlace.photoFind')}
        </button>
      )}
      {photoSearch === 'none' && <p role="status" className="text-xs text-[#65676B] dark:text-neutral-300">{t('addPlace.photoNone')}</p>}
      {photo && (
        <figure className="space-y-1 text-xs text-[#65676B] dark:text-neutral-300">
          <img src={photo.url} alt={photo.title || ''} className="w-full h-28 object-cover rounded-lg" />
          <figcaption>{t('addPlace.photoPreview')} <a href={photo.pageUrl} target="_blank" rel="noopener noreferrer" className="underline">{photo.credit} · {photo.license}</a></figcaption>
        </figure>
      )}
      {photos.length > 0 && (
        <details className="text-xs text-[#65676B] dark:text-neutral-300">
          <summary className="min-h-11 flex items-center font-bold cursor-pointer">{t('addPlace.photoIdeas')}</summary>
          <div className="grid grid-cols-3 gap-2">
            {photos.map(item => (
              <div key={item.pageUrl}>
                <button type="button" onClick={() => lookup.setPhoto(item)} aria-label={item.title || item.credit} className="w-full cursor-pointer">
                  <img src={item.url} alt="" className="w-full h-20 object-cover rounded-lg" loading="lazy" />
                </button>
                <a href={item.pageUrl} target="_blank" rel="noopener noreferrer" className="block min-h-11 py-1 underline break-words">{item.credit} · {item.license}</a>
              </div>
            ))}
          </div>
        </details>
      )}
      {(candidates.length > 0 || chosen) && <p className="text-xs text-[#65676B] dark:text-neutral-400">© OpenStreetMap</p>}
    </div>
  );
}
