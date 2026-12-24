import React, { useState } from 'react';
import { Calendar, Sparkles, MapPin, CheckCircle2, Bookmark, Navigation } from 'lucide-react';

interface EventItem {
  id: string;
  title: string;
  category: string;
  badge: string;
  venue: string;
  host: string;
  location: string;
  timeStatus: string;
  isLive: boolean;
  image: string;
}

interface HomeEventsSectionProps {
  onNavigateTab: (tab: any) => void;
  onToast: (msg: string) => void;
}

export const HomeEventsSection: React.FC<HomeEventsSectionProps> = ({ onNavigateTab, onToast }) => {
  // Filled once events are stored on the server. Never show samples here: people would take them for real.
  const [events] = useState<EventItem[]>([]);
  const [filter, setFilter] = useState<'live' | 'upcoming'>('live');
  const [showAll, setShowAll] = useState(false);
  const [rsvps, setRsvps] = useState<Set<string>>(new Set());
  const [saves, setSaves] = useState<Set<string>>(new Set());

  const filtered = events.filter(ev => filter === 'live' ? ev.isLive : !ev.isLive);
  const visible = showAll ? filtered : filtered.slice(0, 3);

  const handleRsvp = (id: string) => {
    setRsvps(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        onToast('RSVP cancelled.');
      } else {
        next.add(id);
        onToast('RSVP confirmed! Spot saved.');
      }
      return next;
    });
  };

  const handleSave = (id: string) => {
    setSaves(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        onToast('Event removed from saved list.');
      } else {
        next.add(id);
        onToast('Event saved successfully!');
      }
      return next;
    });
  };

  return (
    <div className="space-y-4 pt-2">
      {/* Header */}
      <div className="flex items-center space-x-2.5">
        <div className="p-2 rounded-2xl bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/20 dark:bg-purple-500/20 dark:text-purple-400 dark:border-purple-500/40 shadow-sm dark:shadow">
          <Calendar className="w-5 h-5 text-[#075CE5] dark:text-purple-400" />
        </div>
        <div>
          <h2 className="text-base font-black tracking-wider uppercase text-[#050505] dark:text-white">EVENTS</h2>
          <p className="text-xs text-[#65676B] dark:text-neutral-400">Live happenings & what's next</p>
        </div>
      </div>

      {/* Control Bar: Live Events | Upcoming Events | + Create Event */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1">
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => { setFilter('live'); setShowAll(false); }}
            className={`px-4 py-2 rounded-full text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
              filter === 'live'
                ? 'bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/30 shadow-sm dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/60 dark:shadow-md'
                : 'bg-white border border-[#DBDBDB] text-[#65676B] hover:text-[#050505] dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#0866FF] dark:bg-teal-400 animate-pulse" />
            <span>Live Events</span>
          </button>

          <button
            type="button"
            onClick={() => { setFilter('upcoming'); setShowAll(false); }}
            className={`px-4 py-2 rounded-full text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
              filter === 'upcoming'
                ? 'bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/30 shadow-sm dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/60 dark:shadow-md'
                : 'bg-white border border-[#DBDBDB] text-[#65676B] hover:text-[#050505] dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Upcoming Events</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onToast('Creating events is not available yet.')}
          className="px-4 py-2 rounded-full bg-[#0866FF] hover:bg-[#075CE5] text-white dark:bg-gradient-to-r dark:from-teal-500 dark:to-cyan-600 dark:text-neutral-950 font-black text-xs hover:opacity-95 transition cursor-pointer shadow-sm dark:shadow-lg flex-shrink-0"
        >
          + Create Event
        </button>
      </div>

      {/* Photo-First Vertical Cards List (ACME V9) */}
      <div className="space-y-4">
        {visible.length > 0 ? (
          visible.map(ev => {
            const isRsvped = rsvps.has(ev.id);
            const isSaved = saves.has(ev.id);
            return (
              <div key={ev.id} className="rounded-3xl border border-[#DBDBDB] dark:border-fuchsia-500/40 bg-white dark:bg-gradient-to-br dark:from-[#1b1721] dark:via-[#141219] dark:to-[#0e0c12] p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl space-y-4">
                
                {/* TOP: Badges & Full-width Title */}
                <div className="space-y-2">
                  <div className="flex items-center space-x-2 flex-wrap gap-1">
                    <span className="text-xs font-black tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/20 dark:bg-purple-950 dark:text-purple-300 dark:border-purple-500/40">
                      EVENT
                    </span>
                    <span className="text-xs font-black tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-[#EFEFEF] text-[#65676B] border border-[#DBDBDB] dark:bg-neutral-900 dark:text-neutral-300 dark:border-neutral-800">
                      {ev.category}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-[#050505] dark:text-white tracking-tight leading-snug">
                    {ev.title}
                  </h3>
                </div>

                {/* MIDDLE: Large Hero Photo spanning full width */}
                <div className="relative w-full h-48 sm:h-56 rounded-2xl overflow-hidden bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 shadow-sm dark:shadow-lg">
                  <img src={ev.image && ev.image.trim() !== '' ? ev.image : 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=800&q=80'} alt={ev.title} className="w-full h-full object-cover" />
                  {ev.isLive && (
                    <div className="absolute bottom-3 left-3 bg-rose-950/90 text-rose-300 font-black text-xs px-3 py-1 rounded-full border border-rose-500/50 flex items-center space-x-1.5 shadow-md">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                      <span>LIVE</span>
                    </div>
                  )}
                </div>

                {/* BELOW PHOTO: Venue, Host, Location, Time Status */}
                <div className="space-y-1.5 text-xs text-[#65676B] dark:text-neutral-300">
                  <div className="font-semibold text-[#262626] dark:text-neutral-200">
                    🏢 {ev.venue} • Host: {ev.host}
                  </div>
                  <div className="flex items-center space-x-1.5 text-[#65676B] dark:text-neutral-400">
                    <MapPin className="w-4 h-4 text-pink-500 dark:text-pink-400 flex-shrink-0" />
                    <span>{ev.location} • <span className={ev.isLive ? 'text-[#075CE5] dark:text-teal-400 font-bold' : 'text-amber-700 dark:text-amber-400 font-bold'}>{ev.timeStatus}</span></span>
                  </div>
                </div>

                {/* BOTTOM: Action Row */}
                <div className="pt-3 border-t border-[#E4E6EB] dark:border-neutral-800/80 flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleRsvp(ev.id)}
                    className={`flex-1 py-3 px-3 rounded-xl font-black text-xs transition cursor-pointer shadow-sm flex items-center justify-center space-x-1.5 ${
                      isRsvped
                        ? 'bg-[#0866FF] text-white border border-[#0866FF] dark:bg-teal-500 dark:text-neutral-950 dark:border-teal-300'
                        : 'bg-[#E7F3FF] hover:bg-[#D8E9FF] text-[#075CE5] border border-[#0866FF]/20 dark:bg-teal-500/20 dark:hover:bg-teal-500/30 dark:text-teal-300 dark:border-teal-500/50'
                    }`}
                  >
                    {isRsvped ? <CheckCircle2 className="w-4 h-4" /> : null}
                    <span>{isRsvped ? 'RSVP Confirmed' : 'RSVP'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSave(ev.id)}
                    className={`py-3 px-4 rounded-xl font-bold text-xs transition cursor-pointer border flex items-center space-x-1.5 ${
                      isSaved
                        ? 'bg-[#E7F3FF] text-[#075CE5] border-[#0866FF]/30 dark:bg-purple-900/60 dark:text-purple-200 dark:border-purple-500'
                        : 'bg-[#E4E6EB] text-[#050505] border-[#DBDBDB] hover:bg-[#D8DADF] dark:bg-neutral-900 dark:text-neutral-300 dark:border-neutral-700 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-[#0866FF] dark:fill-purple-300' : ''}`} />
                    <span>{isSaved ? 'Saved' : 'Save'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onToast(`Opening directions to ${ev.venue}...`);
                      onNavigateTab('explore');
                    }}
                    className="py-3 px-4 rounded-xl font-bold text-xs bg-[#E4E6EB] hover:bg-[#D8DADF] text-[#050505] border border-[#DBDBDB] dark:bg-neutral-900 dark:hover:bg-neutral-800 dark:text-cyan-300 dark:border-neutral-700 transition cursor-pointer flex items-center space-x-1.5 shadow-sm"
                  >
                    <Navigation className="w-4 h-4 text-[#075CE5] dark:text-cyan-300" />
                    <span>Directions</span>
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800 p-6 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <Calendar className="w-7 h-7 text-[#075CE5] dark:text-purple-400 mx-auto" />
            <h4 className="font-bold text-xs text-[#050505] dark:text-white">No {filter} events right now</h4>
            <p className="text-xs text-[#65676B] dark:text-neutral-400">Nothing is planned yet.</p>
          </div>
        )}

        {filtered.length > 3 && (
          <div className="text-center pt-1 pb-2">
            <button
              type="button"
              onClick={() => setShowAll(v => !v)}
              className="px-5 py-2.5 rounded-2xl bg-white border border-[#DBDBDB] text-xs font-bold text-[#075CE5] hover:bg-[#F0F2F5] dark:bg-neutral-900 dark:border-neutral-700 dark:text-teal-400 dark:hover:bg-neutral-800 transition cursor-pointer shadow-sm dark:shadow-lg"
            >
              {showAll ? 'Show Less' : `View All (${filtered.length})`}
            </button>
          </div>
        )}
      </div>

    </div>
  );
};
