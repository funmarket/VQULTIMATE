import { Users } from 'lucide-react';
import { askForAccount, type UserProfile } from '../../domains/d01_auth';
import type { VibePlace } from '../../domains/d05_places';
import type { PlaceMeetup } from '../../domains/d10_activities';
import { CloseDetails } from './CloseDetails';
import {GatheringCommunicationButton} from '../messaging/GatheringCommunication';

export function MeetupsTab({ place, user, meetups, meetupStatus, onHost, onRsvp, rsvpPending, rsvpError, onClose,hasMore,loadingMore,onLoadMore }: {
  place: VibePlace;
  user: UserProfile | null;
  meetups: PlaceMeetup[];
  meetupStatus: 'ready'|'loading'|'unavailable';
  onHost: () => void;
  onRsvp: (meetupId: string, attending: boolean) => void;
  rsvpPending: string | null;
  rsvpError: string | null;
  onClose: () => void;
  hasMore?:boolean;loadingMore?:boolean;onLoadMore?:()=>void;
}) {
  return (
    <div className="space-y-4 pt-1">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold uppercase tracking-wider text-[#65676B] dark:text-neutral-400">
          Spot Gatherings & Circles
        </h4>
        <button
          type="button"
          onClick={onHost}
          className="text-xs font-bold text-[#075CE5] dark:text-blue-400 hover:text-[#075CE5] dark:hover:text-blue-300 transition flex items-center gap-1 cursor-pointer"
        >
          + Host Meetup
        </button>
      </div>

      {rsvpError && <p role="alert">{rsvpError}</p>}
      {meetupStatus==='loading' ? <p>Loading gatherings…</p> : meetupStatus==='unavailable' && meetups.length===0 ? <p role="alert">Gatherings unavailable.</p> : meetups.length === 0 ? (
        <div className="rounded-2xl bg-[#FAFAFA] dark:bg-neutral-900/60 border border-[#E4E6EB] dark:border-neutral-800/80 p-6 text-center space-y-3">
          <Users className="w-8 h-8 text-[#65676B] dark:text-neutral-400 mx-auto" />
          <h4 className="font-bold text-sm text-[#050505] dark:text-white">No active meetups scheduled</h4>
          <p className="text-xs text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
            Be the first to rally the squad at {place.title}! Host an open hangout, casual study session, or coffee crawl.
          </p>
          <button
            type="button"
            onClick={onHost}
            className="py-2 px-4 rounded-xl text-xs font-bold bg-[#0866FF] dark:bg-blue-600 text-white hover:bg-[#075CE5] dark:hover:bg-blue-500 transition shadow-md cursor-pointer"
          >
            + Organize Meetup at {place.title}
          </button>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {meetupStatus==='unavailable' && <p role="alert">Gatherings unavailable. Last saved view shown.</p>}
          {meetups.map((m) => {
            const isAttending = user?.id ? (m.is_attending??m.attendee_ids.includes(user.id)) : false;
            const isHost = user?.id && m.host_user_id === user.id;

            return (
              <div
                key={m.id}
                className="p-3.5 bg-[#FAFAFA] dark:bg-neutral-900/80 border border-[#E4E6EB] dark:border-neutral-800 rounded-xl space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      {m.is_live_checkin && (
                        <span className="px-1.5 py-0.5 rounded text-xs font-black uppercase bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                          LIVE NOW
                        </span>
                      )}
                      <h5 className="text-sm font-bold text-[#050505] dark:text-white">{m.title}</h5>
                    </div>
                    <p className="text-xs text-[#65676B] dark:text-neutral-400 mt-0.5">
                      Hosted by <span className="text-[#050505] dark:text-neutral-200 font-semibold">{m.host_name}</span>
                      {!m.is_live_checkin && ` • ${new Date(m.scheduled_at).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`}
                    </p>
                  </div>
                  <span className="text-xs px-2 py-0.5 rounded-md bg-[#EFEFEF] dark:bg-neutral-800 text-[#050505] dark:text-neutral-300 font-bold shrink-0">
                    {(m.attendee_count ?? m.attendee_ids.length)} going
                  </span>
                </div>

                {m.description && (
                  <p className="text-xs text-[#262626] dark:text-neutral-300 italic">{m.description}</p>
                )}

                <GatheringCommunicationButton kind="activity" id={m.id} title={m.title} profileId={user?.id} eligible={Boolean(isHost||isAttending)}/>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-[#65676B] dark:text-neutral-400">
                    {isHost ? 'You are host' : isAttending ? 'You are attending' : 'Open to everyone'}
                  </span>
                  {!isHost && (
                    <button
                      type="button"
                      disabled={!!rsvpPending || (!isAttending && Date.parse(m.expires_at)<=Date.now())}
                      onClick={() => user ? onRsvp(m.id, !isAttending) : askForAccount()}
                      className={`text-xs px-3 py-1 rounded-lg font-bold transition cursor-pointer ${
                        isAttending
                          ? 'bg-[#EFEFEF] dark:bg-neutral-800 text-[#050505] dark:text-neutral-300 hover:bg-[#E4E6EB] dark:hover:bg-neutral-700'
                          : 'bg-[#0866FF] dark:bg-blue-600 text-white hover:bg-[#075CE5] dark:hover:bg-blue-500 shadow-sm'
                      }`}
                    >
                      {isAttending ? 'Leave' : Date.parse(m.expires_at)<=Date.now() ? 'Ended' : 'RSVP / Join'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {hasMore&&onLoadMore&&<button type="button" disabled={loadingMore} onClick={onLoadMore} className="w-full rounded-lg border p-2 font-semibold text-xs disabled:opacity-60">{loadingMore?'Loading…':'Load more gatherings'}</button>}
      <CloseDetails onClose={onClose} />
    </div>
  );
}
