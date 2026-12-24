import React, { useState } from 'react';
import { Sparkles, MapPin, Shield, Clock, Plus, Camera, Handshake, MessageCircle } from 'lucide-react';
import { CommunityTrail, VibeGuardian, isGuardianFresh, countExpiredGuardians } from '../../domains/d07_trails';
import { UserProfile } from '../../domains/d01_auth';

interface GuardiansSectionProps {
  user: UserProfile | null;
  onRequireAuth?: () => void;
  guardians: VibeGuardian[];
  showToast: (msg: string) => void;
  setGuardianRegistrationType: React.Dispatch<React.SetStateAction<'local' | 'pro' | undefined>>;
  setIsSelfieModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedGuardian: React.Dispatch<React.SetStateAction<VibeGuardian | null>>;
  trails: CommunityTrail[];
  setSelectedTrail: React.Dispatch<React.SetStateAction<CommunityTrail | null>>;
}

export function GuardiansSection({ user, onRequireAuth, guardians, showToast, setGuardianRegistrationType, setIsSelfieModalOpen, setSelectedGuardian, trails, setSelectedTrail }: GuardiansSectionProps) {
  const [guardianFilter, setGuardianFilter] = useState<'top' | 'pro' | 'local'>('top');
  const openGuardianRegistration = (type?: 'local' | 'pro') => {
    if (!user) { onRequireAuth?.(); return; }
    const existing = guardians.find(guardian => guardian.id === user.id);
    if (type === 'local' && existing?.type === 'pro') {
      showToast('This account is already a Pro Guardian. Creating a Local Legend would replace that role.');
      return;
    }
    setGuardianRegistrationType(type);
    setIsSelfieModalOpen(true);
  };

  return (
    <>
      {/* Part 3: Vibe Guardians & Local Legends */}
      <div className="space-y-4 pt-4 border-t border-[#DBDBDB] dark:border-neutral-800">
        {/* Master Header Container with World Map Backdrop */}
        <div className="relative rounded-3xl overflow-hidden bg-white dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 p-6 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-2xl space-y-4">
          {/* Subtle World Map Backdrop Effect */}
          <div className="absolute inset-0 opacity-10 dark:opacity-15 pointer-events-none bg-[radial-gradient(#0866FF_1px,transparent_1px)] dark:bg-[radial-gradient(#8b2cf5_1px,transparent_1px)] [background-size:16px_16px]" />
          <div className="hidden dark:block absolute top-0 right-0 w-64 h-64 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

          {/* Top Avatars Preview: "3 online +12" */}
          <div className="relative z-10 flex items-center justify-between">
            <div className="flex items-center -space-x-2">
              {guardians.filter(isGuardianFresh).slice(0, 3).map((g, i) => {
                const avatar = (g.avatarUrl && g.avatarUrl.trim()) || (g.avatar_url && g.avatar_url.trim()) || null;
                return avatar ? (
                  <img key={g.id || i} src={avatar} alt={g.name}
                    className="w-8 h-8 rounded-full object-cover border-2 border-white dark:border-neutral-950 ring-1 ring-[#0866FF]/30 dark:ring-purple-500/40" />
                ) : (
                  <span key={g.id || i} aria-label={g.name}
                    className="w-8 h-8 rounded-full flex items-center justify-center bg-[#EFEFEF] dark:bg-neutral-800 border-2 border-white dark:border-neutral-950">
                    <Shield className="w-4 h-4 text-[#65676B] dark:text-neutral-400" />
                  </span>
                );
              })}
              <div className="w-8 h-8 rounded-full bg-[#E7F3FF] dark:bg-purple-900 border-2 border-white dark:border-neutral-950 flex items-center justify-center text-[10px] font-bold text-[#0866FF] dark:text-purple-200">
                +{Math.max(0, guardians.filter(isGuardianFresh).length - 3)}
              </div>
            </div>

            <div className="flex items-center space-x-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-bold bg-emerald-50 dark:bg-emerald-500/10 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
              <span>{guardians.filter(isGuardianFresh).length} Fresh Selfies</span>
            </div>
          </div>

          {/* Verification Badges Stack */}
          <div className="relative z-10 flex flex-wrap gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider bg-[#E7F3FF] dark:bg-purple-950/60 text-[#0866FF] dark:text-purple-300 px-2.5 py-1 rounded-xl border border-[#0866FF]/20 dark:border-purple-500/30 flex items-center space-x-1">
              <Shield className="w-3 h-3 text-[#0866FF] dark:text-purple-400" />
              <span>REAL GUIDES & LOCALS DIRECTORY (D07)</span>
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 rounded-xl border border-emerald-200 dark:border-emerald-500/30 flex items-center space-x-1">
              <Clock className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>Seven-Day Selfie Freshness</span>
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wider bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 px-2.5 py-1 rounded-xl border border-amber-200 dark:border-amber-500/30 flex items-center space-x-1">
              <Handshake className="w-3 h-3 text-amber-600 dark:text-amber-400" />
              <span>Handshake Integration Pending</span>
            </span>
          </div>

          {/* Title & Subtitle */}
          <div className="relative z-10 space-y-1">
            <h2 className="text-2xl font-black text-[#050505] dark:text-white tracking-tight">
              Vibe Guardians
            </h2>
            <p className="text-xs text-[#262626] dark:text-neutral-300 leading-relaxed font-normal dark:font-light">
              Connect with verified tour guides and friendly locals. Pro Guardians show advance upfront rates; Local Legends offer free hangouts. Registration and selfie renewal are available now. Handshake and rewards integration comes later.
            </p>
          </div>

          {/* Primary Action Buttons: BECOME A GUARDIAN / IN-APP SELFIE & 7D Hidden Badge */}
          <div className="relative z-10 flex items-center space-x-2 pt-1 flex-wrap gap-y-2">
            <button
              onClick={() => openGuardianRegistration()}
              className="px-4 py-3 rounded-2xl bg-[#0866FF] hover:bg-[#075CE5] dark:bg-[#8b2cf5] dark:hover:bg-[#7823d6] text-white font-black text-xs uppercase tracking-wider shadow-sm dark:shadow-lg dark:shadow-purple-600/30 transition flex items-center space-x-2 cursor-pointer active:scale-98"
            >
              <Camera className="w-4 h-4" />
              <span>BECOME A GUARDIAN / IN-APP SELFIE</span>
            </button>

            <div className="px-3 py-2.5 rounded-2xl bg-[#EFEFEF] dark:bg-neutral-900 border border-[#DBDBDB] dark:border-amber-500/30 text-[#262626] dark:text-amber-300 text-xs font-bold flex items-center space-x-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>{countExpiredGuardians(guardians)} Hidden (Selfie &gt; 7d)</span>
            </div>
          </div>
        </div>

        {/* Filter Tabs: TOP VIBES, PRO GUIDES, LOCAL LEGENDS */}
        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={() => setGuardianFilter('top')}
            className={`py-2.5 px-2 rounded-2xl font-black text-xs transition flex items-center justify-center space-x-1.5 cursor-pointer border ${
              guardianFilter === 'top'
                ? 'bg-[#E7F3FF] dark:bg-purple-900/60 text-[#0866FF] dark:text-purple-200 border-[#0866FF]/40 dark:border-purple-500 shadow-sm dark:shadow-md dark:shadow-purple-900/20'
                : 'bg-white dark:bg-neutral-900 text-[#65676B] dark:text-neutral-400 border-[#DBDBDB] dark:border-neutral-800 hover:text-[#050505] dark:hover:text-white'
            }`}
          >
            <span>⚡ TOP VIBES</span>
          </button>

          <button
            onClick={() => setGuardianFilter('pro')}
            className={`py-2.5 px-2 rounded-2xl font-black text-xs transition flex items-center justify-center space-x-1.5 cursor-pointer border ${
              guardianFilter === 'pro'
                ? 'bg-[#E7F3FF] dark:bg-blue-900/60 text-[#0866FF] dark:text-blue-200 border-[#0866FF]/40 dark:border-blue-500 shadow-sm dark:shadow-md dark:shadow-blue-900/20'
                : 'bg-white dark:bg-neutral-900 text-[#65676B] dark:text-neutral-400 border-[#DBDBDB] dark:border-neutral-800 hover:text-[#050505] dark:hover:text-white'
            }`}
          >
            <Shield className="w-3.5 h-3.5 text-[#0866FF] dark:text-blue-400" />
            <span>PRO GUIDES</span>
          </button>

          <button
            onClick={() => setGuardianFilter('local')}
            className={`py-2.5 px-2 rounded-2xl font-black text-xs transition flex items-center justify-center space-x-1.5 cursor-pointer border ${
              guardianFilter === 'local'
                ? 'bg-amber-50 dark:bg-amber-900/60 text-amber-700 dark:text-amber-200 border-amber-300 dark:border-amber-500 shadow-sm dark:shadow-md dark:shadow-amber-900/20'
                : 'bg-white dark:bg-neutral-900 text-[#65676B] dark:text-neutral-400 border-[#DBDBDB] dark:border-neutral-800 hover:text-[#050505] dark:hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>LOCAL LEGENDS</span>
          </button>
        </div>

        {guardianFilter === 'local' && (
          <button
            type="button"
            onClick={() => openGuardianRegistration('local')}
            className="w-full rounded-2xl border border-amber-300 dark:border-amber-500/50 bg-amber-50 dark:bg-amber-500/15 px-4 py-3 text-xs font-black text-amber-800 dark:text-amber-200 transition hover:bg-amber-100 dark:hover:bg-amber-500/25 flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{guardians.some(guardian => guardian.id === user?.id && guardian.type === 'local')
              ? 'Renew Local Legend' : 'Create Local Legend'}</span>
          </button>
        )}

        {/* Guardian Profile Cards */}
        {(() => {
          const filtered = guardians.filter(isGuardianFresh).filter(g =>
            guardianFilter === 'pro' ? g.type === 'pro'
              : guardianFilter === 'local' ? g.type === 'local'
                : true
          );

          if (filtered.length === 0) {
            return (
              <div className="rounded-3xl bg-white dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 p-6 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
                <Shield className="w-8 h-8 text-[#0866FF]/60 dark:text-purple-400/60 mx-auto" />
                <h4 className="font-bold text-sm text-[#050505] dark:text-white">No active guardians found in this category</h4>
                <p className="text-xs text-[#65676B] dark:text-neutral-400">
                  New guardians sync when live in-app selfies are updated.
                </p>
              </div>
            );
          }

          return (
            <div className="space-y-3">
              {filtered.map((g) => {
                const isPro = g.type === 'pro';
                return (
                  <div
                    key={g.id}
                    onClick={() => setSelectedGuardian(g)}
                    onKeyDown={event => { if (event.key === 'Enter') setSelectedGuardian(g); }}
                    role="button" tabIndex={0}
                    className="rounded-3xl bg-white dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800/90 p-5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-2xl space-y-4 hover:border-[#0866FF]/40 dark:hover:border-purple-500/40 transition duration-300 cursor-pointer"
                  >
                    {/* Top Identity Row */}
                    <div className="flex items-start space-x-3.5">
                      {/* Avatar with Live Indicator */}
                      <div className="relative flex-shrink-0">
                        {((g.avatarUrl && g.avatarUrl.trim()) || (g.avatar_url && g.avatar_url.trim())) ? (
                          <img src={(g.avatarUrl && g.avatarUrl.trim()) || (g.avatar_url && g.avatar_url.trim())} alt={g.name}
                            className="w-16 h-16 rounded-2xl object-cover border-2 border-[#DBDBDB] dark:border-neutral-800" />
                        ) : (
                          <span aria-label={g.name} className="w-16 h-16 rounded-2xl bg-[#EFEFEF] dark:bg-neutral-900 border-2 border-[#DBDBDB] dark:border-neutral-800 flex items-center justify-center">
                            <Shield className="w-7 h-7 text-[#65676B] dark:text-neutral-500" />
                          </span>
                        )}
                        <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-white dark:bg-black/90 border border-emerald-500/50 text-[9px] font-black text-emerald-700 dark:text-emerald-400 flex items-center space-x-1 shadow-xs">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
                          <span>SELFIE</span>
                        </div>
                      </div>

                      {/* Info & Badges */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center space-x-2">
                          <h3 className="font-black text-base text-[#050505] dark:text-white truncate">{g.name}</h3>
                          <Shield className="w-4 h-4 text-[#0866FF] dark:text-blue-400 flex-shrink-0" />
                          <span className={`text-[10px] font-black px-2 py-0.5 rounded-md border uppercase tracking-wider ${
                            isPro
                              ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                              : 'bg-[#E7F3FF] dark:bg-teal-500/10 text-[#0866FF] dark:text-teal-300 border-[#0866FF]/20 dark:border-teal-500/30'
                          }`}>
                            {isPro ? 'PRO GUIDE' : 'LOCAL LEGEND'}
                          </span>
                        </div>

                        <p className="text-xs text-[#65676B] dark:text-neutral-400 truncate flex items-center space-x-1">
                          <MapPin className="w-3 h-3 text-[#65676B] dark:text-neutral-500 flex-shrink-0" />
                          <span>{g.city || g.district}</span>
                        </p>

                        {/* Pricing & Endorsement Pills */}
                        <div className="flex items-center space-x-2 pt-0.5 flex-wrap gap-y-1">
                          <span className="px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/20 text-xs font-bold flex items-center space-x-1">
                            <span>💰</span>
                            <span>{g.type === 'local' ? 'Free Hangout' : g.pricingType === 'flat' ? `${g.flatRate} flat tour` : `${g.hourlyRate} / hr`}</span>
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Bio Description Snippet */}
                    <p className="text-xs text-[#262626] dark:text-neutral-300 leading-relaxed font-normal dark:font-light">
                      {g.bio}
                    </p>

                    {/* Offered Vibe Trails Sub-card */}
                    {g.offeredTrailId && trails.some(trail => trail.id === g.offeredTrailId) && (
                      <div className="p-3 rounded-2xl bg-[#FAFAFA] dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 space-y-1.5">
                        <span className="text-[10px] font-black uppercase tracking-wider text-[#65676B] dark:text-neutral-400 font-mono">
                          OFFERED VIBE TRAILS (1/5):
                        </span>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#050505] dark:text-white truncate max-w-[200px]">
                            {trails.find(trail => trail.id === g.offeredTrailId)?.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const found = trails.find((t) => t.id === g.offeredTrailId);
                              if (found) setSelectedTrail(found);
                            }}
                            className="px-3 py-1 rounded-xl bg-[#0866FF] hover:bg-[#075CE5] dark:bg-[#00e599] dark:hover:bg-[#00c985] text-white dark:text-neutral-950 font-black text-[10px] uppercase tracking-wider cursor-pointer"
                          >
                            EXPLORE NOW
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Card Footer: HIRE button + Hire Counter + MESSAGE trigger */}
                    <div className="pt-2 border-t border-[#E4E6EB] dark:border-neutral-800 flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        <button
                          type="button"
                          disabled title="Hiring will be enabled in the deferred D22 Handshake checkpoint"
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer shadow-sm dark:shadow-md dark:shadow-amber-500/20 active:scale-95"
                        >
                          <Handshake className="w-3.5 h-3.5" />
                          <span>HIRE</span>
                        </button>
                        <span className="text-xs font-bold text-[#65676B] dark:text-neutral-400 font-mono">
                          Hiring pending
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled title="Messaging is not wired in this Explore checkpoint"
                        className="px-4 py-2 rounded-xl bg-[#0866FF] hover:bg-[#075CE5] dark:bg-[#8b2cf5] dark:hover:bg-[#7823d6] text-white font-black text-xs uppercase tracking-wider flex items-center space-x-1.5 cursor-pointer shadow-sm dark:shadow-md dark:shadow-purple-600/20 active:scale-95"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>MESSAGE</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    </>
  );
}
