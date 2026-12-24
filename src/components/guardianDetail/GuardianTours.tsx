import React, { useState } from 'react';
import { Calendar, Clock, MapPin } from 'lucide-react';
import type { VibeGuardian, CulturalTrail, CommunityTrail } from '../../domains/d06_trails';
import { askForAccount, type UserProfile } from '../../domains/d01_auth';
import { requestTourReservation } from '../../domains/d08_tours';

export function GuardianTours({ guardian, currentUser, trails, onToast, onReserveTour }: {
  guardian: VibeGuardian;
  currentUser: UserProfile | null;
  trails: CulturalTrail[];
  onToast?: (message: string) => void;
  onReserveTour?: (tour: CommunityTrail) => void;
}) {
  // In-modal quick reservation state
  const [bookingTour, setBookingTour] = useState<CommunityTrail | null>(null);
  const [bookingDate, setBookingDate] = useState('');
  const [bookingTime, setBookingTime] = useState('10:00');
  const [bookingParty, setBookingParty] = useState(2);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(false);

  // Tours resolution
  const guardianTours = trails.filter(
    t => (t.isTour || (t.guardian_name || '').toLowerCase() === guardian.name.toLowerCase() ||
         (t.guardian_handle && t.guardian_handle.toLowerCase() === guardian.handle.toLowerCase()) ||
         guardian.curated_trail_ids?.includes(t.id) ||
         t.id === guardian.offeredTrailId)
  );

  // If no explicitly filtered tours exist, construct canonical display representation
  const displayTours: CommunityTrail[] = guardianTours.length > 0 ? guardianTours : [
    {
      id: guardian.offeredTrailId || `tour_${guardian.id}_default`,
      title: guardian.offeredTrailTitle || 'Epic Carthage Fortress & Byrsa Hill Heritage Expedition',
      story: guardian.bio || 'Private in-depth historical expedition exploring ancient Punic ruins, Roman baths, and legendary fortress ramparts.',
      description: guardian.bio || 'Private in-depth historical expedition exploring ancient Punic ruins, Roman baths, and legendary fortress ramparts.',
      city: guardian.city || 'Tunis / Carthage',
      category: 'Heritage Tour',
      vibeTags: ['History', 'Culture'],
      imageUrl: guardian.avatarUrl || guardian.avatar_url || 'https://images.unsplash.com/photo-1548013146-72479768bada?q=80&w=600&auto=format&fit=crop',
      durationHours: 3.0,
      stopsCount: 4,
      flowSequence: ['Morning', 'Afternoon'],
      authorName: guardian.name,
      authorHandle: guardian.handle,
      authorAvatarUrl: guardian.avatarUrl || guardian.avatar_url || '',
      isTour: true,
      pricePerPerson: guardian.hourlyRate || 50,
      currency: guardian.currency || 'USD',
      createdAt: new Date().toISOString(),
      stops: [
        {
          id: 'stop_start',
          name: 'Byrsa Hill Acropolium Gates',
          address: 'Byrsa Hill Acropolium Gates, Carthage',
          vibeNote: 'Initial meeting point and fortress summit view.',
          timeOfDay: 'Morning',
          durationMinutes: 60
        }
      ]
    }
  ];

  const handleBookSlot = (tour: CommunityTrail) => {
    if (onReserveTour) {
      onReserveTour(tour);
      return;
    }
    setBookingTour(tour);
    setBookingSuccess(false);
  };

  const handleConfirmReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      askForAccount();
      return;
    }
    if (!bookingTour) return;
    setBookingSubmitting(true);
    try {
      await requestTourReservation({
        tourId: bookingTour.id,
        date: bookingDate,
        time: bookingTime,
        partySize: bookingParty,
        note: 'Requested directly from Guardian Profile'
      });
      setBookingSuccess(true);
      onToast?.('Tour reservation requested! Guide will respond to confirm.');
      setTimeout(() => {
        setBookingTour(null);
        setBookingSuccess(false);
      }, 2000);
    } catch (err) {
      onToast?.(err instanceof Error ? err.message : 'Reservation request failed.');
    } finally {
      setBookingSubmitting(false);
    }
  };

  return (
    <div className="p-6 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-[#050505] dark:text-zinc-300">
          <Calendar className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#050505] dark:text-zinc-300">
            PRE-MADE BOOKABLE TOURS
          </span>
        </div>
        <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
          Direct Reservation
        </span>
      </div>

      {/* Tour Cards */}
      <div className="space-y-3">
        {displayTours.map((tour) => (
          <div
            key={tour.id}
            className="rounded-2xl bg-[#FAFAFA] dark:bg-zinc-900/50 border border-[#E4E6EB] dark:border-zinc-800/80 p-4 space-y-3 transition hover:border-[#DBDBDB] dark:hover:border-zinc-700"
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-sm sm:text-base font-bold text-[#050505] dark:text-white leading-snug">
                {tour.title}
              </h3>
              <span className="px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold shrink-0">
                ${tour.pricePerPerson || 50} / hour
              </span>
            </div>

            <p className="text-xs text-[#65676B] dark:text-zinc-400 leading-relaxed">
              {tour.story || tour.description || 'Private in-depth historical expedition exploring ancient Punic ruins, Roman baths, and legendary fortress ramparts.'}
            </p>

            <div className="flex items-center gap-4 text-xs pt-1 flex-wrap">
              <div className="flex items-center gap-1.5 text-purple-700 dark:text-purple-300 font-medium">
                <Clock className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
                <span>{tour.durationHours || 3.0} hours</span>
              </div>
              <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-medium">
                <MapPin className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span className="truncate max-w-[200px]">{tour.stops?.[0]?.address || tour.city || 'Byrsa Hill Acropolium Gates, Carthage'}</span>
              </div>
            </div>

            {/* Direct Book Button */}
            <button
              onClick={() => handleBookSlot(tour)}
              className="w-full py-3 rounded-xl bg-[#f5a623] hover:bg-[#e0961b] text-neutral-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 active:scale-98 transition cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-neutral-950" />
              <span>BOOK TOUR SLOT</span>
            </button>
          </div>
        ))}
      </div>

      {/* Quick in-modal reservation drawer if booking active */}
      {bookingTour && (
        <form onSubmit={handleConfirmReservation} className="p-4 rounded-2xl bg-[#F0F2F5] dark:bg-zinc-950 border border-amber-300 dark:border-amber-500/40 space-y-3 animate-in fade-in">
          <div className="flex items-center justify-between pb-1 border-b border-[#DBDBDB] dark:border-zinc-900">
            <span className="text-xs font-bold text-amber-700 dark:text-amber-300">Reserve Slot: {bookingTour.title}</span>
            <button type="button" onClick={() => setBookingTour(null)} className="text-[#65676B] dark:text-zinc-400 hover:text-[#050505] dark:hover:text-white text-xs">Cancel</button>
          </div>
          {bookingSuccess ? (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-bold py-2">✓ Reservation request submitted! Awaiting guide confirmation.</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="text-xs text-[#65676B] dark:text-zinc-400 block mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={bookingDate}
                    onChange={e => setBookingDate(e.target.value)}
                    className="w-full bg-white dark:bg-zinc-900 border border-[#DBDBDB] dark:border-zinc-800 rounded-lg p-2 text-[#050505] dark:text-white text-xs outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#65676B] dark:text-zinc-400 block mb-1">Time</label>
                  <input
                    type="time"
                    required
                    value={bookingTime}
                    onChange={e => setBookingTime(e.target.value)}
                    className="w-full bg-white dark:bg-zinc-900 border border-[#DBDBDB] dark:border-zinc-800 rounded-lg p-2 text-[#050505] dark:text-white text-xs outline-none focus:border-amber-500"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={bookingSubmitting}
                className="w-full py-2.5 rounded-xl bg-amber-500 text-black font-bold text-xs uppercase"
              >
                {bookingSubmitting ? 'Sending Request...' : 'Confirm Request'}
              </button>
            </>
          )}
        </form>
      )}
    </div>
  );
}
