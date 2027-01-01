/**
 * Vibe Flash Board Component
 * Fixed against page flicker: 60000ms timer solely for minute refresh, primitive coordinate deps,
 * strict 2-cards-visible horizontal scroll layout with scroll-snap and scroll chevrons.
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Zap, MapPin, ChevronRight, Compass, Plus, Sparkles, ChevronLeft, Camera } from 'lucide-react';
import { VibeFlashItem } from '../domains/d18_challenges';
import { fetchActiveVibeFlashes, subscribeToVibeFlashes } from '../domains/d18_challenges';
import { VibeFlashDetailModal } from './VibeFlashDetailModal';
import { CreateVibeFlashModal } from './CreateVibeFlashModal';

import { askForAccount, type UserProfile } from '../domains/d01_auth';

interface VibeFlashBoardProps {
  user: UserProfile | null;
  userCoords?: { lat: number; lng: number };
  onToast?: (msg: string) => void;
}

export const VibeFlashBoard: React.FC<VibeFlashBoardProps> = ({
  user,
  onToast
}) => {
  const [flashes, setFlashes] = useState<VibeFlashItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const owner = user?.id ?? '';
  const currentOwner = useRef(owner); currentOwner.current = owner;
  const request = useRef(0);
  const [loadedOwner, setLoadedOwner] = useState<string|null>(null);
  const ownFlashes = loadedOwner === owner ? flashes : [];
  const visible = ownFlashes.filter(item=>Date.parse(item.expires_at)>Date.now());
  const selectedFlash = ownFlashes.find(item => item.id === selectedId);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [, setNowMs] = useState<number>(() => Date.now());

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);


  const loadFlashes = useCallback(async () => {
    const run = ++request.current;
    try {
      const {items,unavailableSources}=await fetchActiveVibeFlashes();
      if (run !== request.current || currentOwner.current !== owner) return;
      setFlashes(previous=>[...items,...previous.filter(item=>unavailableSources.includes(item.source))]
        .sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)));
      if(unavailableSources.length<2)setLoadedOwner(owner);
      setError(unavailableSources.length ? unavailableSources.map(source=>source==='meetup'?'Meetups unavailable':'Flash events unavailable').join('. ')+'.' : null);
      setLoading(false);
    } catch {
      if (run === request.current && currentOwner.current === owner) { setError('Gatherings unavailable.'); setLoading(false); }
    }
  }, [owner]);

  useEffect(() => {
    setFlashes([]); setLoadedOwner(null); setSelectedId(null); setIsCreateOpen(false);setLoading(true);setError(null);
    void loadFlashes();
    const unsubscribe = subscribeToVibeFlashes(loadFlashes);
    return () => { ++request.current; unsubscribe(); };
  }, [loadFlashes]);

  // 1-minute (60000ms) interval solely for wall-clock time display refresh (NO network fetch or parent re-render strobe)
  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  const handleCreateClick = () => {
    if (!user) {
      askForAccount();
      return;
    }
    setIsCreateOpen(true);
  };

  const scrollLeft = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: -260, behavior: 'smooth' });
    }
  };

  const scrollRight = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: 260, behavior: 'smooth' });
    }
  };

  return (
    <div className="rounded-[28px] border border-[#DBDBDB] dark:border-fuchsia-500/40 bg-white dark:bg-gradient-to-br dark:from-[#1a1224] dark:via-[#14101c] dark:to-[#120f18] p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-2xl text-[#050505] dark:text-white space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-[#E7F3FF] dark:bg-fuchsia-500/20 border border-[#0866FF]/20 dark:border-fuchsia-500/40 flex items-center justify-center text-[#075CE5] dark:text-fuchsia-400 shadow-inner">
            <Zap className="w-5 h-5 fill-[#0866FF] dark:fill-fuchsia-400 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-black tracking-tight text-[#050505] dark:text-white">
                ⚡ VIBE FLASH BOARD
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-[#E7F3FF] dark:bg-fuchsia-500/20 text-[#075CE5] dark:text-fuchsia-300 border border-[#0866FF]/20 dark:border-fuchsia-500/40 text-xs font-black uppercase tracking-wider">
                {loadedOwner !== owner ? (error ? 'Unavailable' : 'Loading') : error ? `${visible.length} shown` : `${visible.length} Active`}
              </span>
            </div>
            <p className="text-xs text-[#65676B] dark:text-neutral-400">
              Live secrets, after-hours, & meetups starting ≤ 60m
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {visible.length > 2 && (
            <div className="hidden sm:flex items-center gap-1 bg-[#EFEFEF] dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl p-1">
              <button
                type="button"
                onClick={scrollLeft}
                className="w-7 h-7 rounded-lg bg-white dark:bg-neutral-800 hover:bg-[#E4E6EB] dark:hover:bg-neutral-700 text-[#050505] dark:text-white flex items-center justify-center transition cursor-pointer"
                title="Scroll Left"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={scrollRight}
                className="w-7 h-7 rounded-lg bg-white dark:bg-neutral-800 hover:bg-[#E4E6EB] dark:hover:bg-neutral-700 text-[#050505] dark:text-white flex items-center justify-center transition cursor-pointer"
                title="Scroll Right"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCreateClick}
            className="px-3.5 py-2 rounded-xl bg-[#0866FF] hover:bg-[#075CE5] dark:bg-fuchsia-600 dark:hover:bg-fuchsia-500 text-white font-black text-xs uppercase tracking-wider transition shadow-sm dark:shadow-lg dark:shadow-fuchsia-600/30 flex items-center gap-1.5 cursor-pointer active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Create Flash</span>
          </button>
        </div>
      </div>

      {/* Flashes Carousel: Strict 2-cards-visible horizontal scroll */}
      {error && <p role="alert">{error} <button onClick={loadFlashes}>Retry</button></p>}
      {loading || (loadedOwner !== owner && !error) ? (
        <div className="py-8 text-center text-xs text-[#65676B] dark:text-neutral-400">Scanning for active vibe flashes...</div>
      ) : error && visible.length===0 ? null : visible.length === 0 ? (
        <div className="rounded-2xl bg-[#FAFAFA] dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800 p-6 text-center space-y-2">
          <Compass className="w-8 h-8 text-[#075CE5]/60 dark:text-fuchsia-400/60 mx-auto animate-spin-slow" />
          <h4 className="font-bold text-sm text-[#050505] dark:text-white">No active vibe flashes nearby</h4>
          <p className="text-xs text-[#65676B] dark:text-neutral-400 max-w-sm mx-auto">
            Be the first local explorer to drop an after-hours secret or launch a pop-up meetup!
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <div
            ref={scrollContainerRef}
            className="flex flex-nowrap gap-3 overflow-x-auto snap-x snap-mandatory pb-2 scrollbar-thin scrollbar-thumb-fuchsia-500/30 scrollbar-track-transparent"
            style={{ scrollbarWidth: 'thin' }}
          >
            {visible.map((item) => {
              const isLive = new Date(item.starts_at).getTime() <= Date.now();
              const timeLabel = isLive
                ? '⚡ LIVE NOW'
                : `🚀 Starts in ${Math.ceil((new Date(item.starts_at).getTime() - Date.now()) / 60000)}m`;

              return (
                <div
                  key={item.id}
                  onClick={() => setSelectedId(item.id)}
                  className="w-[calc(50%-6px)] min-w-[calc(50%-6px)] max-w-[calc(50%-6px)] shrink-0 snap-start rounded-2xl border border-[#DBDBDB] dark:border-neutral-800/90 bg-[#FAFAFA] dark:bg-neutral-950/90 hover:border-[#0866FF]/50 dark:hover:border-fuchsia-500/50 p-3.5 transition cursor-pointer flex flex-col justify-between space-y-3 group shadow-sm dark:shadow-md"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-1 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-md text-xs font-black uppercase tracking-wider border truncate max-w-[120px] ${
                        item.kind === 'meetup_flash'
                          ? 'bg-[#E7F3FF] dark:bg-blue-500/20 text-[#075CE5] dark:text-blue-300 border-[#0866FF]/25 dark:border-blue-500/40'
                          : 'bg-fuchsia-50 dark:bg-fuchsia-500/20 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-200 dark:border-fuchsia-500/40'
                      }`}>
                        {item.kind === 'meetup_flash' ? '👥 Meetup' : item.vibe_type}
                      </span>
                      <div className="flex items-center gap-1">
                        {item.photo_url && (
                          <span className="px-1.5 py-0.5 rounded bg-[#EFEFEF] dark:bg-neutral-800 text-[#262626] dark:text-neutral-300 text-xs font-bold flex items-center gap-0.5">
                            <Camera className="w-2.5 h-2.5" />
                            <span>Photo</span>
                          </span>
                        )}
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                          isLive ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40' : 'bg-[#EFEFEF] dark:bg-neutral-900 text-[#262626] dark:text-neutral-300'
                        }`}>
                          {timeLabel}
                        </span>
                      </div>
                    </div>
                    <h4 className="text-xs font-black text-[#050505] dark:text-white group-hover:text-[#0866FF] dark:group-hover:text-fuchsia-300 transition line-clamp-1">
                      {item.title}
                    </h4>
                  </div>

                  <div className="flex items-center justify-between text-xs text-[#65676B] dark:text-neutral-400 pt-2 border-t border-[#E4E6EB] dark:border-neutral-900">
                    <div className="flex items-center gap-1 truncate">
                      <MapPin className="w-3 h-3 text-[#075CE5] dark:text-orange-400 shrink-0" />
                      <span className="truncate">{item.venue_name}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[#075CE5] dark:text-fuchsia-400 font-bold shrink-0">
                      <span>🔥 {(item.going_count ?? item.going_ids.length)}/{item.max_capacity}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {visible.length > 2 && (
            <div className="text-right text-xs text-[#65676B] dark:text-neutral-400 pr-1">
              Swipe ({visible.length}) →
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {selectedFlash && (
        <VibeFlashDetailModal key={JSON.stringify([owner,selectedFlash.id])}
          user={user}
          flash={selectedFlash}
          isOpen={Boolean(selectedFlash)}
          onClose={() => setSelectedId(null)}
          onToast={onToast}
        />
      )}

      {isCreateOpen && (
        <CreateVibeFlashModal key={owner}
          user={user}
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          onCreated={() => {
            setIsCreateOpen(false);
            void loadFlashes();
            if (onToast) onToast('⚡ Vibe Flash published successfully!');
          }}
        />
      )}
    </div>
  );
};
