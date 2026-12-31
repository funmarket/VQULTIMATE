import { Avatar } from '../Avatar';
import React, { useRef, useState, useEffect } from 'react';
import { Check, Users } from 'lucide-react';
import { fetchPublicProfileByHandle, UserProfile } from '../../domains/d02_profiles';
import { acceptConnectionPull, passConnectionPull, ConnectionPull } from '../../domains/d17_matching';

interface PullsPanelProps {
  user: UserProfile | null;
  refreshMatching: () => Promise<void>;
  matchingStatus: 'loading' | 'ready' | 'unavailable';
  showToast: (msg: string) => void;
  activeSubTab: 'gossip' | 'drift' | 'vibes' | 'orbit' | 'echo' | 'pulls';
  pendingPulls: ConnectionPull[];
  setSelectedProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

export function PullsPanel({ user, refreshMatching, matchingStatus, showToast, activeSubTab, pendingPulls, setSelectedProfile }: PullsPanelProps) {
  const owner = useRef(user?.id);
  owner.current = user?.id;
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [saving, setSaving] = useState<string | null>(null);
  const handleDecision = async (pullId: string, accept: boolean) => {
    if (!user || saving) return;
    const actor = user.id;
    setSaving(pullId);
    const res = await (accept ? acceptConnectionPull(pullId, actor) : passConnectionPull(pullId, actor));
    if (!mounted.current || owner.current !== actor) return;
    await refreshMatching();
    if (!mounted.current || owner.current !== actor) return;
    setSaving(null);
    if (res.success) showToast(accept ? 'Pull accepted. You now have a confirmed Vibe.' : 'Passed connection pull.');
    else showToast(res.error || 'Your answer could not be saved. Please try again.');
  };
  useEffect(() => { setSaving(null); }, [user?.id]);

  return (
    <>
      {/* PULLS TAB CONTENT (D17 Inbound Connection Pulls) */}
      {activeSubTab === 'pulls' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 flex items-center justify-between shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <div className="space-y-0.5">
              <h3 className="font-bold text-xs text-amber-700 dark:text-amber-400 uppercase tracking-wider">REQUESTS FOR YOU</h3>
              <p className="text-xs text-[#65676B] dark:text-neutral-400">
                Explorers inviting you into their Vibe squad. Accept establishes a confirmed Vibe.
              </p>
            </div>
            <span className="text-xs px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/20 dark:text-amber-300 border dark:border-amber-500/30 font-bold whitespace-nowrap">
              {matchingStatus === 'ready' || pendingPulls.length ? `${pendingPulls.length} Pending` : '—'}
            </span>
          </div>

          {matchingStatus === 'unavailable' && <p role="status" className="text-xs text-amber-600">Pulls unavailable. Last saved view shown. <button onClick={refreshMatching}>Retry</button></p>}
          {pendingPulls.length > 0 ? (
            <div className="space-y-3">
              {pendingPulls.map((p) => {
                const sender = p.sender_profile || {
                  username: 'explorer',
                  full_name: 'District Voyager',
                  avatar_url: ''
                };
                const senderAvatar = sender.avatar_url;
                return (
                  <div key={p.id} className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
                    <div className="flex items-center justify-between">
                      <div
                        onClick={async () => {
                          const profile = await fetchPublicProfileByHandle(sender.username);
                          if (profile) setSelectedProfile(profile);
                        }}
                        className="flex items-center space-x-3 cursor-pointer group"
                      >
                        <Avatar src={senderAvatar} alt={sender.full_name} className="w-12 h-12 rounded-full object-cover border border-[#DBDBDB] dark:border-amber-500/40 group-hover:border-[#0866FF] dark:group-hover:border-teal-400 transition" />
                        <div>
                          <h4 className="font-bold text-sm text-[#050505] dark:text-white group-hover:text-[#0866FF] dark:group-hover:text-teal-400 transition">{sender.full_name}</h4>
                          <p className="text-xs text-[#65676B] dark:text-neutral-400">@{sender.username}</p>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-500/10 px-2.5 py-1 rounded-full border dark:border-amber-500/30">
                        ✨ Pending Pull
                      </span>
                    </div>
                    {p.reason && (
                      <p className="text-xs text-[#262626] dark:text-neutral-300 italic bg-[#F0F2F5] dark:bg-neutral-950/60 p-2.5 rounded-xl border border-[#E4E6EB] dark:border-neutral-800">
                        &ldquo;{p.reason}&rdquo;
                      </p>
                    )}
                    <div className="flex space-x-2 pt-1">
                      <button
                        onClick={() => handleDecision(p.id, false)}
                        disabled={saving !== null}
                        className="flex-1 py-2 rounded-xl bg-[#E4E6EB] hover:bg-[#D8DADF] text-[#050505] dark:bg-neutral-800 dark:hover:bg-neutral-700 dark:text-neutral-300 font-bold text-xs transition cursor-pointer"
                      >
                        Pass
                      </button>
                      <button
                        onClick={() => handleDecision(p.id, true)}
                        disabled={saving !== null}
                        className="flex-2 py-2 rounded-xl bg-[#0866FF] dark:bg-gradient-to-r dark:from-teal-500 dark:to-emerald-600 text-white font-black text-xs shadow-sm dark:shadow-lg dark:shadow-teal-500/20 transition hover:opacity-90 flex items-center justify-center space-x-1 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>ACCEPT</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : matchingStatus === 'ready' ? (
            <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800 p-8 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
              <Users className="w-8 h-8 text-amber-500/60 dark:text-amber-400/60 mx-auto" />
              <h4 className="font-bold text-xs text-[#050505] dark:text-white">No pending connection pulls</h4>
              <p className="text-xs text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
                All connection invites reviewed. Browse district profiles to send outbound Vibe pulls.
              </p>
            </div>
          ) : matchingStatus === 'loading' ? <p role="status">Loading Pulls…</p> : null}
        </div>
      )}
    </>
  );
}
