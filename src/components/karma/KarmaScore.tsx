import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchMyKarma } from '../../domains/d03_vibe_orbit';

/** Your own score in the Purse. Nobody else sees it. Shown before the balance loads, so returns are included. */
export function KarmaScore({ onLoaded }: { onLoaded?: () => void }) {
  const { t } = useTranslation();
  const [karma, setKarma] = useState<{ score: number; waiting: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetchMyKarma().then(value => {
      if (cancelled || !value) return;
      setKarma(value);
      onLoaded?.();
    });
    return () => { cancelled = true; };
  }, []);
  if (!karma) return null;
  return (
    <section aria-label={t('karma.title')} className="flex items-baseline justify-between gap-3 border-b border-[#E4E6EB] dark:border-neutral-800 pb-3">
      <div>
        <h3 className="text-sm font-bold">{t('karma.title')}</h3>
        <p className="text-xs text-[#65676B] dark:text-neutral-400">{t('karma.scoreHint')}{karma.waiting > 0 && ` ${t('karma.stillWaiting', { amount: karma.waiting })}`}</p>
      </div>
      <p className="text-2xl font-black tabular-nums">{karma.score}</p>
    </section>
  );
}
