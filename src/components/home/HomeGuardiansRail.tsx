import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Shield } from 'lucide-react';
import { Avatar } from '../Avatar';
import type { VibeGuardian } from '../../domains/d06_trails';

export function HomeGuardiansRail({ guardians, onSelect }: { guardians: VibeGuardian[]; onSelect: (item: VibeGuardian) => void }) {
  const [showAll, setShowAll] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scroll = (direction: 'left' | 'right') =>
    scrollRef.current?.scrollBy({ left: direction === 'left' ? -300 : 300, behavior: 'smooth' });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold flex items-center space-x-2 text-[#050505] dark:text-white">
            <Shield className="w-5 h-5 text-[#075CE5] dark:text-teal-400" />
            <span>Active Guardians & Local Legends</span>
          </h2>
          <p className="text-xs text-[#65676B] dark:text-neutral-400">Verified human guides & friendly neighborhood sentinels</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {guardians.length > 3 && (
            <button
              type="button"
              onClick={() => setShowAll(v => !v)}
              className="text-xs font-bold text-[#075CE5] dark:text-teal-400 hover:underline cursor-pointer"
            >
              {showAll ? 'Show Less' : `View All (${guardians.length})`}
            </button>
          )}
          <span className="text-xs text-[#65676B] dark:text-neutral-400 font-semibold">{guardians.length} On Duty</span>
          <div className="flex items-center space-x-1 pl-2">
            <button
              onClick={() => scroll('left')}
              className="p-3 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
              aria-label="Scroll guardians left"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => scroll('right')}
              className="p-3 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
              aria-label="Scroll guardians right"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {guardians.length > 0 ? (
        <div
          ref={scrollRef}
          role="group" aria-label="Guardians and local legends" tabIndex={0}
          className="flex items-center space-x-3.5 overflow-x-auto pb-3 scrollbar-none px-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#075CE5] dark:focus-visible:outline-teal-400"
        >
          {(showAll ? guardians : guardians.slice(0, 3)).map((g) => {
            const isPro = g.type === 'pro';
            return (
              <div
                key={g.id}
                className="relative w-72 sm:w-80 flex-shrink-0 rounded-3xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 hover:border-[#0866FF] dark:hover:border-teal-500/60 p-4 flex flex-col justify-between space-y-3 transition cursor-pointer group shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl"
              >
                <div className="flex items-center space-x-3">
                  <div className="relative flex-shrink-0">
                    <Avatar
                      src={g.avatarUrl || g.avatar_url}
                      alt={g.name}
                      className="w-12 h-12 rounded-full object-cover border border-[#DBDBDB] dark:border-teal-500/40 group-hover:scale-105 transition duration-300"
                    />
                    <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 dark:bg-emerald-400 border-2 border-white dark:border-neutral-900 animate-pulse" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center space-x-1.5">
                      <span className={`text-xs font-black uppercase tracking-wider px-2 py-0.2 rounded border ${
                        isPro
                          ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30'
                          : 'bg-[#E7F3FF] text-[#075CE5] border-[#0866FF]/20 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/30'
                      }`}>
                        {g.tier || (isPro ? 'PRO GUIDE' : 'LOCAL LEGEND')}
                      </span>
                      {g.hourlyRate ? (
                        <span className="text-xs font-bold text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/10 px-1.5 py-0.2 rounded">
                          ${g.hourlyRate}/h
                        </span>
                      ) : (
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 dark:text-teal-300 dark:bg-teal-500/10 px-1.5 py-0.2 rounded">
                          Free
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-sm text-[#050505] dark:text-white truncate group-hover:text-[#0866FF] dark:group-hover:text-amber-300 transition mt-0.5">
                      {g.name}
                    </h4>
                    <p className="text-xs text-[#65676B] dark:text-neutral-400 truncate">{g.city || g.district}</p>
                  </div>
                </div>

                <p className="text-xs text-[#262626] dark:text-neutral-300 line-clamp-2 leading-relaxed font-normal dark:font-light">
                  {g.bio || 'District guardian and cultural pathfinder.'}
                </p>

                <div className="flex items-center justify-between pt-2 border-t border-[#E4E6EB] dark:border-neutral-800 text-xs">
                  <span className="text-xs text-emerald-700 dark:text-emerald-300 font-bold">
                    Trust {g.trustScore || g.trust_score || 95}%
                  </span>
                  <span className="text-xs text-[#075CE5] dark:text-teal-400 font-bold flex items-center space-x-0.5 group-hover:translate-x-0.5 transition">
                    <span>Inspect</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <button type="button" aria-label={`Inspect guardian: ${g.name}`} aria-haspopup="dialog" onClick={() => onSelect(g)}
                  className="absolute inset-0 z-10 w-full h-full rounded-3xl cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#075CE5] dark:focus-visible:ring-teal-400" />
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800/80 p-5 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
          <Shield className="w-8 h-8 text-[#075CE5]/60 dark:text-teal-400/60 mx-auto" />
          <h4 className="font-bold text-xs text-[#050505] dark:text-white">No guardians registered on duty</h4>
          <p className="text-xs text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
            No guardians to show yet.
          </p>
        </div>
      )}
    </div>
  );
}
