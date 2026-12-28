import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { HiddenPerson, SafetyError, fetchHiddenPeople, setPersonHidden } from '../../domains/d21_safety';
import { DeleteAccount } from './DeleteAccount';
import { HideCheckins } from './HideCheckins';

export function SafetySettings({ onClose, onDeleted }: { onClose: () => void; onDeleted: () => void }) {
  const { t } = useTranslation();
  const [people, setPeople] = useState<HiddenPerson[] | null | undefined>(undefined);
  const [error, setError] = useState<SafetyError | null>(null);

  useEffect(() => {
    let active = true;
    void fetchHiddenPeople().then(list => { if (active) setPeople(list); });
    return () => { active = false; };
  }, []);

  const restore = async (person: HiddenPerson) => {
    setError(null);
    const result = await setPersonHidden({ id: person.key, label: person.label }, null);
    if (result.success === false) setError(result.error);
    else setPeople(list => list?.filter(item => item.key !== person.key));
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={t('safety.settings')} className="w-full max-w-lg max-h-full overflow-y-auto rounded-3xl bg-white dark:bg-neutral-900 text-[#050505] dark:text-white p-5 space-y-5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold">{t('safety.settings')}</h2>
        <button type="button" onClick={onClose} aria-label={t('common.close')} className="w-11 h-11 -me-2 flex items-center justify-center cursor-pointer"><X className="w-5 h-5" /></button>
      </div>
      <section className="space-y-1">
        <h3 className="text-sm font-bold">{t('safety.hiddenPeople')}</h3>
        {people === undefined && <p role="status" className="text-sm text-[#65676B] dark:text-neutral-400">{t('common.loading')}</p>}
        {people === null && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t('safety.errors.failed')}</p>}
        {people?.length === 0 && <p className="text-sm text-[#65676B] dark:text-neutral-400">{t('safety.nobodyHidden')}</p>}
        <ul className="divide-y divide-[#E4E6EB] dark:divide-neutral-800">
          {people?.map(person => (
            <li key={person.key} className="flex items-center gap-3 min-h-12 text-sm">
              <span className="flex-1 min-w-0 truncate" dir="auto">{person.label}</span>
              <span className="text-xs text-[#65676B] dark:text-neutral-400">{t(person.kind === 'block' ? 'safety.blocked' : 'safety.muted')}</span>
              <button type="button" onClick={() => void restore(person)} className="min-h-11 px-2 font-bold text-[#075CE5] dark:text-blue-400 cursor-pointer">{t('safety.undo')}</button>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t(`safety.errors.${error}`)}</p>}
      </section>
      <HideCheckins />
      <section className="border-t border-[#E4E6EB] dark:border-neutral-800 pt-3"><DeleteAccount onDeleted={onDeleted} /></section>
    </div>
  );
}
