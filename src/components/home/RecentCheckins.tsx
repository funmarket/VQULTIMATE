import { useTranslation } from 'react-i18next';
import { Avatar } from '../Avatar';
import { askForAccount } from '../../domains/d01_auth';
import type { RecentCheckin } from '../../domains/d05_places';

function ago(date: string, language: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60_000));
  const format = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  if (minutes < 60) return format.format(-minutes, 'minute');
  return minutes < 1440 ? format.format(-Math.floor(minutes / 60), 'hour') : format.format(-Math.floor(minutes / 1440), 'day');
}

/** Other people's check-ins. 'loading' and 'failed' say so instead of claiming there are none. */
export function RecentCheckins({ signedIn, list }: { signedIn: boolean; list: RecentCheckin[] | 'loading' | 'failed' }) {
  const { t, i18n } = useTranslation();
  if (!signedIn) {
    return (
      <button type="button" onClick={() => askForAccount()} className="min-h-11 text-xs font-bold text-[#075CE5] dark:text-teal-400 hover:underline cursor-pointer">
        {t('checkins.signIn')}
      </button>
    );
  }
  return (
    <div className="rounded-3xl border border-[#DBDBDB] dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3 space-y-1">
      <h3 className="text-xs font-bold text-[#65676B] dark:text-neutral-300">{t('checkins.recent')}</h3>
      {!Array.isArray(list) || list.length === 0 ? (
        <p role="status" className="text-xs text-[#65676B] dark:text-neutral-400">
          {t(list === 'loading' ? 'common.loading' : list === 'failed' ? 'checkins.failed' : 'checkins.none')}
        </p>
      ) : (
        <ul className="max-h-64 overflow-y-auto divide-y divide-[#E4E6EB] dark:divide-neutral-800">
          {list.map(item => (
            <li key={item.id} className="flex items-center gap-2.5 py-2">
              <Avatar src={item.user_avatar ?? undefined} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-bold truncate text-[#050505] dark:text-white" dir="auto">{item.mine ? t('checkins.you') : item.user_name}</div>
                <div className="truncate text-[#65676B] dark:text-neutral-400" dir="auto">{item.place_name}</div>
              </div>
              <span className="text-xs text-[#65676B] dark:text-neutral-400 shrink-0">{ago(item.created_at, i18n.language)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
