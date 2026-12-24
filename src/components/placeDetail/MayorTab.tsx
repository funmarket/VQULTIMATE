import type { VibePlace } from '../../domains/d05_places';
import { CloseDetails } from './CloseDetails';

export function MayorTab({ place, checkins, onClose }: { place: VibePlace; checkins: number; onClose: () => void }) {
  return (
    <div className="space-y-4 pt-1">
      <div className="rounded-2xl bg-[#FAFAFA] dark:bg-neutral-900/70 border border-[#E4E6EB] dark:border-neutral-800 p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-xl shadow-md">
            👑
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-amber-700 dark:text-amber-400 font-bold">
              District Sentinel / Mayor
            </div>
            <div className="text-base font-black text-[#050505] dark:text-white">
              @{place.created_by || 'zen_stroller'}
            </div>
            <div className="text-xs text-[#65676B] dark:text-neutral-400">
              Top check-in frequency ({checkins > 0 ? checkins : 14} visits this cycle)
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#65676B] dark:text-neutral-400">
          Earnable Spot Badges
        </h4>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-[#FAFAFA] dark:bg-neutral-900/60 border border-[#E4E6EB] dark:border-neutral-800/80 p-3 flex items-center gap-2.5">
            <span className="text-xl">☕</span>
            <div>
              <div className="text-xs font-bold text-[#050505] dark:text-white">Caffeine Pioneer</div>
              <div className="text-xs text-[#65676B] dark:text-neutral-400">3 check-ins required</div>
            </div>
          </div>
          <div className="rounded-xl bg-[#FAFAFA] dark:bg-neutral-900/60 border border-[#E4E6EB] dark:border-neutral-800/80 p-3 flex items-center gap-2.5">
            <span className="text-xl">🛡️</span>
            <div>
              <div className="text-xs font-bold text-[#050505] dark:text-white">Vibe Validator</div>
              <div className="text-xs text-[#65676B] dark:text-neutral-400">Verify spot hours</div>
            </div>
          </div>
        </div>
      </div>

      <CloseDetails onClose={onClose} />
    </div>
  );
}
