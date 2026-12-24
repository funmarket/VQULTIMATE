import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KarmaError, sendKarma } from '../../domains/d03_vibe_orbit';
import { askForAccount } from '../../domains/d01_auth';

const AMOUNTS = [10, 50, 100, 500];

/** Chooses an amount, shows where it goes, and sends it. */
export function SendKarma({ placeId, onSent }: { placeId: string; onSent: () => void }) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState(50);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<KarmaError | null>(null);
  // One key per gift: a retry after a lost answer cannot pay twice.
  const key = useRef(crypto.randomUUID());

  const send = async () => {
    setBusy(true);
    setError(null);
    const result = await sendKarma(placeId, amount, key.current);
    setBusy(false);
    if (result.success) {
      key.current = crypto.randomUUID();
      onSent();
    } else if (result.error === 'signIn') askForAccount();
    else setError(result.error);
  };

  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label={t('karma.amount')} className="flex gap-4">
        {AMOUNTS.map(value => (
          <button key={value} type="button" role="radio" aria-checked={amount === value}
            onClick={() => { setAmount(value); key.current = crypto.randomUUID(); }}
            className={`min-h-11 min-w-11 border-b-2 text-sm font-bold cursor-pointer ${amount === value ? 'border-[#0866FF] text-[#075CE5] dark:border-blue-400 dark:text-blue-400' : 'border-transparent text-[#65676B] dark:text-neutral-400'}`}>
            {value}
          </button>
        ))}
      </div>
      <p className="text-xs text-[#65676B] dark:text-neutral-400">{t('karma.split', { visitors: amount * 0.7, sharer: amount * 0.2, fee: amount * 0.1 })}</p>
      <button type="button" disabled={busy} onClick={() => void send()} className="min-h-11 px-4 rounded-xl bg-[#0866FF] text-white text-sm font-bold disabled:opacity-50 cursor-pointer">
        {t('karma.sendAmount', { amount })}
      </button>
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{t(`karma.errors.${error}`)}</p>}
    </div>
  );
}
