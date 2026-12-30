import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchConfirmedDates, publishFreshnessRead, statusNearby } from '../../domains/d05_places';
import { askForAccount } from '../../domains/d01_auth';
import { PLACE_REPORT_REASONS, PlaceReportReason, reportContent, SafetyError } from '../../domains/d21_safety';
import type { VibePlace } from '../../domains/d05_places';
import { useUser } from '../../contexts/UserContext';

function ago(date: string, language: string): string {
  const days = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 86_400_000));
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  if (days < 30) return format.format(-days, 'day');
  return days < 365 ? format.format(-Math.floor(days / 30), 'month') : format.format(-Math.floor(days / 365), 'year');
}

/** One line: open or closed (only when the hours are known) and when someone last confirmed the place. */
export function FreshnessLine({ place }: { place: VibePlace }) {
  const { t, i18n } = useTranslation();
  const status = statusNearby(place);

  return (
    <p className="flex flex-wrap items-center gap-x-2 text-xs text-[#65676B] dark:text-neutral-400">
      {status ? (
        <span className={`font-bold ${status.open ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
          {status.open ? (status.until ? t('freshness.openUntil', { time: status.until }) : t('freshness.open')) : t('freshness.closed')}
        </span>
      ) : <span>{t('freshness.hoursUnavailable')}</span>}
      {place.confirmed_at !== undefined ? (
        <span>{place.confirmed_at ? t('freshness.confirmed', { when: ago(place.confirmed_at, i18n.language) }) : t('freshness.unconfirmed')}</span>
      ) : <span>{t('freshness.confirmationUnavailable')}</span>}
      {place.reported_at && <span className="text-amber-700 dark:text-amber-300">{t('freshness.changeReported', { when: ago(place.reported_at, i18n.language) })}</span>}
    </p>
  );
}

/** Freshness on the place page, with the hours as written and a one-tap "this is wrong". */
export function PlaceFreshness({ place, refreshVersion = 0 }: { place: VibePlace; refreshVersion?: number }) {
  const { t } = useTranslation();
  const { user } = useUser();
  const [dates, setDates] = useState({ confirmed_at: place.confirmed_at, reported_at: place.reported_at });
  const [step, setStep] = useState<'closed' | 'choosing' | 'sending' | 'sent'>('closed');
  const [error, setError] = useState<SafetyError | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void fetchConfirmedDates([place.id], controller.signal).then(result => {
      if (controller.signal.aborted) return;
      const row = result?.get(place.id);
      if (!row) { setDates({ confirmed_at: undefined, reported_at: undefined }); return; }
      setDates(row);
      publishFreshnessRead(place.id, row);
    }).catch(() => {
      if (!controller.signal.aborted) setDates({ confirmed_at: undefined, reported_at: undefined });
    });
    return () => controller.abort();
  }, [place.id, refreshVersion]);

  const send = async (reason: PlaceReportReason) => {
    if (!user) return askForAccount();
    setStep('sending');
    setError(null);
    const result = await reportContent({ type: 'place', id: place.id }, reason, '');
    if (result.success) setStep('sent');
    else {
      setStep('choosing');
      if (result.error === 'signIn') askForAccount();
      else setError(result.error);
    }
  };

  return (
    <div className="space-y-1">
      <FreshnessLine place={{ ...place, ...dates }} />
      {place.opening_hours && <p className="text-xs text-[#65676B] dark:text-neutral-400 break-words"><bdi dir="ltr">{place.opening_hours}</bdi></p>}
      {step === 'closed' && (
        <button type="button" onClick={() => setStep('choosing')} className="min-h-11 text-xs font-bold text-[#075CE5] dark:text-blue-400 cursor-pointer">
          {t('freshness.wrong')}
        </button>
      )}
      {(step === 'choosing' || step === 'sending') && (
        <div role="group" aria-label={t('freshness.wrong')} className="flex flex-wrap gap-x-4">
          {PLACE_REPORT_REASONS.map(reason => (
            <button key={reason} type="button" disabled={step === 'sending'} onClick={() => void send(reason)}
              className="min-h-11 text-xs font-semibold underline underline-offset-4 disabled:opacity-50 cursor-pointer">
              {t(`freshness.reasons.${reason}`)}
            </button>
          ))}
        </div>
      )}
      {step === 'sent' && <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{t('freshness.sent')}</p>}
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{t(`safety.errors.${error}`)}</p>}
    </div>
  );
}
