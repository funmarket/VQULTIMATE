import { useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { PlaceRating } from '../../domains/d05_places';
import type { UserProfile } from '../../domains/d01_auth';
import { FRESHNESS, KARMA } from '../../lib/features';
import { PlaceFreshness } from '../freshness/PlaceFreshness';
import { PlaceKarma } from '../karma/PlaceKarma';
import { RatePlace } from './RatePlace';
import { PlaceActions, type PlaceActionHandlers } from './PlaceActions';
import { VibeMatchCard } from './VibeMatchCard';
import type { PlaceDetail } from './usePlaceDetail';

export function InfoTab({ detail, user, onClose, onViewMap, onPromote, onValidate }: PlaceActionHandlers & { detail: PlaceDetail; user: UserProfile | null }) {
  const { t } = useTranslation();
  const { place, statsStatus, checkins: displayCheckins, confidence: vibeConfidence, confirmations: confirmationsCount } = detail;
  const [rated, setRated] = useState<PlaceRating | null>(null);
  const rating = rated ? rated.rating : place.rating;
  const reviews = rated ? rated.reviews_count : place.reviews_count;
  const distanceKm = place.distance_km ?? (place.distance_meters !== undefined ? Number((place.distance_meters / 1000).toFixed(2)) : undefined);

  return (
    <div className="space-y-4 pt-1">
      {/* Rating row: ⭐ 4.6 Out of 5.0 (31 reviews) */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-amber-500 dark:text-amber-400 text-base">⭐</span>
        <span className="text-amber-700 dark:text-amber-400 font-black text-base">
          {typeof rating === 'number' ? `${rating.toFixed(1)} Out of 5.0` : 'Not rated yet'}
        </span>
        <span className="text-[#65676B] dark:text-neutral-400 text-xs font-medium ml-1">
          ({typeof reviews === 'number' && reviews>0 ? `${reviews} review${reviews === 1 ? '' : 's'}` : displayCheckins!==null ? `${displayCheckins} check-ins` : statsStatus==='loading' ? 'Loading check-ins…' : 'Check-ins unavailable'})
        </span>
        {!FRESHNESS && typeof place.open_now === 'boolean' && (
          <span
            className={`ml-auto text-xs font-bold px-2.5 py-0.5 rounded-full ${
              place.open_now
                ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30'
                : 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-500/30'
            }`}
          >
            {place.open_now ? 'Open Now' : 'Closed'}
          </span>
        )}
      </div>

      <RatePlace placeId={place.id} userId={user?.id} onRated={setRated} />

      {/* Vibe Confidence row: 🛡️ Vibe Confidence: Unrated (0 confirmations) or X% (Y confirmations) */}
      <div className="flex items-center gap-2 text-xs sm:text-sm">
        <span className="text-[#075CE5] dark:text-blue-400">🛡️</span>
        <span className="text-[#050505] dark:text-white font-semibold">Vibe Confidence:</span>
        <span className="text-emerald-700 dark:text-[#00e5a3] font-mono font-bold">
          {statsStatus==='loading'?'Loading…':statsStatus==='missing'?'Place unavailable':statsStatus!=='available'?'Statistics unavailable':confirmationsCount===0?'Unrated (0 confirmations)':vibeConfidence===null?'Confidence unavailable':`${vibeConfidence}% (${confirmationsCount} confirmation${confirmationsCount===1?'':'s'})`}
        </span>
      </div>

      {statsStatus==='unavailable' && <button type="button" className="text-xs font-bold text-[#075CE5] dark:text-blue-400" onClick={()=>void detail.refreshStats()}>Retry statistics</button>}

      {FRESHNESS && <PlaceFreshness key={place.id} place={place} refreshVersion={detail.freshnessVersion} />}

      {KARMA && <PlaceKarma key={`karma-${place.id}`} placeId={place.id} onHere={onValidate} version={detail.freshnessVersion} />}

      {/* Address row */}
      <div className="space-y-1">
        <div className="flex items-start gap-2">
          <span className="text-pink-500 dark:text-pink-400 mt-0.5">📍</span>
          <span className="text-[#050505] dark:text-white font-bold text-sm leading-snug">
            {place.address}
          </span>
        </div>
        <p className="text-xs text-[#65676B] dark:text-neutral-400 leading-relaxed pl-6">
          {distanceKm !== undefined && `${t('placeDetail.distance', { km: distanceKm })} `}{t('placeDetail.source')}
        </p>
        {/* Google's own ratings and photos may only be shown by Google, so this opens its page. */}
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([place.title, place.address].filter(Boolean).join(', '))}`}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-6 min-h-11 inline-flex items-center gap-1.5 text-xs font-bold text-[#075CE5] dark:text-blue-400 hover:underline"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          {t('placeRating.google')}
        </a>
      </div>

      <VibeMatchCard place={place} user={user} />

      <PlaceActions detail={detail} onClose={onClose} onViewMap={onViewMap} onPromote={onPromote} onValidate={onValidate} />
    </div>
  );
}
