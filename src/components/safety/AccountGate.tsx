import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { signOutUser } from '../../domains/d01_auth';
import { AGE_GATE } from '../../lib/features';
import { AccountStatus, SafetyError, confirmAdult, fetchAccountStatus } from '../../domains/d21_safety';
import { DeleteAccount } from './DeleteAccount';

/** Asks once for the birth date (only the confirmation is stored) and shows a suspension. */
export function AccountGate({ userId, onSignedOut }: { userId: string; onSignedOut: () => void }) {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [birthDate, setBirthDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SafetyError | null>(null);

  useEffect(() => {
    let active = true;
    setStatus(null);
    void fetchAccountStatus().then(next => { if (active) setStatus(next); }).catch(() => undefined);
    return () => { active = false; };
  }, [userId]);

  const confirm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!status || busy) return;
    setBusy(true);
    setError(null);
    const result = await confirmAdult(birthDate);
    setBusy(false);
    if (result.success === false) setError(result.error);
    else setStatus({ ...status, adult: true });
  };

  if (!status) return null;
  if (status.adult || !AGE_GATE) {
    if (!status.suspendedUntil) return null;
    const until = new Date(status.suspendedUntil);
    return (
      <p role="status" className="shrink-0 px-4 py-2 bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100 text-xs font-semibold">
        {Number.isNaN(until.getTime()) ? t('safety.suspendedForever') : t('safety.suspendedUntil', { date: until.toLocaleDateString(i18n.language) })}
      </p>
    );
  }
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="age-title" className="fixed inset-0 z-[65] bg-white dark:bg-neutral-950 text-[#050505] dark:text-white overflow-y-auto">
      <div className="max-w-md mx-auto min-h-full px-6 py-10 flex flex-col justify-center gap-6">
        <form onSubmit={confirm} className="space-y-4">
          <h2 id="age-title" className="text-xl font-black">{t('safety.age.title')}</h2>
          <p className="text-sm text-[#65676B] dark:text-neutral-300">{t('safety.age.hint')}</p>
          <label className="block space-y-1 text-sm font-semibold">
            <span>{t('safety.age.label')}</span>
            <input type="date" required value={birthDate} min="1900-01-01" onChange={event => setBirthDate(event.target.value)}
              className="block w-full h-12 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-transparent px-3 text-base font-normal dark:[color-scheme:dark]" />
          </label>
          {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t(`safety.errors.${error}`)}</p>}
          <button type="submit" disabled={busy || !birthDate} className="w-full h-12 rounded-xl bg-[#0866FF] text-white text-sm font-bold disabled:opacity-50 cursor-pointer">{t('safety.age.confirm')}</button>
          <button type="button" onClick={() => void signOutUser().then(onSignedOut).catch(() => setError('failed'))} className="w-full min-h-11 text-sm font-semibold cursor-pointer">{t('safety.age.signOut')}</button>
        </form>
        {error === 'under18' && <DeleteAccount onDeleted={onSignedOut} />}
      </div>
    </div>
  );
}
