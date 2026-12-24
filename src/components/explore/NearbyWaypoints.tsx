import React, { useEffect, useState } from 'react';
import { Compass, Flame, MapPin } from 'lucide-react';
import { VibePlace, DeviceLocationState, computeAiVibeMatch, fetchActivePromotions } from '../../domains/d03_vibe_orbit';
import { UserProfile } from '../../domains/d01_auth';

interface NearbyWaypointsProps {
  places: VibePlace[];
  locationState: DeviceLocationState;
  visibleWaypointsCount: number;
  user: UserProfile | null;
  onSelectPlace: (place: VibePlace) => void;
  setVisibleWaypointsCount: React.Dispatch<React.SetStateAction<number>>;
}

export function NearbyWaypoints({ places, locationState, visibleWaypointsCount, user, onSelectPlace, setVisibleWaypointsCount }: NearbyWaypointsProps) {
  const [activePromos, setActivePromos] = useState<any[]>([]);
  useEffect(() => {
    fetchActivePromotions().then(map => {
      setActivePromos(map ? Object.values(map) : []);
    });
  }, []);

  return (
    <>
      {/* Nearby Vibe Waypoints, ordered by device distance */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold flex items-center space-x-2 text-[#050505] dark:text-white">
            <Flame className="w-4 h-4 text-[#0866FF] dark:text-orange-400" />
            <span>Nearby Vibe Waypoints ({places.length})</span>
          </h3>
          {locationState.coords && (
            <span className="text-[11px] text-[#0866FF] dark:text-teal-400 font-mono">
              Nearest first
            </span>
          )}
        </div>

        {places.length > 0 ? (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3.5">
              {places.slice(0, visibleWaypointsCount).map((place, idx) => {
                const tier = idx === 0 ? 'LEGENDARY' : idx === 1 ? 'LEGENDARY' : 'RARE';
                const rating = place.rating !== undefined ? place.rating.toFixed(1) : undefined;
                const googleReviewsCount = typeof place.reviews_count === 'number' ? place.reviews_count : undefined;
                const appCheckinsCount = typeof place.checkins_count === 'number' && place.checkins_count > 0 ? place.checkins_count : undefined;
                const dynamicMatch = computeAiVibeMatch(place, user);
                const matchScore = place.ai_match_score ?? dynamicMatch.score;
                const promo = activePromos.find(p => p.place_id === place.id && p.is_active && p.remaining_pool > 0);
                const isPromoted = Boolean(place.is_promoted || (promo && promo.remaining_pool > 0));
                const vqReward = promo ? promo.reward_per_checkin : place.vq_reward;
                return (
                  <div
                    key={place.id}
                    onClick={() => onSelectPlace(place)}
                    className="rounded-3xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 hover:border-[#0866FF]/40 dark:hover:border-cyan-500/40 transition cursor-pointer p-4 sm:p-5 flex flex-col space-y-4 group shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl relative"
                  >
                    {/* TOP: Badges & Full-width Title */}
                    <div className="space-y-2">
                      <div className="flex items-center space-x-2 flex-wrap gap-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-500/30 px-2.5 py-0.5 rounded">
                          {place.category || 'SPOTS'}
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-500/40 px-2.5 py-0.5 rounded">
                          {tier}
                        </span>
                        <span className="text-[10px] font-bold text-[#0866FF] dark:text-purple-300 bg-[#E7F3FF] dark:bg-purple-950/60 border border-[#0866FF]/20 dark:border-purple-500/30 px-2.5 py-0.5 rounded flex items-center space-x-1">
                          <span>✨</span>
                          <span>{matchScore}% MATCH</span>
                        </span>
                      </div>
                      <h4 className="font-black text-lg sm:text-xl text-[#050505] dark:text-white tracking-tight leading-snug">
                        {place.title}
                      </h4>
                    </div>

                    {/* MIDDLE: Large Hero Photo spanning full card width */}
                    <div className="relative w-full h-48 sm:h-56 rounded-2xl overflow-hidden bg-[#EFEFEF] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 shadow-sm dark:shadow-lg">
                      <img
                        src={place.image_url || 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=800&q=80'}
                        alt={place.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      />
                      {rating && (
                        <div className="absolute bottom-3 left-3 px-3 py-1 rounded-xl bg-neutral-950/90 text-amber-400 text-xs font-black flex items-center space-x-1.5 border border-neutral-800 shadow-md">
                          <span>★</span>
                          <span>{rating}</span>
                        </div>
                      )}
                    </div>

                    {/* BELOW PHOTO: Address */}
                    <div className="text-xs text-[#262626] dark:text-neutral-300 flex items-center space-x-1.5">
                      <MapPin className="w-4 h-4 text-[#0866FF] dark:text-orange-400 flex-shrink-0" />
                      <span>{place.address}</span>
                    </div>

                    {/* BOTTOM: Distance, visits & reward actions */}
                    <div className="pt-3 border-t border-[#E4E6EB] dark:border-neutral-800/80 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#0866FF] dark:text-teal-300">
                        {place.distance_km !== undefined ? `${place.distance_km} km` : 'Nearby'}
                        {googleReviewsCount !== undefined ? ` • ${googleReviewsCount} reviews` : ''}
                        {appCheckinsCount !== undefined ? ` • ${appCheckinsCount} check-ins` : ''}
                      </span>
                      <div className="flex items-center space-x-2">
                        <span className="px-3.5 py-2 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800/80 text-[#65676B] dark:text-neutral-400 border border-[#DBDBDB] dark:border-neutral-700/60 text-xs font-bold flex items-center space-x-1 shadow-xs dark:shadow">
                          <span className="text-[10px]">🔒</span>
                          <span>Locked</span>
                        </span>
                        {isPromoted && vqReward ? (
                          <span className="px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-teal-950/60 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-teal-500/30 text-xs font-bold shadow-xs dark:shadow flex items-center space-x-1">
                            <span>🚀</span>
                            <span>+{vqReward} PTS</span>
                          </span>
                        ) : (
                          <span className="px-3.5 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-500/30 text-xs font-bold shadow-xs dark:shadow flex items-center space-x-1">
                            <span>🚀</span>
                            <span>Promote Spot</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {visibleWaypointsCount < places.length && (
              <button
                type="button"
                onClick={() => setVisibleWaypointsCount((prev) => Math.min(places.length, prev + 3))}
                className="w-full py-3.5 rounded-2xl bg-white dark:bg-neutral-900 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 border border-[#DBDBDB] dark:border-neutral-700/60 text-[#0866FF] dark:text-teal-300 hover:text-[#050505] dark:hover:text-white font-bold text-xs tracking-wider transition cursor-pointer shadow-sm dark:shadow-lg flex items-center justify-center space-x-2"
              >
                <span>Load More</span>
                <span className="text-[10px] text-[#65676B] dark:text-neutral-400">({places.length - visibleWaypointsCount} remaining)</span>
              </button>
            )}
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800/80 p-6 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <Compass className="w-8 h-8 text-[#0866FF]/60 dark:text-orange-400/60 mx-auto" />
            <h4 className="font-bold text-sm text-[#050505] dark:text-white">No cultural waypoints available</h4>
            <p className="text-xs text-[#65676B] dark:text-neutral-400 max-w-sm mx-auto">
              {locationState.coords
                ? `No places were returned for your current location (${locationState.coords.lat.toFixed(4)}, ${locationState.coords.lng.toFixed(4)}). Zero mock fallback is active.`
                : 'Awaiting device location coordinates to scan for nearby cultural waypoints.'}
            </p>
          </div>
        )}
      </div>
    </>
  );
}
