import React from 'react';
import { Radio } from 'lucide-react';
import { UserProfile } from '../../domains/d02_users';
import { fetchOrbitProfiles, followUser } from '../../domains/d03_social_graph';

interface EchoPanelProps {
  user: UserProfile | null;
  setOrbitProfiles: React.Dispatch<React.SetStateAction<UserProfile[]>>;
  showToast: (msg: string) => void;
  activeSubTab: 'gossip' | 'drift' | 'vibes' | 'orbit' | 'echo' | 'pulls';
  echoProfiles: UserProfile[];
  setSelectedProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

export function EchoPanel({ user, setOrbitProfiles, showToast, activeSubTab, echoProfiles, setSelectedProfile }: EchoPanelProps) {
  const handleFollowBackEcho = async (targetId: string, name: string) => {
    if (!user) return;
    const res = await followUser(user.id, targetId);
    if (res.success) {
      fetchOrbitProfiles(user.id).then(setOrbitProfiles);
      showToast(`ECHO back successful! Followed @${name} into your Orbit.`);
    }
  };

  return (
    <>
      {/* ECHO TAB CONTENT (D03 Inbound Followers) */}
      {activeSubTab === 'echo' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <div className="space-y-0.5">
              <h3 className="font-bold text-xs text-purple-600 dark:text-purple-400 uppercase tracking-wider">ECHO FOLLOWERS (D03 INBOUND)</h3>
              <p className="text-[11px] text-[#65676B] dark:text-neutral-400">
                Explorers who are tuning into your profile and presence frequency.
              </p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-500/20 dark:text-purple-300 border dark:border-purple-500/30 font-bold whitespace-nowrap">
              {echoProfiles.length} Tuning In
            </span>
          </div>

          {echoProfiles.length > 0 ? (
            <div className="space-y-3">
              {echoProfiles.map((echo) => (
                <div key={echo.id} className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
                  <div
                    onClick={() => setSelectedProfile(echo)}
                    className="flex items-center space-x-3 cursor-pointer group"
                  >
                    <img src={echo.avatar_url || 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=300&q=80'} alt={echo.full_name} className="w-12 h-12 rounded-full object-cover border border-[#DBDBDB] dark:border-purple-500/40 group-hover:border-[#0866FF] dark:group-hover:border-teal-400 transition" />
                    <div>
                      <h4 className="font-bold text-sm text-[#050505] dark:text-white group-hover:text-[#0866FF] dark:group-hover:text-teal-400 transition">{echo.full_name}</h4>
                      <p className="text-xs text-[#65676B] dark:text-neutral-400">@{echo.username}</p>
                      <p className="text-[11px] text-[#262626] dark:text-neutral-300 mt-0.5">{echo.bio || echo.district}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleFollowBackEcho(echo.id, echo.username)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#0866FF] dark:bg-gradient-to-r dark:from-teal-500 dark:to-emerald-600 text-white font-bold text-xs shadow-sm dark:shadow transition cursor-pointer hover:opacity-90"
                  >
                    ECHO Back
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800 p-8 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
              <Radio className="w-8 h-8 text-purple-500/60 dark:text-purple-400/60 mx-auto" />
              <h4 className="font-bold text-xs text-[#050505] dark:text-white">No active Echo frequencies</h4>
              <p className="text-[11px] text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
                Broadcast your vibe or check in at high-intensity pulses to attract inbound explorers.
              </p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
