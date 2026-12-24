import React, { useState } from 'react';
import { UserProfile } from '../../domains/d02_profiles';
import { getOrCreateDriftAlias, DriftRoom, DriftAlias } from '../../domains/d15_drift';
import { askForAccount } from '../../domains/d01_auth';

interface DriftPanelProps {
  user: UserProfile | null;
  showToast: (msg: string) => void;
  effectiveUserId: string;
  setCurrentDriftAlias: React.Dispatch<React.SetStateAction<DriftAlias | null>>;
  setActiveDriftRoom: React.Dispatch<React.SetStateAction<DriftRoom | null>>;
  setPendingIdentityRoom: React.Dispatch<React.SetStateAction<DriftRoom | null>>;
  activeSubTab: 'gossip' | 'drift' | 'vibes' | 'orbit' | 'echo' | 'pulls';
  roomSoulCounts: Record<string, number>;
  driftRooms: DriftRoom[];
}

export function DriftPanel({ user, showToast, effectiveUserId, setCurrentDriftAlias, setActiveDriftRoom, setPendingIdentityRoom, activeSubTab, roomSoulCounts, driftRooms }: DriftPanelProps) {
  const [tunedWavelength, setTunedWavelength] = useState<string | null>('chill');
  const handleEnterDriftRoom = async (room: DriftRoom) => {
    setTunedWavelength(room.id);
    if (!user) {
      askForAccount();
      return;
    }
    // Check if alias exists
    const alias = await getOrCreateDriftAlias(room.id, effectiveUserId);
    if (alias) {
      setCurrentDriftAlias(alias);
      setActiveDriftRoom(room);
    } else {
      setPendingIdentityRoom(room);
    }
  };
  const wavelengths = [
    { id: 'chill', name: 'Chill Vibes', desc: 'zero plans, maximum good energy. just exist together', color: 'bg-teal-400' },
    { id: 'sweat', name: 'Sweat Vibes', desc: 'gym, run, flow, or sport — let’s sweat the same wavelength', color: 'bg-red-400' },
    { id: 'lounge', name: 'Lounge Vibes', desc: 'coffee shops, rooftops, vinyl & zero rush, pure cozy mode', color: 'bg-amber-400' },
    { id: 'brain', name: 'Brain Vibes', desc: 'deep talks, wild ideas, 3am theories, brainrot besties welcome', color: 'bg-purple-400' },
    { id: 'sunset', name: 'Sunset Vibes', desc: 'golden hour walks, rooftop sits, chasing that orange sky glow', color: 'bg-orange-400' },
    { id: 'mellow', name: 'Mellow Vibes', desc: 'slow mornings, soft playlists, doing nothing but feeling everything', color: 'bg-cyan-400' },
    { id: 'echo', name: 'Echo Vibes', desc: 'instant click, same frequency, we just get each other', color: 'bg-emerald-400' },
    { id: 'zen', name: 'Zen Vibes', desc: 'breathwork, nature reset, calm your chaos together', color: 'bg-green-400' },
    { id: 'groove', name: 'Groove Vibes', desc: 'music, dance, kitchen concerts — let’s move to the same beat', color: 'bg-pink-400' },
    { id: 'pixel', name: 'Pixel Vibes', desc: 'gaming sessions, late night streams, digital world twins', color: 'bg-indigo-400' },
    { id: 'quest', name: 'Quest Vibes', desc: 'spontaneous adventures, hidden spots, real life side quests', color: 'bg-amber-500' },
    { id: 'wander', name: 'Wander', desc: 'just wander away, get lost and lose yourself in an unplanned journey with no map', color: 'bg-teal-500' },
  ];

  return (
    <>
      {/* DRIFT TAB CONTENT */}
      {activeSubTab === 'drift' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <h3 className="font-bold text-sm text-[#075CE5] dark:text-teal-300">Shared Wavelengths</h3>
            <p className="text-xs text-[#65676B] dark:text-neutral-400 leading-relaxed">
              Tune into a neighborhood wavelength to chat and drift along with fellow travelers sharing similar interests!
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {wavelengths.map((w) => {
              const isTuned = tunedWavelength === w.id;
              const soulCount = roomSoulCounts[w.id] ?? (isTuned ? 1 : 0);
              const matchingRoom = driftRooms.find((r) => r.id === w.id) || {
                id: w.id,
                name: w.name,
                description: w.desc,
                color: w.color
              };

              return (
                <div
                  key={w.id}
                  onClick={() => handleEnterDriftRoom(matchingRoom)}
                  className={`rounded-2xl bg-white dark:bg-neutral-900 border p-3.5 sm:p-4 transition flex flex-col justify-between gap-3 cursor-pointer shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none min-w-0 h-full ${
                    isTuned ? 'border-[#0866FF] dark:border-teal-400/80 ring-1 ring-[#0866FF]/20 dark:ring-0 dark:shadow-lg dark:shadow-teal-500/10' : 'border-[#DBDBDB] hover:border-[#0866FF] dark:border-neutral-800 dark:hover:border-teal-500/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-[13px] sm:text-sm text-[#050505] dark:text-white font-serif leading-tight truncate">{w.name}</h4>
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${w.color}`} />
                    </div>
                    <p className="text-xs sm:text-xs text-[#65676B] dark:text-neutral-400 mt-1.5 leading-snug sm:leading-relaxed">{w.desc}</p>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleEnterDriftRoom(matchingRoom);
                    }}
                    className={`w-full py-2 px-2 rounded-xl text-xs sm:text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap ${
                      isTuned
                        ? 'bg-[#E7F3FF] border border-[#0866FF]/30 text-[#075CE5] dark:bg-teal-500/20 dark:border-teal-500/50 dark:text-teal-300'
                        : 'bg-[#EFEFEF] border border-[#DBDBDB] hover:border-[#0866FF] text-[#050505] dark:bg-neutral-950 dark:border-neutral-800 dark:hover:border-teal-500/50 dark:text-neutral-300'
                    }`}
                  >
                    {isTuned ? (
                      <span className="flex items-center gap-1.5 text-[#075CE5] dark:text-emerald-300 font-bold">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 shrink-0" />
                        <span>Active Souls: {soulCount}</span>
                      </span>
                    ) : (
                      <span>Tune In Wavelength</span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
