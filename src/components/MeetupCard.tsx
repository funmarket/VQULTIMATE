import React, { useState, useEffect, useRef } from 'react';
import { Avatar } from './Avatar';
import {GatheringCommunicationButton} from './messaging/GatheringCommunication';
import { SafetyMenu } from './safety/SafetySheet';
import { Users, MapPin, Calendar, Radio, Check, UserPlus } from 'lucide-react';
import { PlaceMeetup } from '../domains/d10_activities';
import { setMeetupRsvp } from '../domains/d10_activities';
import { UserProfile } from '../domains/d01_auth';
import { askForAccount } from '../domains/d01_auth';

interface MeetupCardProps {
  meetup: PlaceMeetup;
  currentUser: UserProfile | null;
  onRsvpChanged?: () => void;
  compact?: boolean;
}

export const MeetupCard: React.FC<MeetupCardProps> = ({
  meetup,
  currentUser,
  onRsvpChanged,
  compact = false
}) => {
  const scope = JSON.stringify([meetup.id, currentUser?.id]);
  const current = useRef(scope); current.current = scope;
  const alive = useRef(false);
  const [saved, setSaved] = useState<{ scope: string; attending: boolean; count: number } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ scope: string; message: string } | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setSaved(null); setPending(null); setFailure(null); }, [scope]);
  useEffect(() => { setSaved(null); }, [meetup]);
  const attending = saved?.scope === scope ? saved.attending : !!currentUser?.id && meetup.attendee_ids.includes(currentUser.id);
  const attendeeCount = saved?.scope === scope ? saved.count : (meetup.attendee_count ?? meetup.attendee_ids.length);
  const submitting = pending === scope;

  const isHost = currentUser?.id && (
    meetup.host_user_id === currentUser.id ||
    meetup.host_user_id === currentUser.id.replace(/^usr_/, '') ||
    'usr_' + meetup.host_user_id === currentUser.id
  );

  const handleToggleRsvp = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentUser?.id) { askForAccount(); return; }
    if (isHost || submitting) return;

    setPending(scope); setFailure(null);
    const res = await setMeetupRsvp(meetup.id, currentUser.id, !attending);
    if (!alive.current || current.current !== scope) return;
    if (res.success) {
      setSaved({ scope, attending: res.isAttending, count: res.attendeeCount });
      if (onRsvpChanged) onRsvpChanged();
    } else setFailure({ scope, message: res.error });
    setPending(null);
  };

  const formattedDate = meetup.is_live_checkin
    ? 'Happening Right Now'
    : new Date(meetup.scheduled_at).toLocaleDateString([], {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });

  return (
    <div className="rounded-2xl bg-white dark:bg-[#0e1422] border border-[#DBDBDB] dark:border-neutral-800 hover:border-[#0866FF]/40 dark:hover:border-blue-500/40 transition p-4 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-lg relative overflow-hidden">
      {/* Top Banner / Badges */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="px-2.5 py-0.5 rounded-md bg-[#E7F3FF] dark:bg-blue-500/10 text-[#075CE5] dark:text-blue-400 border border-[#0866FF]/25 dark:border-blue-500/30 text-xs font-black uppercase tracking-wider flex items-center gap-1">
            <Users className="w-3 h-3" />
            SPOT MEETUP
          </span>
          {meetup.is_live_checkin ? (
            <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/40 text-xs font-black uppercase tracking-wider flex items-center gap-1 animate-pulse">
              <Radio className="w-2.5 h-2.5" /> LIVE NOW
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-md bg-[#EFEFEF] dark:bg-neutral-800 text-[#262626] dark:text-neutral-300 text-xs font-semibold flex items-center gap-1">
              <Calendar className="w-2.5 h-2.5 text-[#075CE5] dark:text-blue-400" /> {formattedDate}
            </span>
          )}
        </div>

        <span className="text-xs font-bold text-[#65676B] dark:text-neutral-400 bg-[#EFEFEF] dark:bg-neutral-900 px-2 py-0.5 rounded-lg border border-[#DBDBDB] dark:border-neutral-800 shrink-0">
          👥 {attendeeCount} going
        </span>
        {meetup.host_user_id !== currentUser?.id && <SafetyMenu className="-my-3 -me-2 text-[#65676B] dark:text-neutral-400" subject={{ type: 'meetup', id: meetup.id }} person={{ id: meetup.host_user_id, label: meetup.host_name }} />}
      </div>

      {/* Meetup Title & Description */}
      <div>
        <h4 className="text-base font-bold text-[#050505] dark:text-white tracking-tight leading-snug">
          {meetup.title}
        </h4>
        {meetup.description && (
          <p className="text-xs text-[#262626] dark:text-neutral-300 mt-1 line-clamp-2 italic">
            "{meetup.description}"
          </p>
        )}
      </div>

      {/* Spot Location */}
      <div className="flex items-start gap-1.5 text-xs text-[#65676B] dark:text-neutral-400 pt-0.5">
        <MapPin className="w-3.5 h-3.5 text-[#075CE5] dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <span className="font-semibold text-[#050505] dark:text-neutral-200">{meetup.place_title}</span>
          {meetup.lat === null || meetup.lng === null ? <span className="block">Venue location unavailable</span> : null}
          {meetup.place_address && (
            <span className="text-[#65676B] dark:text-neutral-400 truncate block text-xs">
              {meetup.place_address}
            </span>
          )}
        </div>
      </div>

      {failure?.scope === scope && <p role="alert">{failure.message}</p>}
      <GatheringCommunicationButton kind="activity" id={meetup.id} title={meetup.title} profileId={currentUser?.id} eligible={Boolean(isHost||attending)}/>
      {/* Bottom Host & RSVP Row */}
      <div className="flex items-center justify-between pt-2 border-t border-[#E4E6EB] dark:border-neutral-800/80 text-xs">
        <div className="flex items-center gap-2">
          <Avatar
            src={meetup.host_avatar}
            alt={meetup.host_name}
            className="w-5 h-5 rounded-full object-cover border border-[#DBDBDB] dark:border-blue-400/30"
          />
          <span className="text-[#65676B] dark:text-neutral-400 text-xs">
            Organized by <strong className="text-[#050505] dark:text-neutral-200">@{meetup.host_name}</strong>
          </span>
        </div>

        {isHost ? (
          <span className="px-3 py-1 rounded-lg text-xs font-bold bg-[#E7F3FF] dark:bg-neutral-800 text-[#075CE5] dark:text-blue-300 border border-[#0866FF]/20 dark:border-blue-500/20">
            Host
          </span>
        ) : (
          <button
            type="button"
            onClick={handleToggleRsvp}
            disabled={submitting || (!attending && Date.parse(meetup.expires_at) <= Date.now())}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer active:scale-95 ${
              attending
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/40 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-200 dark:hover:border-rose-500/40'
                : 'bg-[#0866FF] hover:bg-[#075CE5] dark:bg-blue-600 text-white dark:hover:bg-blue-500 shadow-sm dark:shadow-md dark:shadow-blue-600/30'
            }`}
          >
            {attending ? (
              <>
                <Check className="w-3 h-3" />
                <span>Leave</span>
              </>
            ) : (
              <>
                <UserPlus className="w-3 h-3" />
                <span>{Date.parse(meetup.expires_at)<=Date.now() ? 'Ended' : 'RSVP / Join'}</span>
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
};
