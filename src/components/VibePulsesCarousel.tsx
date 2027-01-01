import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ChevronLeft, ChevronRight, Bookmark, MapPin, Compass, Sparkles, Map as MapIcon,
  Navigation, CheckCircle2, Coffee
} from 'lucide-react';
import { CityPulse, VibePulsesSummary } from '../domains/d04_geo_presence';
import { VibePlace } from '../domains/d05_places';

interface VibePulsesCarouselProps {
  summary: VibePulsesSummary;
  onViewMap: (city?: CityPulse) => void;
  onSelectPlace?: (place: VibePlace) => void;
  onToast?: (message: string) => void;
  onRefresh?: () => void;
}

/**
 * Custom SVG Glowing Pulse Wave Icon matching reference screenshot
 */
const PulseWaveIcon: React.FC<{ className?: string; size?: number }> = ({
  className = 'text-pink-400',
  size = 20
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`inline-block shrink-0 ${className}`}
  >
    <path
      d="M3 12H7L9.5 5L14.5 19L17 12H21"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export const VibePulsesCarousel: React.FC<VibePulsesCarouselProps> = ({
  summary,
  onViewMap,
  onSelectPlace,
  onToast,
  onRefresh
}) => {
  const { totalCities, totalLiveVibes } = summary;
  const [mode,setMode]=useState<'worldwide'|'city'>('worldwide');
  const [selectedCityId,setSelectedCityId]=useState('');
  const catalog=summary.source==='city_catalog'?summary.cities:[];
  const selectedCity=catalog.find(c=>c.id===selectedCityId)||catalog[0];
  const cities=mode==='city'&&selectedCity?[selectedCity]:summary.cities;
  const countLabel=(value:number|null)=>!summary.activity?'Activity data unavailable':value===null?'Small group · count withheld':value===0?'0 active users':`${value}+ active users`;

  // The catalog is already ordered by real proximity when available.
  const [activeIndex, setActiveIndex] = useState(0);
  useEffect(() => {
    setActiveIndex(index => Math.min(index, Math.max(0, cities.length - 1)));
  }, [cities.length]);

  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [isInteracting, setIsInteracting] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const touchCurrentXRef = useRef<number | null>(null);
  const autoAdvanceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const resumeTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Check reduced-motion preference
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const handleNext = useCallback(() => {
    if (cities.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % cities.length);
  }, [cities.length]);

  const handlePrev = useCallback(() => {
    if (cities.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + cities.length) % cities.length);
  }, [cities.length]);

  // Pause automatic advancement temporarily during user interaction
  const pauseAutoScroll = useCallback(() => {
    setIsInteracting(true);
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      setIsInteracting(false);
    }, 4000);
  }, []);

  // Automatic scrolling loop (advances every 4.2 seconds unless paused or reduced motion)
  useEffect(() => {
    if (mode==='city' || prefersReducedMotion || isInteracting || cities.length <= 1) {
      if (autoAdvanceTimerRef.current) clearInterval(autoAdvanceTimerRef.current);
      return;
    }

    autoAdvanceTimerRef.current = setInterval(() => {
      handleNext();
    }, 4200);

    return () => {
      if (autoAdvanceTimerRef.current) clearInterval(autoAdvanceTimerRef.current);
    };
  }, [mode,cities.length, handleNext, isInteracting, prefersReducedMotion]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) clearInterval(autoAdvanceTimerRef.current);
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, []);

  // Toggle bookmark
  const toggleBookmark = (e: React.MouseEvent, cityId: string, cityName: string) => {
    e.stopPropagation();
    pauseAutoScroll();
    setBookmarkedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cityId)) {
        next.delete(cityId);
        onToast?.(`Removed ${cityName} from saved spots.`);
      } else {
        next.add(cityId);
        onToast?.(`Saved ${cityName} to your Vibe Pulses!`);
      }
      return next;
    });
  };

  // Card click handler: If tapping active card with placeData, open canonical Place Details modal!
  const handleCardClick = (city: CityPulse, index: number) => {
    pauseAutoScroll();
    if (index === activeIndex) {
      if (city.placeData && onSelectPlace) {
        onSelectPlace(city.placeData);
      } else {
        onViewMap(city);
      }
    } else {
      setActiveIndex(index);
    }
  };

  // Touch gesture handlers
  const handleTouchStart = (e: React.TouchEvent) => {
    pauseAutoScroll();
    touchStartXRef.current = e.touches[0].clientX;
    touchCurrentXRef.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchCurrentXRef.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (touchStartXRef.current !== null && touchCurrentXRef.current !== null) {
      const deltaX = touchStartXRef.current - touchCurrentXRef.current;
      const minSwipeDistance = 45;
      if (deltaX > minSwipeDistance) {
        handleNext();
      } else if (deltaX < -minSwipeDistance) {
        handlePrev();
      }
    }
    touchStartXRef.current = null;
    touchCurrentXRef.current = null;
  };

  if (!cities || cities.length === 0) {
    return (
      <div className="rounded-3xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800/80 p-6 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
        <Compass className="w-8 h-8 text-[#075CE5]/60 dark:text-purple-400/60 mx-auto" />
        <h3 className="font-bold text-sm text-[#050505] dark:text-white">{summary.status === 'loading' ? 'Loading Vibe Pulses' : 'Activity data unavailable'}</h3>
        <p className="text-xs text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
          {summary.status === 'loading' ? 'Loading city and place recommendations.' : 'Explore places in Vibe Orbit. Live activity measurements are not available yet.'}
        </p>
      </div>
    );
  }

  // Active city
  const activeCity = cities[activeIndex] || cities[0];

  return (
    <section
      aria-label="Vibe Pulses"
      className="relative space-y-4 pt-1 pb-2 overflow-hidden select-none font-sans"
      onMouseEnter={pauseAutoScroll}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {/* Ambient background glow matching reference aura */}
      <div
        className="pointer-events-none hidden dark:block absolute -top-10 -right-10 w-72 h-44 rounded-full bg-gradient-to-br from-purple-600/20 via-pink-500/10 to-transparent blur-3xl"
        aria-hidden="true"
      />

      {/* 1. Header Bar matching Reference Screenshot */}
      <div className="flex items-start justify-between relative z-10 px-0.5">
        <div>
          <h2 className="text-2xl font-black tracking-tight text-[#050505] dark:text-white flex items-center gap-2">
            <span className="text-[#075CE5] dark:text-pink-400 dark:drop-shadow-[0_0_12px_rgba(244,114,182,0.8)]">
              <PulseWaveIcon size={26} />
            </span>
            <span>Vibe Pulses</span>
          </h2>
          <p className="text-xs text-[#65676B] dark:text-purple-200/70 font-medium tracking-wide mt-0.5">
            {summary.source === 'real_places_catalog' ? 'Place recommendations' : "Your city's social pulse"}
          </p>
        </div>
      </div>

      {catalog.length>0 && <div className="relative z-10 space-y-2">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-[#DBDBDB] dark:border-neutral-700" aria-label="Pulse view">
          <button type="button" aria-pressed={mode==='worldwide'} onClick={()=>{setMode('worldwide');setActiveIndex(0);}} className={'min-h-11 rounded-lg text-xs font-bold '+(mode==='worldwide'?'bg-[#0866FF] text-white':'')}>Worldwide</button>
          <button type="button" aria-pressed={mode==='city'} onClick={()=>{setSelectedCityId(activeCity.type==='city'?activeCity.id:catalog[0].id);setMode('city');setActiveIndex(0);}} className={'min-h-11 rounded-lg text-xs font-bold '+(mode==='city'?'bg-[#0866FF] text-white':'')}>In this city</button>
        </div>
        {mode==='city' && <label className="block text-xs font-semibold">Browse city (not your shared location)
          <select aria-label="Browse Pulse city" value={selectedCity?.id||''} onChange={e=>{setSelectedCityId(e.target.value);setActiveIndex(0);}} className="block min-h-11 w-full rounded-xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-700 px-3 mt-1 text-sm">
            {catalog.map(c=><option key={c.id} value={c.id}>{[c.city,c.country].filter(Boolean).join(', ')}</option>)}
          </select>
        </label>}
        <p className="text-xs text-[#65676B] dark:text-neutral-300">Opted-in members active during the last 30 minutes, by self-reported city. No GPS; counts rounded down to groups of five, small groups withheld. {summary.activity && <span>As of {new Date(summary.activity.asOf).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}.</span>}</p>
        {onRefresh && <button type="button" aria-label="Refresh Pulse activity" onClick={onRefresh} className="min-h-10 text-xs font-semibold text-[#075CE5] dark:text-cyan-400">Refresh activity</button>}
        {summary.activity && summary.activity.catalogSize>catalog.length && <p className="text-xs">Showing {catalog.length} of {summary.activity.catalogSize} catalog cities. Worldwide totals include the full catalog.</p>}
      </div>}

      {/* 2. Horizontally Arranged Carousel with Active Card Emphasis */}
      <div className="relative w-full overflow-hidden py-3">
        <div className="flex items-center justify-center gap-2 sm:gap-3 px-2">
          {cities.map((city, index) => {
            const isActive = index === activeIndex;
            const isPrev = index === (activeIndex - 1 + cities.length) % cities.length;
            const isNext = index === (activeIndex + 1) % cities.length;
            const isBookmarked = bookmarkedIds.has(city.id);

            // Hide cards beyond immediate neighbors on mobile viewport to prevent clutter
            const isVisible = isActive || isPrev || isNext;
            if (!isVisible && cities.length > 3) {
              return null;
            }

            return (
              <div
                key={city.id}
                onClick={() => handleCardClick(city, index)}
                className={`relative shrink-0 rounded-[28px] overflow-hidden transition-all duration-500 ease-out cursor-pointer ${
                  isActive
                    ? 'w-[200px] sm:w-[220px] h-[310px] sm:h-[330px] z-20 scale-100 shadow-xl dark:shadow-[0_0_35px_rgba(168,85,247,0.45)] ring-2 ring-[#0866FF] dark:ring-purple-400/80 border border-[#0866FF]/40 dark:border-purple-300/40'
                    : 'w-[140px] sm:w-[155px] h-[270px] sm:h-[285px] z-10 scale-95 opacity-75 dark:opacity-70 hover:opacity-95 dark:hover:opacity-90 border border-[#DBDBDB] dark:border-white/10'
                }`}
              >
                {/* City Photographic Background */}
                {city.imageUrl?.trim() ? <img src={city.imageUrl} alt={city.city} className="w-full h-full object-cover" loading="lazy" />
                  : <div className="w-full h-full bg-zinc-800" role="img" aria-label="Photo unavailable" />}

                {/* Smooth Dark Gradient Overlay for typography contrast */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#090611] via-[#090611]/55 to-transparent" />

                {/* Top Row: Weekend / Legendary Badge & Bookmark Button */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-10">
                  {city.isWeekendHighlight ? (
                    <span className="px-2.5 py-1 rounded-full bg-amber-500/25 border border-amber-400/50 backdrop-blur-md text-amber-200 text-xs font-bold flex items-center gap-1 shadow-sm">
                      <span>{city.type === 'place' ? '⭐' : '📅'}</span>
                      <span>{city.weekendBadgeText || (city.type === 'place' ? 'Legendary Spot' : 'This Weekend')}</span>
                    </span>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    onClick={(e) => toggleBookmark(e, city.id, city.city)}
                    aria-label={`Bookmark ${city.city}`}
                    className={`w-7 h-7 rounded-full flex items-center justify-center backdrop-blur-md border transition cursor-pointer ${
                      isBookmarked
                        ? 'bg-purple-600/80 border-purple-300 text-white shadow-md'
                        : 'bg-black/40 border-white/15 text-white/80 hover:text-white hover:bg-black/60'
                    }`}
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-white' : ''}`}
                    />
                  </button>
                </div>

                {/* Bottom Content Area */}
                <div className="absolute bottom-3 left-3 right-3 space-y-2 z-10">
                  {/* City / Place Name */}
                  <h3
                    className={`font-black text-white tracking-tight leading-tight truncate ${
                      isActive ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
                    }`}
                  >
                    {city.city}
                  </h3>
                  {city.type==='city' && city.country && <p className="text-xs text-white/85 truncate">{city.country}</p>}

                  {/* Pulse count with waveform */}
                  <div className="flex items-center gap-1.5 text-xs text-white/90 font-medium">
                    <span className="text-pink-400 drop-shadow-[0_0_8px_rgba(244,114,182,0.8)]">
                      <PulseWaveIcon size={isActive ? 16 : 14} />
                    </span>
                    <span className={isActive ? 'text-white font-bold' : 'text-zinc-200 text-xs'}>
                      {city.type === 'place' ? 'Place recommendation' : countLabel(city.activePulses)}
                    </span>
                  </div>

                  {/* View Map / Spot Details Action Button */}
                  {isActive ? (
                    <button aria-label={city.placeData ? `View spot details: ${city.city}` : `View map: ${city.city}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (city.placeData && onSelectPlace) {
                          onSelectPlace(city.placeData);
                        } else {
                          onViewMap(city);
                        }
                      }}
                      className="w-full py-2.5 px-4 rounded-full bg-gradient-to-r from-purple-500 to-pink-400 hover:from-purple-400 hover:to-pink-300 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-purple-600/30 active:scale-95 transition cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-white" />
                      <span>{city.placeData ? 'View Spot Details' : 'View Map'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button aria-label={city.placeData ? `View spot details: ${city.city}` : `View map: ${city.city}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (city.placeData && onSelectPlace) {
                          onSelectPlace(city.placeData);
                        } else {
                          onViewMap(city);
                        }
                      }}
                      className="w-full py-1.5 px-2 rounded-full bg-black/50 border border-white/10 hover:border-white/30 text-zinc-300 text-xs font-semibold flex items-center justify-center gap-1 transition cursor-pointer"
                    >
                      <span>View Map</span>
                      <ChevronRight className="w-3 h-3 text-zinc-400" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Carousel Navigation Controls (< [dots] >) matching Reference */}
      <div className="flex items-center justify-center gap-4 pt-1">
        <button
          type="button"
          onClick={() => {
            pauseAutoScroll();
            handlePrev();
          }}
          aria-label="Previous city pulse"
          className="w-9 h-9 rounded-full bg-white hover:bg-[#EFEFEF] border border-[#DBDBDB] text-[#050505] dark:bg-zinc-900/80 dark:hover:bg-zinc-800 dark:border-white/10 dark:text-zinc-400 dark:hover:text-white flex items-center justify-center transition cursor-pointer active:scale-90 shadow-sm dark:shadow-none"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {/* Indicators */}
        <div className="flex items-center gap-1.5" role="tablist" aria-label="City carousel indicators">
          {cities.length>20?<span role="status" className="text-xs">{activeIndex+1} / {cities.length}</span>:cities.map((city, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <button
                key={city.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={`Go to ${city.city}`}
                onClick={() => {
                  pauseAutoScroll();
                  setActiveIndex(idx);
                }}
                className={`transition-all duration-300 cursor-pointer ${
                  isSelected
                    ? 'w-7 h-1.5 bg-[#0866FF] dark:bg-gradient-to-r dark:from-purple-400 dark:to-pink-400 rounded-full'
                    : 'w-1.5 h-1.5 bg-[#CED0D4] hover:bg-[#65676B] dark:bg-zinc-600 dark:hover:bg-zinc-400 rounded-full'
                }`}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            pauseAutoScroll();
            handleNext();
          }}
          aria-label="Next city pulse"
          className="w-9 h-9 rounded-full bg-white hover:bg-[#EFEFEF] border border-[#DBDBDB] text-[#050505] dark:bg-zinc-900/80 dark:hover:bg-zinc-800 dark:border-white/10 dark:text-zinc-400 dark:hover:text-white flex items-center justify-center transition cursor-pointer active:scale-90 shadow-sm dark:shadow-none"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* 4. Aggregate Summary Banner Bar matching Reference Screenshot */}
      <div className="rounded-2xl bg-white dark:bg-[#140e22]/90 border border-[#DBDBDB] dark:border-purple-500/20 p-3 sm:p-3.5 flex items-center justify-between shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl backdrop-blur-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#E7F3FF] text-[#075CE5] dark:bg-gradient-to-br dark:from-purple-600 dark:via-indigo-600 dark:to-purple-800 flex items-center justify-center dark:text-white dark:shadow-md dark:shadow-purple-600/30 shrink-0">
            <PulseWaveIcon size={20} className="text-[#075CE5] dark:text-pink-300" />
          </div>
          <div>
            <h4 className="font-bold text-sm text-[#050505] dark:text-white leading-tight">Vibe Pulses</h4>
            <p className="text-xs text-[#65676B] dark:text-purple-200/70 font-medium">
              {mode==='city'&&selectedCity?selectedCity.city:`${totalCities} ${summary.source==='real_places_catalog'?(totalCities===1?'place':'places'):(totalCities===1?'city':'cities')}`} • {summary.source==='real_places_catalog'?'Place recommendations':countLabel(mode==='city'&&selectedCity?selectedCity.activePulses:totalLiveVibes)}
            </p>
          </div>
        </div>

        <button aria-label={activeCity?.placeData ? `View spot details: ${activeCity.city}` : 'View map'}
          type="button"
          onClick={() => {
            if (activeCity?.placeData && onSelectPlace) {
              onSelectPlace(activeCity.placeData);
            } else {
              onViewMap(activeCity);
            }
          }}
          className="px-3.5 py-2 rounded-xl bg-[#E4E6EB] hover:bg-[#D8DADF] border border-[#DBDBDB] text-xs text-[#050505] dark:bg-zinc-800/80 dark:hover:bg-zinc-700/80 dark:border-white/10 dark:text-white font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer shadow-sm"
        >
          <MapIcon className="w-3.5 h-3.5 text-[#075CE5] dark:text-purple-300" />
          <span>View Map</span>
          <ChevronRight className="w-3.5 h-3.5 text-[#65676B] dark:text-zinc-400" />
        </button>
      </div>
      {mode==='worldwide'&&summary.activity&&summary.activity.countries.length>0&&<details className="rounded-xl border border-[#DBDBDB] dark:border-neutral-700 p-3 text-xs">
        <summary className="cursor-pointer min-h-10 font-semibold">Countries by active users</summary>
        <ul className="divide-y divide-[#DBDBDB] dark:divide-neutral-700">
          {summary.activity.countries.map(row=><li key={row.country} className="flex justify-between gap-3 py-2"><span>{row.country}</span><span>{countLabel(row.activeMembers)}</span></li>)}
        </ul>
      </details>}
    </section>
  );
};
