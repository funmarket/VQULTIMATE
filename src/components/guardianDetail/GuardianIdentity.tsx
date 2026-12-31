import { useTranslation } from 'react-i18next';
import { Camera, Check, Handshake, MapPin } from 'lucide-react';
import { Avatar } from '../Avatar';
import type { VibeGuardian } from '../../domains/d06_trails';
import type { useGuardianHandshake } from './useGuardianHandshake';

/** Photo, name, rate, Handshake button and selfie freshness. */
export function GuardianIdentity({ guardian, handshake }: { guardian: VibeGuardian; handshake: ReturnType<typeof useGuardianHandshake> }) {
  const { handshakeStatus, handshakeLoading, canAct, unavailable, reviewActor, handleHandshakeAction, handleAcceptHandshake, handleDeclineHandshake } = handshake;

  const { t } = useTranslation();
  const money = (n: number) => (!guardian.currency || guardian.currency === 'USD' ? `$${n}` : `${n} ${guardian.currency}`);
  // Only what the guardian registered. Nothing is filled in when a value is missing.
  const rate = guardian.type === 'local' ? 'Free'
    : guardian.hourlyRate ? `${money(guardian.hourlyRate)} / hr`
    : guardian.flatRate ? `${money(guardian.flatRate)} ${t('guardianDetail.flat')}`
    : t('guardianDetail.rateNotSet');
  const place = guardian.city || guardian.district;

  // Calculate Selfie Freshness (7-day window)
  const selfieAgeMs = Date.now() - new Date(guardian.selfieCapturedAt || Date.now()).getTime();
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const isSelfieFresh = Number.isFinite(selfieAgeMs) && selfieAgeMs >= 0 && selfieAgeMs <= SEVEN_DAYS_MS;
  const daysLeft = Math.max(0, Math.ceil((SEVEN_DAYS_MS - selfieAgeMs) / (24 * 60 * 60 * 1000)));

  return (
    <div className="p-6">
      <div className="flex items-start gap-4">
        {/* Square Selfie Box with APP SELFIE tag */}
        <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl overflow-hidden bg-[#F0F2F5] dark:bg-zinc-950 border border-[#DBDBDB] dark:border-zinc-800 shrink-0 shadow-lg">
          <Avatar
            src={guardian.avatarUrl || guardian.avatar_url}
            alt={guardian.name}
            className="w-full h-full object-cover"
          />
          <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 whitespace-nowrap bg-zinc-950/90 border border-emerald-500/40 text-emerald-400 text-xs font-black px-2 py-0.5 rounded-md flex items-center gap-1 shadow-md">
            <Camera className="w-3 h-3 text-emerald-400" />
            <span>APP SELFIE</span>
          </div>
        </div>

        {/* Identity details */}
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-black text-[#050505] dark:text-white tracking-tight truncate">
              {guardian.name}
            </h2>
          </div>

          <p className="text-xs text-[#65676B] dark:text-zinc-400 font-mono tracking-wide">
            {guardian.handle}
          </p>

          {place && (
            <p className="text-xs text-[#65676B] dark:text-zinc-400 flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#65676B] dark:text-zinc-400 shrink-0" />
              <span className="truncate">{place}</span>
            </p>
          )}

          {/* Rate and Handshake Action Row */}
          <div className="flex items-center gap-2 pt-1 flex-wrap">
            <span className="px-2.5 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-1">
              <span>💰</span>
              <span>Rate: {rate}</span>
            </span>

            {/* Mutual Acceptance Handshake Button */}
            {handshakeStatus === 'pending_received' ? (
              <div className="flex items-center gap-1">
                <button
                  onClick={handleAcceptHandshake}
                  disabled={handshakeLoading || !canAct}
                  className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold uppercase transition cursor-pointer"
                >
                  Accept
                </button>
                <button
                  onClick={handleDeclineHandshake}
                  disabled={handshakeLoading || !canAct}
                  className="px-2 py-1 rounded-xl bg-[#EFEFEF] dark:bg-zinc-800 hover:bg-[#E4E6EB] dark:hover:bg-zinc-700 text-[#262626] dark:text-zinc-400 text-xs font-bold uppercase transition cursor-pointer"
                >
                  Decline
                </button>
              </div>
            ) : (
              <button
                onClick={handleHandshakeAction}
                disabled={handshakeLoading || handshakeStatus === 'accepted' || Boolean(reviewActor && !canAct)}
                className={`px-3 py-1 rounded-xl border text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition active:scale-95 cursor-pointer ${
                  handshakeStatus === 'accepted'
                    ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/50 cursor-default'
                    : handshakeStatus === 'pending_sent'
                      ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/40 animate-pulse cursor-default'
                      : 'bg-[#EFEFEF] dark:bg-black hover:bg-[#E4E6EB] dark:hover:bg-zinc-900 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-500/40 hover:border-amber-400'
                }`}
              >
                <Handshake className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
                <span>
                  {handshakeStatus === 'accepted'
                    ? 'HANDSHAKEN'
                    : handshakeStatus === 'pending_sent'
                      ? 'PENDING'
                      : 'HANDSHAKE'}
                </span>
              </button>
            )}
          </div>

          {unavailable && <p role="status" className="text-xs text-amber-600">Handshake unavailable. Last confirmed status shown if available.</p>}
          {/* Freshness Status Pill */}
          <div className="pt-1">
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
              isSelfieFresh
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300'
            }`}>
              <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              <span>{isSelfieFresh ? `In-App Selfie Fresh • ${daysLeft} days left` : 'In-App Selfie Expired'}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
