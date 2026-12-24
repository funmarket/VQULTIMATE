import type { VibeGuardian } from '../../domains/d06_trails';

export function GuardianAbout({ guardian }: { guardian: VibeGuardian }) {
  return (
    <div className="p-6 space-y-2">
      <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#65676B] dark:text-zinc-400">
        ABOUT THE GUARDIAN
      </span>
      <div className="rounded-2xl bg-[#FAFAFA] dark:bg-zinc-900/50 border border-[#E4E6EB] dark:border-zinc-800/80 p-4 text-xs text-[#262626] dark:text-zinc-300 leading-relaxed font-normal dark:font-light">
        {guardian.bio || 'Strategic explorer and heritage guide. Leading authentic expeditions across historic Carthage and the Mediterranean coast.'}
      </div>
    </div>
  );
}
