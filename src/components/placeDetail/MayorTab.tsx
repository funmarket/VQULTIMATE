import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { UserProfile } from '../../domains/d01_auth';
import { fetchPlaceStanding, type PlaceStanding, type VibePlace } from '../../domains/d05_places';
import { CloseDetails } from './CloseDetails';

export function MayorTab({ place, user, checkins, onClose }: { place: VibePlace; user: UserProfile | null; checkins: number | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [standing, setStanding] = useState<PlaceStanding | 'loading' | 'failed'>('loading');

  useEffect(() => {
    let mounted = true;
    setStanding('loading');
    fetchPlaceStanding(place.id, user?.id).then(
      result => { if (mounted) setStanding(result); },
      () => { if (mounted) setStanding('failed'); }
    );
    return () => { mounted = false; };
  }, [place.id, user?.id]);

  const known = typeof standing === 'object' ? standing : null;
  const mayor = known?.mayor;

  return (
    <div className="space-y-4 pt-1">
      <div className="rounded-2xl bg-[#FAFAFA] dark:bg-neutral-900/70 border border-[#E4E6EB] dark:border-neutral-800 p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 shrink-0 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-xl shadow-md">
            👑
          </div>
          <div className="min-w-0" role="status">
            <div className="text-xs uppercase tracking-wider text-amber-700 dark:text-amber-400 font-bold">
              {t('placeDetail.mayor')}
            </div>
            <div className="text-base font-black text-[#050505] dark:text-white break-words">
              {mayor ? mayor.name || t('placeDetail.unnamed') : t(standing === 'loading' ? 'placeDetail.loading' : standing === 'failed' ? 'placeDetail.failed' : 'placeDetail.noMayor')}
            </div>
            {known && (
              <div className="text-xs text-[#65676B] dark:text-neutral-400">
                {mayor ? (checkins===null ? `${mayor.points} points · Check-ins unavailable` : t('placeDetail.mayorPoints', { points: mayor.points, checkins })) : t('placeDetail.noMayorHint')}
              </div>
            )}
          </div>
        </div>
      </div>

      {known && (
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#65676B] dark:text-neutral-400">
            {t('placeDetail.badges')}
          </h4>
          <div className="grid grid-cols-2 gap-2">
            {known.badges.map(badge => (
              <div key={badge.id} className="rounded-xl bg-[#FAFAFA] dark:bg-neutral-900/60 border border-[#E4E6EB] dark:border-neutral-800/80 p-3 flex items-center gap-2.5">
                <span className={`text-xl ${badge.unlocked ? '' : 'grayscale opacity-60'}`}>{badge.icon}</span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#050505] dark:text-white">{t(`placeDetail.badge.${badge.id}`)}</div>
                  <div className="text-xs text-[#65676B] dark:text-neutral-400">{t(`placeDetail.badgeRule.${badge.id}`, { target: badge.target })}</div>
                  {user && (
                    <div className={`text-xs font-bold ${badge.unlocked ? 'text-emerald-700 dark:text-emerald-400' : 'text-[#65676B] dark:text-neutral-400'}`}>
                      {badge.unlocked ? t('placeDetail.earned') : <bdi>{badge.progress}/{badge.target}</bdi>}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <CloseDetails onClose={onClose} />
    </div>
  );
}
