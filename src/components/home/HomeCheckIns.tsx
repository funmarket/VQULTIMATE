import { useEffect, useState } from 'react';
import { CalendarCheck, Flame, MapPin } from 'lucide-react';
import { fetchMyLastCheckin, fetchRecentCheckins, type RecentCheckin } from '../../domains/d05_places';
import { RecentCheckins } from './RecentCheckins';

export function HomeCheckIns({ currentVibe, userId }: { currentVibe: string | null; userId?: string }) {
  const [lastCheckin, setLastCheckin] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentCheckin[] | 'loading' | 'failed'>('loading');

  useEffect(() => {
    let active = true;
    setLastCheckin(null);
    setRecent('loading');
    if (!userId) return;
    fetchMyLastCheckin().then(name => { if (active) setLastCheckin(name); }, () => {});
    fetchRecentCheckins().then(list => { if (active) setRecent(list); }, () => { if (active) setRecent('failed'); });
    return () => { active = false; };
  }, [userId]);

  return (
    <div className="space-y-3">
      <div className="flex items-center space-x-2">
        <div className="p-1.5 rounded-xl bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/20 dark:bg-purple-500/20 dark:text-purple-400 dark:border-purple-500/40">
          <CalendarCheck className="w-4 h-4" />
        </div>
        <h2 className="text-sm font-black tracking-wider uppercase text-[#050505] dark:text-white">VIBE CHECK-INS</h2>
      </div>

      <div className="grid grid-cols-2 gap-2">
        {/* Current Vibe Card */}
        <div className="rounded-3xl border border-[#DBDBDB] dark:border-fuchsia-500/40 bg-white dark:bg-gradient-to-br dark:from-[#1e1924] dark:via-[#16131c] dark:to-[#121017] p-3 sm:p-4 flex items-center space-x-2.5 sm:space-x-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-lg min-w-0">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950/80 border border-[#E4E6EB] dark:border-neutral-800 flex items-center justify-center flex-shrink-0 shadow-inner">
            <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-orange-500 animate-pulse" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-[#65676B] dark:text-neutral-300 font-medium">Current Vibe:</div>
            <div className={`text-sm sm:text-base truncate mt-0.5 ${currentVibe ? 'font-black text-[#075CE5] dark:text-orange-400' : 'text-[#65676B] dark:text-neutral-400 italic text-xs'}`}>
              {currentVibe || 'No vibe set'}
            </div>
          </div>
        </div>

        {/* Last Check-in Card */}
        <div className="rounded-3xl border border-[#DBDBDB] dark:border-fuchsia-500/40 bg-white dark:bg-gradient-to-br dark:from-[#1e1924] dark:via-[#16131c] dark:to-[#121017] p-3 sm:p-4 flex items-center space-x-2.5 sm:space-x-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-lg min-w-0">
          <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950/80 border border-[#E4E6EB] dark:border-neutral-800 flex items-center justify-center flex-shrink-0 shadow-inner">
            <MapPin className="w-4 h-4 sm:w-5 sm:h-5 text-[#075CE5] dark:text-amber-400" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs text-[#65676B] dark:text-neutral-300 font-medium">Last Check-in:</div>
            <div className={`text-sm sm:text-base truncate mt-0.5 ${lastCheckin ? 'font-bold text-[#050505] dark:text-white' : 'text-[#65676B] dark:text-neutral-400 italic text-xs'}`}>
              {lastCheckin || 'No check-ins'}
            </div>
          </div>
        </div>
      </div>

      <RecentCheckins signedIn={Boolean(userId)} list={recent} />
    </div>
  );
}
