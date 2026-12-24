import type { UserProfile } from '../../domains/d01_auth';
import { FRESHNESS, KARMA } from '../../lib/features';
import { PlaceFreshness } from '../freshness/PlaceFreshness';
import { PlaceKarma } from '../karma/PlaceKarma';
import { PlaceActions, type PlaceActionHandlers } from './PlaceActions';
import { VibeMatchCard } from './VibeMatchCard';
import type { PlaceDetail } from './usePlaceDetail';

export function InfoTab({ detail, user, onClose, onViewMap, onPromote, onValidate }: PlaceActionHandlers & { detail: PlaceDetail; user: UserProfile | null }) {
  const { place, checkins: displayCheckins, confidence: vibeConfidence, confirmations: confirmationsCount } = detail;
  const rating = place.rating;
  const distanceDisplay =
    place.distance_km !== undefined
      ? `${place.distance_km} km`
      : place.distance_meters !== undefined
      ? `${(place.distance_meters / 1000).toFixed(2)} km`
      : 'Unknown distance';

  return (
    <div className="space-y-4 pt-1">
      {/* Rating row: ⭐ 4.6 Out of 5.0 (31 reviews) */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-amber-500 dark:text-amber-400 text-base">⭐</span>
        <span className="text-amber-700 dark:text-amber-400 font-black text-base">
          {typeof rating === 'number' ? `${rating.toFixed(1)} Out of 5.0` : 'Not rated yet'}
        </span>
        <span className="text-[#65676B] dark:text-neutral-400 text-xs font-medium ml-1">
          ({place.reviews_count !== undefined ? `${place.reviews_count} reviews` : `${displayCheckins} check-ins`})
        </span>
        {typeof place.open_now === 'boolean' && (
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

      {/* Vibe Confidence row: 🛡️ Vibe Confidence: Unrated (0 confirmations) or X% (Y confirmations) */}
      <div className="flex items-center gap-2 text-xs sm:text-sm">
        <span className="text-[#075CE5] dark:text-blue-400">🛡️</span>
        <span className="text-[#050505] dark:text-white font-semibold">Vibe Confidence:</span>
        <span className="text-emerald-700 dark:text-[#00e5a3] font-mono font-bold">
          {confirmationsCount === 0 || vibeConfidence === null
            ? 'Unrated (0 confirmations)'
            : `${vibeConfidence}% (${confirmationsCount} confirmation${confirmationsCount === 1 ? '' : 's'})`}
        </span>
      </div>

      {FRESHNESS && <PlaceFreshness key={place.id} place={place} />}

      {KARMA && <PlaceKarma key={`karma-${place.id}`} placeId={place.id} onHere={onValidate} version={confirmationsCount} />}

      {/* Address row */}
      <div className="space-y-1">
        <div className="flex items-start gap-2">
          <span className="text-pink-500 dark:text-pink-400 mt-0.5">📍</span>
          <span className="text-[#050505] dark:text-white font-bold text-sm leading-snug">
            {place.address}
          </span>
        </div>
        <p className="text-xs text-[#65676B] dark:text-neutral-400 leading-relaxed pl-6">
          {distanceDisplay !== 'Unknown distance' ? `Located ${distanceDisplay} from your position.` : ''} Verified Google Places venue.
        </p>
      </div>

      <VibeMatchCard place={place} user={user} />

      <PlaceActions detail={detail} onClose={onClose} onViewMap={onViewMap} onPromote={onPromote} onValidate={onValidate} />
    </div>
  );
}
