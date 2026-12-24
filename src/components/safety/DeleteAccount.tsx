import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { signOutUser } from '../../domains/d01_auth';
import { SafetyError, deleteMyAccount } from '../../domains/d21_safety';

export function DeleteAccount({ onDeleted }: { onDeleted: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SafetyError | null>(null);
  const word = t('safety.delete.word');

  const remove = async () => {
    setBusy(true);
    setError(null);
    const result = await deleteMyAccount();
    if (result.success === false) {
      setBusy(false);
      setError(result.error);
      return;
    }
    // The login no longer exists, so signing out only clears this device.
    await signOutUser().catch(() => undefined);
    onDeleted();
  };

  if (!open) {
    return <button type="button" onClick={() => setOpen(true)} className="min-h-11 text-sm font-semibold text-red-600 dark:text-red-400 cursor-pointer">{t('safety.delete.title')}</button>;
  }
  return (
    <div className="space-y-3 text-sm">
      <h3 className="font-bold">{t('safety.delete.title')}</h3>
      <p className="text-[#65676B] dark:text-neutral-300">{t('safety.delete.hint')}</p>
      <label className="block space-y-1">
        <span>{t('safety.delete.type', { word })}</span>
        <input value={typed} onChange={event => setTyped(event.target.value)} autoComplete="off" autoCapitalize="characters"
          className="w-full h-11 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-transparent px-3" />
      </label>
      {error && <p role="alert" className="text-red-600 dark:text-red-400">{t(`safety.errors.${error}`)}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => { setOpen(false); setTyped(''); setError(null); }} className="flex-1 h-11 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 font-bold cursor-pointer">{t('common.cancel')}</button>
        <button type="button" disabled={busy || typed.trim().toLocaleUpperCase() !== word} onClick={() => void remove()} className="flex-1 h-11 rounded-xl bg-red-600 text-white font-bold disabled:opacity-40 cursor-pointer">{t(busy ? 'safety.delete.busy' : 'safety.delete.confirm')}</button>
      </div>
    </div>
  );
}
