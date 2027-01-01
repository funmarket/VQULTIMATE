import { useRef, useState } from 'react';
import { Award, ChevronLeft, ChevronRight, Clock, Route } from 'lucide-react';
import { Avatar } from '../Avatar';
import type { CulturalTrail } from '../../domains/d06_trails';

export function HomeTrailsRail({ trails, onSelect }: { trails: CulturalTrail[]; onSelect: (item: CulturalTrail) => void }) {
  const [showAll, setShowAll] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scroll = (direction: 'left' | 'right') =>
    scrollRef.current?.scrollBy({ left: direction === 'left' ? -300 : 300, behavior: 'smooth' });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold flex items-center space-x-2 text-[#050505] dark:text-white">
            <Award className="w-5 h-5 text-amber-500 dark:text-amber-400" />
            <span>Cultural Vibes Trails & Tours</span>
          </h2>
          <p className="text-xs text-[#65676B] dark:text-neutral-400">Curated multi-stop circuits & pro guided expeditions</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {trails.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAll(v => !v)}
              className="text-xs font-bold text-[#075CE5] dark:text-teal-400 hover:underline cursor-pointer"
            >
              {showAll ? 'Show Less' : `View All (${trails.length})`}
            </button>
          )}
          <span className="text-xs text-[#65676B] dark:text-neutral-400 font-semibold">{trails.length} Total</span>
          <div className="flex items-center space-x-1 pl-2">
            <button
              onClick={() => scroll('left')}
              className="p-3 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
              aria-label="Scroll trails left"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => scroll('right')}
              className="p-3 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
              aria-label="Scroll trails right"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {trails.length > 0 ? (
        <div
          ref={scrollRef}
          role="group" aria-label="Cultural trails and tours" tabIndex={0}
          className="flex items-center space-x-3.5 overflow-x-auto pb-3 scrollbar-none px-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#075CE5] dark:focus-visible:outline-teal-400"
        >
          {(showAll ? trails : trails.slice(0, 3)).map((t) => (
            <div
              key={t.id}
              className="relative w-72 sm:w-80 flex-shrink-0 rounded-3xl overflow-hidden bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 hover:border-[#0866FF] dark:hover:border-amber-500/60 transition duration-300 cursor-pointer group flex flex-col shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl"
            >
              <div className="relative h-40 w-full overflow-hidden bg-neutral-200 dark:bg-neutral-950">
                <img
                  src={t.imageUrl || t.image_url || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=600&q=80'}
                  alt={t.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-neutral-900/80 via-neutral-900/20 to-transparent" />

                <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                  <span className={`text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-full border backdrop-blur-md ${
                    t.isTour
                      ? 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                      : 'bg-neutral-950/80 text-emerald-300 border-emerald-500/30'
                  }`}>
                    {t.isTour ? '⬡ VIBE TOUR' : (t.category || '🧭 VIBE TRAIL')}
                  </span>
                  <span className="text-xs font-black text-amber-300 bg-neutral-950/75 px-2.5 py-1 rounded-xl border border-amber-500/40 backdrop-blur-md">
                    +{t.vq_reward} VQ
                  </span>
                </div>

                <div className="absolute bottom-2.5 left-3 right-3 flex items-center space-x-2 text-xs text-white">
                  <span className="flex items-center space-x-1 bg-neutral-950/70 px-2 py-0.5 rounded-lg backdrop-blur-md">
                    <Clock className="w-3 h-3 text-teal-400" />
                    <span>{t.durationHours ? `${t.durationHours}h` : `${t.duration_mins}m`}</span>
                  </span>
                  <span className="flex items-center space-x-1 bg-neutral-950/70 px-2 py-0.5 rounded-lg backdrop-blur-md">
                    <Route className="w-3 h-3 text-orange-400" />
                    <span>{t.distance_km || 2.4}km</span>
                  </span>
                  <span className="flex items-center space-x-1 bg-neutral-950/70 px-2 py-0.5 rounded-lg backdrop-blur-md text-teal-300 font-semibold ml-auto">
                    <span>{t.stopsCount || t.waypoints_count || 3} Stops</span>
                  </span>
                </div>
              </div>

              <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                <div className="space-y-1">
                  <h3 className="font-bold text-[#050505] dark:text-white text-base group-hover:text-[#0866FF] dark:group-hover:text-amber-300 transition line-clamp-1">
                    {t.title}
                  </h3>
                  <p className="text-xs text-[#65676B] dark:text-neutral-400 line-clamp-2 leading-relaxed">
                    {t.story || t.description}
                  </p>
                </div>

                <div className="pt-2 border-t border-[#E4E6EB] dark:border-neutral-800/80 flex items-center justify-between text-xs">
                  <div className="flex items-center space-x-2">
                    <Avatar
                      src={t.authorAvatarUrl || t.guardian_avatar}
                      alt={t.authorName || t.guardian_name || ''}
                      className="w-6 h-6 rounded-full object-cover border border-[#DBDBDB] dark:border-orange-500/40"
                    />
                    <span className="text-xs text-[#262626] dark:text-neutral-300 font-medium truncate max-w-[120px]">
                      {t.authorName || t.guardian_name}
                    </span>
                  </div>
                  <span className="text-xs text-[#075CE5] dark:text-teal-400 font-bold flex items-center space-x-0.5 group-hover:translate-x-0.5 transition">
                    <span>Explore</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
              <button type="button" aria-label={`Explore trail: ${t.title}`} aria-haspopup="dialog" onClick={() => onSelect(t)}
                className="absolute inset-0 z-10 w-full h-full rounded-3xl cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#075CE5] dark:focus-visible:ring-teal-400" />
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800/80 p-5 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
          <Award className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto" />
          <h4 className="font-bold text-xs text-[#050505] dark:text-white">No cultural trails published yet</h4>
          <p className="text-xs text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
            Certified pathfinders and guardians are mapping the next historical trail.
          </p>
        </div>
      )}
    </div>
  );
}
