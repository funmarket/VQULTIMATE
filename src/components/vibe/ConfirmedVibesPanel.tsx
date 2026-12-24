import React from 'react';
import { MessageCircle, Users } from 'lucide-react';
import { fetchPublicProfileByHandle, UserProfile } from '../../domains/d02_users';
import { ConfirmedVibe } from '../../domains/d17_matching';
import { checkDmAuthorization, fetchDirectMessages, DirectMessage } from '../../domains/d14_messaging';

interface ConfirmedVibesPanelProps {
  setDmAuthError: React.Dispatch<React.SetStateAction<string | null>>;
  user: UserProfile | null;
  showToast: (msg: string) => void;
  setActiveChatUser: React.Dispatch<React.SetStateAction<{ id: string; name: string; handle: string; avatar: string } | null>>;
  setChatMessages: React.Dispatch<React.SetStateAction<DirectMessage[]>>;
  activeSubTab: 'gossip' | 'drift' | 'vibes' | 'orbit' | 'echo' | 'pulls';
  confirmedVibes: ConfirmedVibe[];
  setSelectedProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

export function ConfirmedVibesPanel({ setDmAuthError, user, showToast, setActiveChatUser, setChatMessages, activeSubTab, confirmedVibes, setSelectedProfile }: ConfirmedVibesPanelProps) {
  // D14 Direct Message Flow with strict invariant: ECHO never grants DMs
  const handleOpenChat = async (targetUser: { id: string; name: string; handle: string; avatar: string }) => {
    setDmAuthError(null);
    if (!user) {
      showToast('Authentication required before starting conversations.');
      return;
    }

    const authCheck = await checkDmAuthorization(user.id, targetUser.id);
    if (!authCheck.authorized) {
      setDmAuthError(authCheck.reason || 'D14 1:1 DMs require an accepted D17 confirmed Vibe.');
      setActiveChatUser(targetUser);
      setChatMessages([]);
      return;
    }

    setActiveChatUser(targetUser);
    const msgs = await fetchDirectMessages(user.id, targetUser.id);
    setChatMessages(msgs);
  };

  return (
    <>
      {/* VIBES TAB CONTENT (D17 Confirmed Vibes Squad) */}
      {activeSubTab === 'vibes' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <div className="space-y-0.5">
              <h3 className="font-bold text-xs text-[#0866FF] dark:text-teal-400 uppercase tracking-wider">CONFIRMED VIBES SQUAD (D17)</h3>
              <p className="text-[11px] text-[#65676B] dark:text-neutral-400">
                Only confirmed mutual Vibes unlock ordinary 1:1 personal messaging (SOC-002).
              </p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-[#E7F3FF] text-[#0866FF] border border-[#0866FF]/20 dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/30 font-bold whitespace-nowrap">
              {confirmedVibes.length} Confirmed
            </span>
          </div>

          {confirmedVibes.length > 0 ? (
            <div className="space-y-3">
              {confirmedVibes.map((v) => {
                const partnerId = v.user_1_id === user?.id ? v.user_2_id : v.user_1_id;
                const partnerProfile = {
                  id: partnerId,
                  name: v.partner_profile?.full_name || 'Matched Explorer',
                  handle: v.partner_profile?.username || 'explorer',
                  avatar: (v.partner_profile?.avatar_url && v.partner_profile.avatar_url.trim() !== '') ? v.partner_profile.avatar_url : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80'
                };
                return (
                  <div key={v.id} className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
                    <div
                      onClick={async () => {
                        const profile = await fetchPublicProfileByHandle(partnerProfile.handle);
                        if (profile) setSelectedProfile(profile);
                      }}
                      className="flex items-center space-x-3 cursor-pointer group"
                    >
                      <img src={partnerProfile.avatar} alt={partnerProfile.name} className="w-12 h-12 rounded-full object-cover border border-[#DBDBDB] dark:border-teal-500/40 group-hover:border-[#0866FF] dark:group-hover:border-teal-400 transition" />
                      <div>
                        <h4 className="font-bold text-sm text-[#050505] dark:text-white group-hover:text-[#0866FF] dark:group-hover:text-teal-400 transition">{partnerProfile.name}</h4>
                        <p className="text-xs text-[#65676B] dark:text-neutral-400">@{partnerProfile.handle}</p>
                        <span className="text-[10px] text-amber-600 dark:text-amber-300 font-medium">⚡ Cultural Explorer • Unlocked</span>
                      </div>
                    </div>
                    <div className="flex flex-col items-end space-y-2">
                      <span className="text-[10px] font-bold text-[#0866FF] bg-[#E7F3FF] border-[#0866FF]/20 dark:text-teal-400 dark:bg-teal-500/10 px-2 py-0.5 rounded border dark:border-teal-500/20">
                        ✨ {v.vibe_score || 95}% Vibe
                      </span>
                      <button
                        onClick={() => handleOpenChat(partnerProfile)}
                        className="px-3 py-1.5 rounded-xl bg-[#0866FF] hover:bg-[#075CE5] text-white dark:bg-teal-500 dark:hover:bg-teal-600 dark:text-neutral-950 font-black text-xs shadow transition flex items-center space-x-1 cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Chat</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800 p-8 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
              <Users className="w-8 h-8 text-[#0866FF]/60 dark:text-teal-400/60 mx-auto" />
              <h4 className="font-bold text-xs text-[#050505] dark:text-white">No confirmed mutual vibes yet</h4>
              <p className="text-[11px] text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
                Send PULLs to explorers in your sector. Once they accept, your mutual vibe unlocks direct 1:1 DMs (SOC-002).
              </p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
