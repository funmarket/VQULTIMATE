import React, { useState } from 'react';
import { X, Zap, Clock, Shield } from 'lucide-react';
import { VibePlace } from '../domains/d05_places';

interface CreateFlashModalProps {
  canCreate: boolean;
  places: VibePlace[];
  onClose: () => void;
}

export const CreateFlashModal: React.FC<CreateFlashModalProps> = ({
  canCreate,
  places,
  onClose
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState('secret_party');
  const [durationMins, setDurationMins] = useState('120');
  const [startsAtInput, setStartsAtInput] = useState(() => {
    const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60 * 1000);
    return local.toISOString().slice(0, 16);
  });
  const [placeId, setPlaceId] = useState('');
  const isAdmin = canCreate;
  const handleSubmit = (e: React.FormEvent) => e.preventDefault();

  return (
    <div className="fixed inset-0 z-50 bg-black/50 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
      <div className="w-full max-w-md bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 rounded-3xl p-6 shadow-2xl text-[#050505] dark:text-white space-y-5 relative">
        <button
          onClick={onClose}
          aria-label="Close Create Flash Modal"
          className="absolute top-4 right-4 text-[#050505] dark:text-neutral-400 hover:bg-[#E4E6EB] dark:hover:text-white p-2 rounded-full bg-[#EFEFEF] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center space-x-3">
          <div className="p-3 rounded-2xl bg-orange-50 dark:bg-orange-500/20 text-orange-700 dark:text-orange-400 border border-orange-200 dark:border-orange-500/40">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-black text-lg text-[#050505] dark:text-white">Create Flash Event</h3>
            <p className="text-xs text-[#65676B] dark:text-neutral-400">For Pro and Business accounts</p>
          </div>
        </div>

        {!isAdmin && (
          <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs flex items-center space-x-2">
            <Shield className="w-4 h-4 flex-shrink-0" />
            <span>Only verified Pro, Business or App Admin accounts can create Flash Events.</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-[#262626] dark:text-neutral-300">Event Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Secret Pop-up Gallery"
              className="w-full px-4 py-3 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 text-sm focus:outline-none focus:border-[#0866FF] dark:focus:border-orange-500 transition"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-[#262626] dark:text-neutral-300">Description & Rules</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="An exclusive underground installation..."
              rows={3}
              className="w-full px-4 py-3 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 text-sm focus:outline-none focus:border-[#0866FF] dark:focus:border-orange-500 transition resize-none"
              required
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="flash-start" className="text-xs font-bold uppercase tracking-wider text-[#262626] dark:text-neutral-300">Event Start Time</label>
            <input id="flash-start" type="datetime-local" value={startsAtInput}
              onChange={e => setStartsAtInput(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 text-[#050505] dark:text-white text-sm focus:outline-none focus:border-[#0866FF]"
              required />
            <p className="text-xs text-[#65676B] dark:text-neutral-400">Scheduled event publication is not available yet.</p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="flash-place" className="text-xs font-bold uppercase tracking-wider text-[#262626] dark:text-neutral-300">Event Place (optional)</label>
            <select id="flash-place" value={placeId} onChange={e => setPlaceId(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 text-[#050505] dark:text-white text-sm focus:outline-none focus:border-[#0866FF]">
              <option value="">No linked place</option>
              {places.map(place => <option key={place.id} value={place.id}>{place.title}</option>)}
            </select>
            <p className="text-xs text-[#65676B] dark:text-neutral-400">A linked place supplies real event location and available media.</p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-[#262626] dark:text-neutral-300">Category / Kind</label>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value)}
                className="w-full px-3 py-3 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 text-[#050505] dark:text-white text-xs focus:outline-none focus:border-[#0866FF] dark:focus:border-orange-500 transition"
              >
                <option value="secret_party">Secret Party</option>
                <option value="after_hours">After Hours</option>
                <option value="happy_hour">Happy Hour</option>
                <option value="limited_promo">Limited Promo</option>
                <option value="private_game">Private Game</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-[#262626] dark:text-neutral-300">Duration (Minutes)</label>
              <select
                value={durationMins}
                onChange={(e) => setDurationMins(e.target.value)}
                className="w-full px-3 py-3 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 text-[#050505] dark:text-white text-xs focus:outline-none focus:border-[#0866FF] dark:focus:border-orange-500 transition"
              >
                <option value="30">30 mins</option>
                <option value="60">60 mins</option>
                <option value="120">120 mins (2 hours)</option>
                <option value="360">360 mins (6 hours)</option>
              </select>
            </div>
          </div>

          <p role="status" className="text-xs text-[#65676B] dark:text-neutral-400">Flash Event creation is unavailable.</p>

          <div className="pt-2 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 hover:bg-[#E4E6EB] dark:hover:bg-neutral-700 text-[#050505] dark:text-white font-semibold text-xs transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white font-bold text-xs shadow-lg shadow-orange-500/30 transition cursor-pointer disabled:opacity-50"
            >
              Spawn Flash Event (unavailable)
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
