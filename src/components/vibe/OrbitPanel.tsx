import React from 'react';
import { Radio } from 'lucide-react';
import { UserProfile } from '../../domains/d02_users';
import { unfollowUser } from '../../domains/d03_social_graph';

interface OrbitPanelProps {
  user: UserProfile | null;
  setOrbitProfiles: React.Dispatch<React.SetStateAction<UserProfile[]>>;
  showToast: (msg: string) => void;
  activeSubTab: 'gossip' | 'drift' | 'vibes' | 'orbit' | 'echo' | 'pulls';
  orbitProfiles: UserProfile[];
  setSelectedProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

export function OrbitPanel({ user, setOrbitProfiles, showToast, activeSubTab, orbitProfiles, setSelectedProfile }: OrbitPanelProps) {
  const handleUnfollowOrbit = async (targetId: string, name: string) => {
    if (!user) return;
    const res = await unfollowUser(user.id, targetId);
    if (res.success) {
      setOrbitProfiles(prev => prev.filter(p => p.id !== targetId));
      showToast(`Removed @${name} from your Orbit.`);
    }
  };

  return (
    <>
      {/* ORBIT TAB CONTENT (D03 Outbound Follows) */}
      {activeSubTab === 'orbit' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <div className="space-y-0.5">
              <h3 className="font-bold text-xs text-orange-600 dark:text-orange-400 uppercase tracking-wider">YOUR ORBIT (D03 OUTBOUND)</h3>
              <p className="text-[11px] text-[#65676B] dark:text-neutral-400">
                Accounts you actively follow via ECHO. Following is directed and distinct from confirmed Vibes (ECHO never grants DMs).
              </p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-500/20 dark:text-orange-300 border dark:border-orange-500/30 font-bold whitespace-nowrap">
              {orbitProfiles.length} Orbiting
            </span>
          </div>

          {orbitProfiles.length > 0 ? (
            <div className="space-y-3">
              {orbitProfiles.map((g) => (
                <div key={g.id} className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
                  <div
                    onClick={() => setSelectedProfile(g)}
                    className="flex items-center space-x-3 min-w-0 cursor-pointer group"
                  >
                    <img src={g.avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80'} alt={g.full_name} className="w-12 h-12 rounded-full object-cover border border-[#DBDBDB] dark:border-orange-500/40 group-hover:border-[#0866FF] dark:group-hover:border-teal-400 transition" />
                    <div className="min-w-0">
                      <h4 className="font-bold text-sm text-[#050505] dark:text-white group-hover:text-[#0866FF] dark:group-hover:text-teal-400 transition truncate">{g.full_name}</h4>
                      <p className="text-xs text-[#65676B] dark:text-neutral-400 truncate">@{g.username}</p>
                      <p className="text-[11px] text-[#262626] dark:text-neutral-300 truncate mt-0.5">{g.district}</p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end space-y-2 flex-shrink-0">
                    <span className="text-[9px] px-2 py-0.5 rounded bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 font-bold border dark:border-amber-500/30">
                      {g.tier || g.role}
                    </span>
                    <button
                      onClick={() => handleUnfollowOrbit(g.id, g.username)}
                      className="px-3 py-1.5 rounded-xl bg-[#E4E6EB] hover:bg-[#D8DADF] text-[#050505] dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-neutral-300 font-semibold text-xs transition cursor-pointer"
                    >
                      Unfollow
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800 p-8 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
              <Radio className="w-8 h-8 text-orange-500/60 dark:text-orange-400/60 mx-auto" />
              <h4 className="font-bold text-xs text-[#050505] dark:text-white">Your Orbit is clear</h4>
              <p className="text-[11px] text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
                Tap ECHO on public profile cards to follow local legends and district explorers into your Orbit.
              </p>
            </div>
          )}
        </div>
      )}
    </>
  );
}
