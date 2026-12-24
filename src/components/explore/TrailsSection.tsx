import React, { useRef } from 'react';
import { Avatar } from '../Avatar';
import { Compass, Clock, Award, ChevronLeft, ChevronRight, Plus, Heart, Handshake } from 'lucide-react';
import { CommunityTrail } from '../../domains/d07_trails';

interface TrailsSectionProps {
  setTrailSubTab: React.Dispatch<React.SetStateAction<'trails' | 'tours'>>;
  trailSubTab: 'trails' | 'tours';
  trails: CommunityTrail[];
  setIsCurateOpen: React.Dispatch<React.SetStateAction<boolean>>;
  savedTrailIds: Set<string>;
  setSelectedTrail: React.Dispatch<React.SetStateAction<CommunityTrail | null>>;
  handleSaveTrail: (trailId: string) => Promise<void>;
  setHireTrail: React.Dispatch<React.SetStateAction<CommunityTrail | null>>;
}

export function TrailsSection({ setTrailSubTab, trailSubTab, trails, setIsCurateOpen, savedTrailIds, setSelectedTrail, handleSaveTrail, setHireTrail }: TrailsSectionProps) {
  const trailsScrollRef = useRef<HTMLDivElement>(null);
  const handleScrollTrails = (direction: 'left' | 'right') => {
    if (trailsScrollRef.current) {
      const scrollAmount = direction === 'left' ? -320 : 320;
      trailsScrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  return (
    <>
      {/* Part 1 & Part 2: Community Curations - Cultural Vibes Trails */}
      <div className="space-y-4 pt-4 border-t border-[#DBDBDB] dark:border-neutral-800">
        {/* Section Header with Neon Green Typography */}
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-emerald-600 dark:bg-[#00e599] animate-pulse" />
            <span className="text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-[#00e599] font-mono">
              COMMUNITY CURATIONS - LOCAL KNOWLEDGE
            </span>
          </div>
          <div className="flex items-center justify-between">
            <h2 className="text-xl sm:text-2xl font-black text-[#050505] dark:text-white tracking-tight">
              Cultural Vibes Trails
            </h2>
            <div className="flex items-center space-x-1">
              <button
                onClick={() => handleScrollTrails('left')}
                className="p-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 text-[#050505] dark:text-teal-400 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 cursor-pointer"
                aria-label="Scroll trails left"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleScrollTrails('right')}
                className="p-1.5 rounded-xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 text-[#050505] dark:text-teal-400 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 cursor-pointer"
                aria-label="Scroll trails right"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
          <p className="text-xs text-[#65676B] dark:text-neutral-400 leading-normal">
            Community-curated multi-stop itineraries & commercial pro-guided tour offerings.
          </p>
        </div>

        {/* Control Bar: Sub-tabs & + Curate Trail Action */}
        <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1">
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setTrailSubTab('trails')}
              className={`px-3.5 py-2 rounded-2xl text-xs font-black transition flex items-center space-x-2 cursor-pointer border ${
                trailSubTab === 'trails'
                  ? 'bg-[#E7F3FF] dark:bg-neutral-900 text-[#075CE5] dark:text-[#00e599] border-[#0866FF]/40 dark:border-[#00e599]/60 shadow-sm dark:shadow-lg dark:shadow-[#00e599]/10'
                  : 'bg-white dark:bg-neutral-950 text-[#65676B] dark:text-neutral-400 border-[#DBDBDB] dark:border-neutral-800 hover:text-[#050505] dark:hover:text-white'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Vibe Trails</span>
              <span className={`px-1.5 py-0.2 rounded-full text-xs ${
                trailSubTab === 'trails' ? 'bg-[#0866FF]/15 dark:bg-[#00e599]/20 text-[#075CE5] dark:text-[#00e599]' : 'bg-[#EFEFEF] dark:bg-neutral-800 text-[#65676B] dark:text-neutral-400'
              }`}>
                {trails.filter((t) => !t.isTour).length}
              </span>
            </button>

            <button
              onClick={() => setTrailSubTab('tours')}
              className={`px-3.5 py-2 rounded-2xl text-xs font-black transition flex items-center space-x-2 cursor-pointer border ${
                trailSubTab === 'tours'
                  ? 'bg-amber-50 dark:bg-neutral-900 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-500/60 shadow-sm dark:shadow-lg dark:shadow-amber-500/10'
                  : 'bg-white dark:bg-neutral-950 text-[#65676B] dark:text-neutral-400 border-[#DBDBDB] dark:border-neutral-800 hover:text-[#050505] dark:hover:text-white'
              }`}
            >
              <Award className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" />
              <span>Vibe Tours</span>
              <span className={`px-1.5 py-0.2 rounded-full text-xs ${
                trailSubTab === 'tours' ? 'bg-amber-200/70 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300' : 'bg-[#EFEFEF] dark:bg-neutral-800 text-[#65676B] dark:text-neutral-400'
              }`}>
                {trails.filter((t) => t.isTour).length}
              </span>
            </button>
          </div>

          <button
            onClick={() => setIsCurateOpen(true)}
            className="px-4 py-2 rounded-2xl bg-[#0866FF] hover:bg-[#075CE5] dark:bg-neutral-900 border border-[#0866FF] dark:border-[#00e599]/40 dark:hover:border-[#00e599] text-white dark:text-[#00e599] font-black text-xs transition flex items-center space-x-1.5 cursor-pointer shadow-sm dark:shadow-md flex-shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Curate Trail</span>
          </button>
        </div>

        {/* Part 2: Vibe Trails & Vibe Tours Display Cards (matching exact reference image_00d13d9c.png) */}
        {(() => {
          const displayedTrails = trailSubTab === 'tours'
            ? trails.filter((t) => t.isTour)
            : trails.filter((t) => !t.isTour);

          if (displayedTrails.length === 0) {
            return (
              <div className="rounded-3xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800/80 p-6 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
                <Compass className="w-8 h-8 text-[#075CE5]/60 dark:text-[#00e599]/60 mx-auto" />
                <h4 className="font-bold text-sm text-[#050505] dark:text-white">No {trailSubTab === 'tours' ? 'Vibe Tours' : 'Vibe Trails'} available in this filter</h4>
                <p className="text-xs text-[#65676B] dark:text-neutral-400 max-w-sm mx-auto">
                  Be the first pathfinder to curate an itinerary for this district sector.
                </p>
                <button
                  onClick={() => setIsCurateOpen(true)}
                  className="mt-2 px-4 py-2 rounded-xl bg-[#0866FF] dark:bg-[#00e599] text-white dark:text-neutral-950 font-bold text-xs cursor-pointer"
                >
                  + Curate First Trail
                </button>
              </div>
            );
          }

          return (
            <div
              ref={trailsScrollRef}
              className="flex space-x-4 overflow-x-auto pb-3 pt-1 scrollbar-none snap-x snap-mandatory scroll-smooth"
            >
              {displayedTrails.map((trail) => {
                const isBookmarked = savedTrailIds.has(trail.id);
                const stopCount = trail.stopsCount || trail.waypoints_count || (trail.stops ? trail.stops.length : 3);
                const durationLabel = trail.durationHours ? `~${trail.durationHours}h` : `${Math.round((trail.duration_mins || 180)/60)}h`;

                return (
                  <div
                    key={trail.id}
                    onClick={() => setSelectedTrail(trail)}
                    className="w-[min(300px,calc(100vw-2rem))] sm:w-[330px] flex-shrink-0 snap-start rounded-3xl bg-white dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800/90 hover:border-[#0866FF]/50 dark:hover:border-[#00e599]/60 transition-all duration-300 cursor-pointer overflow-hidden flex flex-col justify-between group shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-2xl relative"
                  >
                    {/* Media Banner Section with Top Header Overlays */}
                    <div className="relative h-44 w-full overflow-hidden bg-[#EFEFEF] dark:bg-neutral-900">
                      <img
                        src={trail.imageUrl || trail.image_url || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=600&q=80'}
                        alt={trail.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/20 to-neutral-950/70" />

                      {/* Top Header Row on Image: Category Badge + City + Bookmark Action */}
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-10">
                        <div className="flex items-center space-x-1.5 flex-wrap gap-y-1">
                          <span className="text-xs font-black uppercase tracking-wider bg-black/70 text-pink-400 px-2.5 py-1 rounded-full border border-pink-500/30 backdrop-blur-md">
                            📍 {trail.category || 'FULL DAY CIRCUIT'}
                          </span>
                          <span className="text-xs font-bold text-neutral-300 bg-neutral-950/80 px-2.5 py-1 rounded-full border border-white/10 backdrop-blur-md truncate max-w-[120px]">
                            {trail.city || trail.district || 'Tunis, Tunisia'}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleSaveTrail(trail.id);
                          }}
                          aria-label={isBookmarked ? 'Remove from saved trails' : 'Save trail'}
                          aria-pressed={isBookmarked}
                          className={`p-1.5 rounded-full backdrop-blur-md border transition cursor-pointer ${
                            isBookmarked
                              ? 'bg-pink-500/20 text-pink-400 border-pink-500/40'
                              : 'bg-black/60 text-white/80 border-white/10 hover:text-white'
                          }`}
                        >
                          <Heart className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-pink-400' : ''}`} />
                        </button>
                      </div>

                      {/* Media Banner Bottom Overlays: Duration Pill & Stop Count Tag */}
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between z-10">
                        <span className="text-xs font-bold text-amber-300 bg-black/75 px-2.5 py-1 rounded-xl border border-amber-500/30 backdrop-blur-md flex items-center space-x-1">
                          <Clock className="w-3 h-3 text-amber-400" />
                          <span>⏱ {durationLabel}</span>
                        </span>

                        <span className="text-xs font-bold text-[#00e599] bg-emerald-950/80 px-2.5 py-1 rounded-xl border border-[#00e599]/40 backdrop-blur-md">
                          {stopCount} Stops Circuit
                        </span>
                      </div>
                    </div>

                    {/* Card Content Body matching image_00d13d9c.png */}
                    <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                      {/* Time Flow Indicator */}
                      <div className="flex items-center space-x-1 text-xs font-mono font-bold text-[#262626] dark:text-neutral-300">
                        <span className="text-[#65676B] dark:text-neutral-400 text-xs">FLOW:</span>
                        <span className="text-[#050505] dark:text-white">
                          {trail.flowSequence && trail.flowSequence.length > 0
                            ? trail.flowSequence.join(' -> ')
                            : '🌅 -> 🌆 -> 🌙'}
                        </span>
                      </div>

                      {/* Title & Story */}
                      <div className="space-y-1">
                        <h4 className="font-bold text-[#050505] dark:text-white text-base group-hover:text-[#0866FF] dark:group-hover:text-[#00e599] transition line-clamp-2 leading-snug">
                          {trail.title}
                        </h4>
                        <p className="text-xs text-[#65676B] dark:text-neutral-400 line-clamp-2 leading-relaxed font-normal dark:font-light">
                          &ldquo;{trail.story || trail.description}&rdquo;
                        </p>
                      </div>

                      {/* Vibe Tags */}
                      <div className="flex items-center space-x-1.5 overflow-hidden flex-wrap gap-y-1 pt-1">
                        {(trail.vibeTags && trail.vibeTags.length > 0 ? trail.vibeTags : ['tunis', 'culture', 'sunset']).map((tag) => (
                          <span
                            key={tag}
                            className="text-xs font-semibold text-[#075CE5] dark:text-teal-300 bg-[#E7F3FF] dark:bg-teal-950/40 px-2 py-0.5 rounded-lg border border-[#0866FF]/20 dark:border-teal-500/30"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>

                      {/* Card Footer: Author + Hire + Explore now button */}
                      <div className="pt-3 border-t border-[#E4E6EB] dark:border-neutral-800/80 flex items-center justify-between gap-2">
                        <div className="flex items-center space-x-2 min-w-0 flex-1">
                          <Avatar
                            src={trail.authorAvatarUrl || trail.guardian_avatar}
                            alt={trail.authorName || trail.guardian_name || 'Curator'}
                            className="w-6 h-6 rounded-full object-cover border border-[#0866FF]/40 dark:border-[#00e599]/40 flex-shrink-0"
                          />
                          <span className="text-xs font-bold text-[#050505] dark:text-white truncate">
                            {trail.authorName || trail.guardian_name}
                          </span>
                        </div>

                        <div className="flex items-center space-x-2 flex-shrink-0">
                          {/* Hire Button */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHireTrail(trail);
                            }}
                            className="px-2.5 py-1.5 rounded-xl border border-[#DBDBDB] dark:border-purple-500/50 hover:border-[#0866FF]/40 dark:hover:border-purple-400 bg-[#EFEFEF] dark:bg-purple-950/40 text-[#050505] dark:text-purple-300 text-xs font-bold transition flex items-center space-x-1 cursor-pointer"
                          >
                            <Handshake className="w-3 h-3 text-[#075CE5] dark:text-purple-400" />
                            <span>Hire</span>
                          </button>

                          {/* Explore Now Button */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedTrail(trail);
                            }}
                            className="px-3.5 py-1.5 rounded-xl bg-[#0866FF] hover:bg-[#075CE5] dark:bg-[#00e599] dark:hover:bg-[#00c985] text-white dark:text-neutral-950 text-xs font-black transition cursor-pointer shadow-sm dark:shadow-md dark:shadow-emerald-500/20 active:scale-95"
                          >
                            <span>Explore now</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    </>
  );
}
