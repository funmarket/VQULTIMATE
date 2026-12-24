import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchPlaceKarma } from '../../domains/d03_vibe_orbit';
import { askForAccount } from '../../domains/d01_auth';
import { useUser } from '../../contexts/UserContext';
import { SendKarma } from './SendKarma';

/** The Karma bar on a place, with "I'm here" (the usual check-in) and "Send Karma". `version` reloads it. */
export function PlaceKarma({ placeId, onHere, version }: { placeId: string; onHere: () => void; version: number }) {
  const { t } = useTranslation();
  const { user } = useUser();
  const [karma, setKarma] = useState<{ waiting: number; given: number } | null>(null);
  const [step, setStep] = useState<'closed' | 'send' | 'sent'>('closed');
  const load = useCallback(() => fetchPlaceKarma(placeId).then(value => { if (value) setKarma(value); }), [placeId]);
  useEffect(() => { void load(); }, [load, version]);

  return (
    <section aria-label={t('karma.title')} className="space-y-1">
      <p className="text-xs font-bold">
        {t('karma.title')}
        {karma && <span className="font-normal text-[#65676B] dark:text-neutral-400"> · {karma.waiting > 0 ? t('karma.waiting', { amount: karma.waiting }) : t('karma.none')}</span>}
      </p>
      {karma && karma.waiting > 0 && (
        <div role="progressbar" aria-valuenow={karma.waiting} aria-valuemin={0} aria-valuemax={karma.given} aria-label={t('karma.waiting', { amount: karma.waiting })}
          className="h-1.5 rounded-full overflow-hidden bg-[#E4E6EB] dark:bg-neutral-800">
          <div className="h-full bg-[#0866FF] dark:bg-blue-500" style={{ width: `${Math.min(100, (karma.waiting / karma.given) * 100)}%` }} />
        </div>
      )}
      <div className="flex gap-5">
        <button type="button" onClick={onHere} className="min-h-11 text-sm font-bold text-[#075CE5] dark:text-blue-400 cursor-pointer">{t('karma.here')}</button>
        <button type="button" aria-expanded={step === 'send'} onClick={() => (user ? setStep(step === 'send' ? 'closed' : 'send') : askForAccount())}
          className="min-h-11 text-sm font-bold text-[#075CE5] dark:text-blue-400 cursor-pointer">{t('karma.send')}</button>
      </div>
      {step === 'send' && <SendKarma placeId={placeId} onSent={() => { setStep('sent'); void load(); }} />}
      {step === 'sent' && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{t('karma.sent')}</p>}
    </section>
  );
}
