import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Star } from 'lucide-react';
import { fetchMyPlaceRating, ratePlace, type PlaceRating } from '../../domains/d05_places';
import { askForAccount } from '../../domains/d01_auth';

/** Five stars to tap. One rating per person; tapping again changes it. */
export function RatePlace({ placeId, userId, onRated }: { placeId: string; userId?: string; onRated: (rating: PlaceRating) => void }) {
  const { t } = useTranslation();
  const [mine, setMine] = useState<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');

  useEffect(() => {
    let cancelled = false;
    setMine(null);
    if (userId) void fetchMyPlaceRating(placeId).then(stars => { if (!cancelled) setMine(stars); });
    return () => { cancelled = true; };
  }, [placeId, userId]);

  const rate = async (stars: number) => {
    if (!userId) return askForAccount();
    setStatus('saving');
    const result = await ratePlace(placeId, stars);
    setStatus(result ? 'saved' : 'failed');
    if (!result) return;
    setMine(stars);
    onRated(result);
  };

  return (
    <div className="flex items-center flex-wrap gap-x-2">
      <span className="text-xs font-semibold text-[#262626] dark:text-neutral-300">{t(mine ? 'placeRating.yours' : 'placeRating.rate')}</span>
      <div className="flex" role="group" aria-label={t('placeRating.rate')}>
        {[1, 2, 3, 4, 5].map(stars => (
          <button key={stars} type="button" disabled={status === 'saving'} onClick={() => void rate(stars)}
            aria-label={t('placeRating.stars', { count: stars })} aria-pressed={mine === stars}
            className="w-11 h-11 flex items-center justify-center cursor-pointer disabled:opacity-50">
            <Star className={`w-5 h-5 ${mine && stars <= mine ? 'fill-amber-400 text-amber-500' : 'text-[#65676B] dark:text-neutral-400'}`} />
          </button>
        ))}
      </div>
      <span role="status" className="text-xs text-[#65676B] dark:text-neutral-400">
        {status === 'saved' && t('placeRating.saved')}
        {status === 'failed' && t('placeRating.failed')}
      </span>
    </div>
  );
}
