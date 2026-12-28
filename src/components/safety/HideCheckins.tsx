import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchCheckinsHidden, setCheckinsHidden } from '../../domains/d05_places';

export function HideCheckins() {
  const { t } = useTranslation();
  // null until the saved choice is read: a switch must not show a state nobody checked.
  const [hidden, setHidden] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCheckinsHidden().then(value => { if (active) setHidden(value); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);

  const change = async (value: boolean) => {
    setSaving(true);
    const saved = await setCheckinsHidden(value);
    setSaving(false);
    setFailed(!saved);
    if (saved) setHidden(value);
  };

  return (
    <section className="border-t border-[#E4E6EB] dark:border-neutral-800 pt-3 space-y-1">
      <label className="flex items-center gap-3 min-h-11 text-sm font-bold cursor-pointer">
        <input type="checkbox" className="w-5 h-5 shrink-0" checked={hidden === true} disabled={hidden === null || saving}
          onChange={event => void change(event.target.checked)} />
        {t('checkins.hide')}
      </label>
      <p className="text-xs text-[#65676B] dark:text-neutral-400">{t('checkins.hideHint')}</p>
      {failed && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{t('safety.errors.failed')}</p>}
    </section>
  );
}
