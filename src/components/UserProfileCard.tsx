import { Avatar } from './Avatar';
import React, { useState, useEffect } from 'react';
import { SafetyMenu } from './safety/SafetySheet';
import { useTranslation } from 'react-i18next';
import { X, Award, Shield, MapPin, Check, AlertCircle, Send, Users, Mail } from 'lucide-react';
import { UserProfile } from '../domains/d02_profiles';
import { followUser, unfollowUser, checkIsFollowing } from '../domains/d03_social_graph';
import { sendConnectionPull } from '../domains/d17_matching';
import { executeVqTransfer } from '../domains/d20_vq_ledger';
import { fetchMeetupsByUser } from '../domains/d10_activities';
import { PlaceMeetup } from '../domains/d10_activities';
import { MeetupCard } from './MeetupCard';
import { askForAccount } from '../domains/d01_auth';

interface UserProfileCardProps {
  profile: UserProfile;
  currentUser: UserProfile | null;
  onClose: () => void;
  onToast?: (message: string) => void;
  onMessage?: (profile: UserProfile) => void;
}

export const UserProfileCard: React.FC<UserProfileCardProps> = ({
  profile,
  currentUser,
  onClose,
  onToast,
  onMessage
}) => {
  const { t } = useTranslation();
  const [isFollowing, setIsFollowing] = useState(false);
  const [pullPending, setPullPending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  // Send VQ modal state
  const [isTransferOpen, setIsTransferOpen] = useState(false);
  const [transferAmount, setTransferAmount] = useState('50');
  const [transferMsg, setTransferMsg] = useState('');
  const [transferLoading, setTransferLoading] = useState(false);
  const [transferError, setTransferError] = useState<string | null>(null);

  const [userMeetups, setUserMeetups] = useState<PlaceMeetup[]>([]);

  const isSelf = currentUser?.id === profile.id || (currentUser?.username && currentUser.username === profile.username);

  const refreshFollow = () => {
    if (currentUser?.id && profile.id && !isSelf) {
      checkIsFollowing(currentUser.id, profile.id).then(setIsFollowing);
    }
  };

  useEffect(() => {
    refreshFollow();
  }, [currentUser, profile.id, isSelf]);

  useEffect(() => {
    if (profile.id) {
      fetchMeetupsByUser(profile.id).then(setUserMeetups);
    }
  }, [profile.id]);

  const handleEcho = async () => {
    setFeedbackError(null);
    if (!currentUser) {
      askForAccount();
      return;
    }
    if (isSelf) {
      setFeedbackError('Users cannot ECHO themselves.');
      return;
    }

    setLoading(true);
    if (isFollowing) {
      const res = await unfollowUser(currentUser.id, profile.id);
      if (res.success) {
        setIsFollowing(false);
        if (onToast) onToast(`Removed @${profile.username} from your Orbit.`);
      } else {
        setFeedbackError(res.error || 'Failed to unfollow.');
      }
    } else {
      const res = await followUser(currentUser.id, profile.id);
      if (res.success) {
        setIsFollowing(true);
        refreshFollow();
        if (onToast) onToast(`ECHO active! @${profile.username} added to your Orbit (one-way follow).`);
      } else {
        setFeedbackError(res.error || 'Failed to ECHO user.');
      }
    }
    setLoading(false);
  };

  const handlePull = async () => {
    setFeedbackError(null);
    if (!currentUser) {
      askForAccount();
      return;
    }
    if (isSelf) {
      setFeedbackError('Users cannot PULL themselves.');
      return;
    }

    setLoading(true);
    const res = await sendConnectionPull(currentUser.id, profile.id);
    if (res.success) {
      setPullPending(true);
      if (onToast) onToast(`Request sent to @${profile.username}. When they accept, you will have a confirmed Vibe.`);
    } else {
      setFeedbackError(res.error || 'Failed to send PULL.');
    }
    setLoading(false);
  };

  const handleMessage = () => {
    if (isSelf) return;
    if (!currentUser) {
      askForAccount();
      return;
    }
    onMessage?.(profile);
  };

  const handleSendVqSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError(null);
    if (!currentUser) {
      askForAccount();
      return;
    }
    if (isSelf) {
      setTransferError('You cannot send VQ to yourself.');
      return;
    }
    const amt = Number(transferAmount);
    if (isNaN(amt) || amt <= 0) {
      setTransferError('Please enter a valid positive VQ amount.');
      return;
    }

    setTransferLoading(true);
    const result = await executeVqTransfer({
      toUserId: profile.id,
      amount: amt,
      type: 'tip',
      description: transferMsg ? `Tip to @${profile.username}: ${transferMsg}` : `Tip to @${profile.username}`
    });
    setTransferLoading(false);

    if (!result.success) {
      setTransferError(result.error || 'Transfer failed.');
      return;
    }

    if (onToast) onToast(`Successfully sent ${amt} VQ to @${profile.username}!`);
    setIsTransferOpen(false);
    setTransferAmount('50');
    setTransferMsg('');
    onClose();
  };

  const avatar = profile.avatar_url && profile.avatar_url.trim() !== '' ? profile.avatar_url.trim() : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
      <div className="w-full max-w-sm bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 rounded-3xl overflow-hidden shadow-2xl text-[#050505] dark:text-white relative">
        {/* Close Button */}
        <button
          onClick={onClose}
          aria-label="Close Profile Card"
          className="absolute top-4 right-4 z-20 text-xs text-white/80 hover:text-white p-2 rounded-full bg-neutral-950/70 backdrop-blur-md border border-white/10 transition cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
        {!isSelf && <SafetyMenu className="absolute top-2.5 right-14 z-20 text-white drop-shadow" subject={{ type: 'profile', id: profile.id }} person={{ id: profile.id, label: `@${profile.username}` }} />}

        {/* Photo-First Hero Section */}
        <div className="relative aspect-[4/4.5] w-full bg-[#EFEFEF] dark:bg-neutral-950 overflow-hidden">
          <Avatar src={avatar} alt={profile.full_name} className="w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent dark:from-neutral-900 dark:via-neutral-900/40" />

          {/* Badges Overlay */}
          <div className="absolute top-4 left-4 flex flex-col space-y-1.5 z-10">
            {profile.role === 'admin' ? (
              <span className="px-3 py-1 rounded-full bg-orange-500/90 text-neutral-950 font-black text-xs uppercase tracking-wider backdrop-blur-md flex items-center space-x-1 shadow-lg">
                <Shield className="w-3 h-3" />
                <span>SOLE ADMIN</span>
              </span>
            ) : (
              <span className="px-3 py-1 rounded-full bg-neutral-900/80 text-amber-300 font-bold text-xs uppercase tracking-wider backdrop-blur-md border border-amber-500/30">
                {profile.role === 'guardian' ? 'GUARDIAN' : 'EXPLORER'}
              </span>
            )}
          </div>

          {/* Identity on photo */}
          <div className="absolute bottom-3 left-4 right-4 z-10 space-y-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <h3 className="min-w-0 font-black text-xl text-white tracking-tight drop-shadow-md break-words">
                {profile.full_name}
              </h3>
              {!isSelf && (
                <button
                  type="button"
                  onClick={handleMessage}
                  aria-label={t('profile.messageUser', { username: profile.username })}
                  className="shrink-0 w-10 h-10 flex items-center justify-center rounded-full bg-neutral-950/70 backdrop-blur-md border border-white/10 text-white/90 hover:text-white hover:bg-neutral-950/85 transition cursor-pointer"
                >
                  <Mail className="w-4 h-4" />
                </button>
              )}
            </div>
            <p className="text-xs text-teal-300 font-mono drop-shadow">@{profile.username}</p>
          </div>
        </div>

        {/* Profile Details */}
        <div className="p-5 space-y-4">
          {/* VQ Balance Badge & Send VQ Button row */}
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center space-x-2 flex-wrap gap-y-1">

              {!isSelf && (
                <button
                  type="button"
                  onClick={() => {
                    if (!currentUser) {
                      askForAccount();
                      return;
                    }
                    setIsTransferOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-full bg-[#E7F3FF] dark:bg-teal-500/10 hover:bg-[#DCEBFF] dark:hover:bg-teal-500/20 text-[#075CE5] dark:text-teal-300 border border-[#0866FF]/30 dark:border-teal-500/50 font-bold text-xs flex items-center space-x-1.5 transition cursor-pointer shadow-xs dark:shadow"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send VQ</span>
                </button>
              )}
            </div>

            {typeof profile.trust_score === 'number' && (
              <span className="text-xs text-teal-700 dark:text-teal-300 font-bold flex items-center space-x-1 bg-teal-50 dark:bg-teal-500/10 px-3 py-1 rounded-xl border border-teal-200 dark:border-teal-500/30">
                <Award className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>Trust {profile.trust_score}%</span>
              </span>
            )}
          </div>

          {profile.bio && (
            <p className="text-xs text-[#262626] dark:text-neutral-300 italic bg-[#F0F2F5] dark:bg-neutral-950/80 p-3 rounded-2xl border border-[#DBDBDB] dark:border-neutral-800 leading-relaxed">
              &ldquo;{profile.bio}&rdquo;
            </p>
          )}

          {profile.interests && profile.interests.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {profile.interests.map(tag => (
                <span key={tag} className="px-2 py-1 text-xs rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-[#EFEFEF] dark:bg-neutral-800 text-[#262626] dark:text-neutral-300">{tag}</span>
              ))}
            </div>
          )}

          <div className="text-xs text-[#65676B] dark:text-neutral-400 flex items-center justify-between px-1">
            <span className="flex items-center space-x-1">
              <MapPin className="w-3.5 h-3.5 text-[#075CE5] dark:text-orange-400" />
              <span>{profile.city || profile.district || 'Location not provided'}</span>
            </span>
            <span className="text-[#65676B] dark:text-neutral-400 text-xs">
              ECHO = Follow • PULL = Request Vibe
            </span>
          </div>

          {feedbackError && (
            <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-400 flex items-center space-x-1.5 animate-fadeIn">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{feedbackError}</span>
            </div>
          )}

          {/* Active & Upcoming Spot Meetups */}
          {userMeetups.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[#E4E6EB] dark:border-neutral-800/80">
              <div className="flex items-center justify-between text-xs font-bold text-[#65676B] dark:text-neutral-400 uppercase tracking-wider px-0.5">
                <span className="flex items-center gap-1.5 text-[#075CE5] dark:text-blue-400 font-black">
                  <Users className="w-3.5 h-3.5" />
                  <span>Spot Gatherings ({userMeetups.length})</span>
                </span>
              </div>
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {userMeetups.map((m) => (
                  <MeetupCard key={m.id} meetup={m} currentUser={currentUser} compact />
                ))}
              </div>
            </div>
          )}

          {/* Action Buttons: Left = ECHO (D03), Right = PULL (D17) */}
          {isSelf ? (
            <div className="p-2.5 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 text-center text-xs text-[#65676B] dark:text-neutral-400 font-semibold">
              This is your public explorer profile.
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 pt-1">
              {/* ECHO Button (Left) = D03 one-way follow */}
              <button
                onClick={handleEcho}
                disabled={loading}
                className={`flex-1 font-mono text-xs font-black uppercase tracking-wider py-2.5 px-4 rounded-xl border transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 ${
                  isFollowing
                    ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/60 shadow-sm dark:shadow-[0_0_15px_rgba(168,85,247,0.2)]'
                    : 'border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10'
                }`}
                title="ECHO: One-way follow into your Orbit. Mutual ECHO lets messages skip the request."
              >
                {isFollowing ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>ECHOED</span>
                  </>
                ) : (
                  <span>ECHO</span>
                )}
              </button>

              {/* PULL Button (Right) = D17 pending connection request */}
              <button
                onClick={handlePull}
                disabled={loading || pullPending}
                className={`flex-1 font-mono text-xs font-black uppercase tracking-wider py-2.5 px-4 rounded-xl border transition-all cursor-pointer flex items-center justify-center gap-1.5 active:scale-95 ${
                  pullPending
                    ? 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border-rose-300 dark:border-rose-500/60 shadow-sm dark:shadow-[0_0_15px_rgba(244,63,94,0.2)] cursor-default'
                    : 'border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/10'
                }`}
                title="Ask to connect. When they accept, you will have a confirmed Vibe."
              >
                {pullPending ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>PULLED</span>
                  </>
                ) : (
                  <span>PULL</span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Send VQ Sub-Modal */}
      {isTransferOpen && (
        <div className="fixed inset-0 z-60 bg-black/50 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
          <div className="w-full max-w-xs bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 rounded-3xl p-5 space-y-4 shadow-2xl text-[#050505] dark:text-white">
            <div className="flex items-center justify-between border-b border-[#E4E6EB] dark:border-neutral-800 pb-3">
              <h3 className="font-bold text-sm flex items-center space-x-2">
                <Send className="w-4 h-4 text-[#075CE5] dark:text-teal-400" />
                <span>Send VQ to @{profile.username}</span>
              </h3>
              <button aria-label="Close" onClick={() => setIsTransferOpen(false)} className="p-1.5 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 text-[#65676B] dark:text-neutral-400 hover:text-[#050505] dark:hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSendVqSubmit} className="space-y-3">
              {transferError && (
                <div className="p-2 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-400 flex items-center space-x-1.5">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{transferError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#262626] dark:text-neutral-300 mb-1">Amount (VQ) *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={transferAmount}
                  onChange={(e) => setTransferAmount(e.target.value)}
                  placeholder="e.g. 50"
                  className="w-full bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF] dark:focus:border-teal-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#262626] dark:text-neutral-300 mb-1">Optional Message</label>
                <input
                  type="text"
                  value={transferMsg}
                  onChange={(e) => setTransferMsg(e.target.value)}
                  placeholder="Great exploration vibe!"
                  className="w-full bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF] dark:focus:border-teal-500"
                />
              </div>

              <div className="pt-2 flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setIsTransferOpen(false)}
                  className="px-3.5 py-2 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 text-xs font-bold text-[#050505] dark:text-neutral-300 hover:bg-[#E4E6EB] dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={transferLoading}
                  className="px-4 py-2 rounded-xl bg-[#0866FF] hover:bg-[#075CE5] dark:bg-gradient-to-r dark:from-teal-500 dark:to-cyan-600 text-white dark:text-neutral-950 font-black text-xs hover:opacity-95 transition cursor-pointer shadow-sm dark:shadow-lg disabled:opacity-50"
                >
                  {transferLoading ? 'Transferring...' : 'Send VQ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
