import { CheckCircle2, Lock, Navigation, Rocket, Shield } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PlaceDetail } from './usePlaceDetail';

export interface PlaceActionHandlers {
  onClose: () => void;
  onViewMap: () => void;
  onPromote: () => void;
  onValidate: () => void;
}

/** Promote or sponsored check-in, check-in, directions and close. */
export function PlaceActions({ detail, onClose, onViewMap, onPromote, onValidate }: PlaceActionHandlers & { detail: PlaceDetail }) {
  const { t } = useTranslation();
  const { place, isCheckedIn, isActivelyPromoted, rewardPerCheckin, remainingPool, statsStatus } = detail;
  if(statsStatus==='missing')return <div role="status" className="text-xs text-amber-600">Place unavailable. <button type="button" className="underline" onClick={onClose}>Close Spot Details</button></div>;
  return (
    <div className="space-y-2.5 pt-2">
      {/* Primary Button Slot: Promoted Check-in CTA OR Promote Business CTA */}
      {isActivelyPromoted && rewardPerCheckin ? (
        <div className="space-y-1.5">
          <button
            type="button"
            onClick={onValidate}
            disabled={isCheckedIn}
            className={`w-full py-3.5 px-4 rounded-full font-black text-sm text-center transition cursor-pointer active:scale-98 shadow-sm flex items-center justify-center gap-2 ${
              isCheckedIn
                ? 'border border-emerald-300 dark:border-emerald-500/60 bg-emerald-50 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 cursor-default'
                : 'border border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {isCheckedIn ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                <span>✅ Checked In & Vibe Validated</span>
              </>
            ) : (
              <>
                <Shield className="w-4 h-4" />
                <span>Sponsored Check-in &amp; Vibe Validate</span>
              </>
            )}
          </button>

          <div className="flex items-center justify-between px-2 text-xs text-amber-700 dark:text-amber-400/90 font-medium">
            <span className="flex items-center gap-1">
              <Rocket className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <span>Sponsored Pool: <strong>{remainingPool} VQ</strong> left</span>
            </span>
            <span>+{rewardPerCheckin} VQ / check-in</span>
          </div>
        </div>
      ) : statsStatus==='available' ? (
        <button
          type="button"
          onClick={onPromote}
          className="w-full py-3.5 px-4 rounded-full font-black text-sm text-center transition cursor-pointer active:scale-98 shadow-sm flex items-center justify-center gap-2 border border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/10 hover:bg-amber-100 dark:hover:bg-amber-500/20 text-amber-700 dark:text-amber-400"
        >
          <Rocket className="w-4 h-4" />
          <span>🚀 Promote This Business (Fund Check-in Rewards)</span>
        </button>
      ) : <p role="status" className="text-xs text-amber-600">{statsStatus==='loading'?'Loading promotion…':'Promotion availability unavailable'}</p>}

      {/* Button 2: Check-in & Vibe Validate (Unified Status Button) */}
      {isCheckedIn ? (
        <button
          type="button"
          disabled
          className="w-full py-3 px-4 rounded-full border border-emerald-300 dark:border-emerald-500/60 bg-emerald-50 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 font-bold text-xs text-center flex items-center justify-center gap-2 cursor-default shadow-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
          <span>✅ Checked In & Vibe Validated</span>
        </button>
      ) : (place.distance_meters !== undefined && place.distance_meters <= 33) ? (
        <button
          type="button"
          onClick={onValidate}
          className="w-full py-3 px-4 rounded-full border border-emerald-400 dark:border-[#00e5a3]/50 bg-emerald-50 dark:bg-[#00e5a3]/10 hover:bg-emerald-100 dark:hover:bg-[#00e5a3]/20 text-emerald-700 dark:text-[#00e5a3] font-bold text-xs text-center transition cursor-pointer flex items-center justify-center gap-2 active:scale-98 shadow-sm"
        >
          <Shield className="w-3.5 h-3.5" />
          <span>Check-in & Vibe Validate — Submit Live Status</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={onValidate}
          className="w-full py-3 px-4 rounded-full border border-[#DBDBDB] dark:border-neutral-800 bg-[#EFEFEF] dark:bg-neutral-900/50 hover:bg-[#E4E6EB] dark:hover:bg-neutral-900 text-[#65676B] dark:text-neutral-400 font-semibold text-xs text-center transition flex items-center justify-center gap-2 cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5 text-[#65676B] dark:text-neutral-400" />
          <span>Check-in & Vibe Validate {place.distance_meters !== undefined ? `(Locked — ${place.distance_meters}m away, must be within 33m)` : `(${t('placeDetail.distanceUnknown')})`}</span>
        </button>
      )}

      {/* Button 3: View Map & Directions */}
      <button
        type="button"
        onClick={onViewMap}
        className="w-full py-3 px-4 rounded-full border border-[#0866FF]/25 dark:border-blue-600/40 bg-[#E7F3FF] dark:bg-blue-950/30 hover:bg-[#DCEBFF] dark:hover:bg-blue-900/40 text-[#075CE5] dark:text-blue-400 font-bold text-sm text-center transition cursor-pointer flex items-center justify-center gap-2 active:scale-98"
      >
        <Navigation className="w-4 h-4" />
        <span>View Map & Directions</span>
      </button>

      {/* Button 4: Close Spot Details */}
      <button
        type="button"
        onClick={onClose}
        className="w-full py-3 px-4 rounded-full border border-[#DBDBDB] dark:border-neutral-800 bg-[#EFEFEF] dark:bg-neutral-900/60 hover:bg-[#E4E6EB] dark:hover:bg-neutral-800 text-[#050505] dark:text-white font-bold text-sm text-center transition cursor-pointer active:scale-98"
      >
        Close Spot Details
      </button>
    </div>
  );
}
