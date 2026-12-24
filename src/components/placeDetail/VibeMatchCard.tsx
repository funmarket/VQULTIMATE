import { Sparkles } from 'lucide-react';
import { computeAiVibeMatch, type VibePlace } from '../../domains/d05_places';
import type { UserProfile } from '../../domains/d01_auth';

export function VibeMatchCard({ place, user }: { place: VibePlace; user: UserProfile | null }) {
  // AI Vibe Match dynamic computation
  const matchResult = computeAiVibeMatch(place, user);
  const matchScore = place.ai_match_score ?? matchResult.score;
  const breakdown = matchResult.breakdown.length > 0
    ? matchResult.breakdown
    : [
        { label: 'Interest Alignment', delta: '+15%', points: 15 },
        { label: 'Stable Base Signal', delta: '+3%', points: 3 }
      ];

  return (
    <div className="rounded-2xl bg-[#F0F2F5] dark:bg-[#111726]/90 border border-[#E4E6EB] dark:border-neutral-800/90 p-4 space-y-3 shadow-inner">
      {/* Card Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-fuchsia-700 dark:text-fuchsia-400 font-black text-xs tracking-wider uppercase">
          <Sparkles className="w-3.5 h-3.5" />
          <span>AI VIBE MATCH SCORE</span>
        </div>
        <span className="text-fuchsia-700 dark:text-fuchsia-300 font-black text-sm">
          {matchScore}% Match
        </span>
      </div>

      {/* Gradient Progress Bar */}
      <div className="w-full h-2 rounded-full bg-[#E4E6EB] dark:bg-neutral-800/80 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-fuchsia-500 via-purple-500 to-indigo-400 rounded-full transition-all duration-700 ease-out"
          style={{ width: `${Math.min(100, Math.max(10, matchScore))}%` }}
        />
      </div>

      {/* Match Relevance Breakdown */}
      <div className="space-y-1.5 pt-1">
        <div className="text-xs font-bold text-[#65676B] dark:text-neutral-400 tracking-wider uppercase">
          MATCH RELEVANCE BREAKDOWN:
        </div>
        {breakdown.map((row, idx) => (
          <div key={idx} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 text-[#262626] dark:text-neutral-300">
              <span className="w-1.5 h-1.5 rounded-full bg-fuchsia-500 dark:bg-fuchsia-400" />
              <span>{row.label}</span>
            </div>
            <span className="text-[#050505] dark:text-neutral-300 font-bold">{row.delta}</span>
          </div>
        ))}
      </div>

      {/* Italic Engine Disclaimer */}
      <p className="text-xs text-[#65676B] dark:text-neutral-400 italic leading-snug pt-1">
        Based on interests, active community circles, recent check-ins, and local lifestyle sync. Offline-resilient engine active.
      </p>
    </div>
  );
}
