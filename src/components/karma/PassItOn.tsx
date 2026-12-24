import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KARMA_PER_VISIT, KarmaError, sendKarma } from '../../domains/d03_vibe_orbit';

const SETTING = 'vq_karma_pass_on';
export const passOnAllowed = () => localStorage.getItem(SETTING) !== 'off';

/** Asked once after receiving Vibes. Doing nothing is a fine answer. */
export function PassItOn({ placeId, earned, onDone }: { placeId: string; earned: number; onDone: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<'ask' | 'busy' | 'sent'>('ask');
  const [error, setError] = useState<KarmaError | null>(null);
  const key = useRef(crypto.randomUUID());

  const pass = async () => {
    setState('busy');
    setError(null);
    const result = await sendKarma(placeId, KARMA_PER_VISIT, key.current);
    if (result.success) setState('sent');
    else {
      setState('ask');
      setError(result.error);
    }
  };

  return (
    <div className="space-y-2">
      <p className="text-sm font-bold">{t('karma.got', { amount: earned })}</p>
      {state === 'sent' ? (
        <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">{t('karma.sent')}</p>
      ) : (
        earned >= KARMA_PER_VISIT && (
          <button type="button" disabled={state === 'busy'} onClick={() => void pass()} className="min-h-11 px-4 rounded-xl bg-[#0866FF] text-white text-sm font-bold disabled:opacity-50 cursor-pointer">
            {t('karma.passOn', { amount: KARMA_PER_VISIT })}
          </button>
        )
      )}
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{t(`karma.errors.${error}`)}</p>}
      <div className="flex justify-center gap-5">
        <button type="button" onClick={onDone} className="min-h-11 text-sm font-bold cursor-pointer">{t('karma.done')}</button>
        {state !== 'sent' && (
          <button type="button" onClick={() => { localStorage.setItem(SETTING, 'off'); onDone(); }} className="min-h-11 text-xs text-[#65676B] dark:text-neutral-400 underline cursor-pointer">
            {t('karma.dontAsk')}
          </button>
        )}
      </div>
    </div>
  );
}
