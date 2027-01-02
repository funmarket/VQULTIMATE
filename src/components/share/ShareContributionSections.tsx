import React from 'react';
import { CalendarDays, ChevronRight, Lightbulb, MapPin, MessageCircle, Route, UsersRound } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type ShareContribution = 'post' | 'place' | 'trail';

interface ShareContributionSectionsProps {
  onOpenContribution?: (kind: ShareContribution) => void;
  onCreateActivity?: () => void;
  onHostEvent?: () => void;
  onSuggestVibe: () => void;
  onNavigateCircles?: () => void;
}

function ContributionTile({ icon: Icon, label, description, accessibleLabel, onClick }: {
  icon: LucideIcon;
  label: string;
  description: string;
  accessibleLabel?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} aria-label={accessibleLabel}
      className="min-w-0 min-h-[100px] rounded-2xl border border-[var(--vq-border)] bg-[var(--vq-surface)] p-3 text-start hover:bg-[var(--vq-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--vq-accent)] transition-colors">
      <Icon aria-hidden="true" size={22} strokeWidth={1.8} className="text-[#075CE5] dark:text-orange-400 mb-2" />
      <span className="block text-sm leading-snug font-extrabold text-[var(--vq-text)]">{label}</span>
      <span className="mt-1 block text-xs leading-snug text-[var(--vq-text-secondary)]">{description}</span>
    </button>
  );
}

/** Navigation and launchers only. Each editor and its authority stay with its existing owner. */
export function ShareContributionSections({ onOpenContribution, onCreateActivity, onHostEvent, onSuggestVibe, onNavigateCircles }: ShareContributionSectionsProps) {
  return (
    <div className="mt-6 space-y-5">
      <section aria-labelledby="share-contribute-heading">
        <h2 id="share-contribute-heading" className="text-base font-black tracking-tight text-[var(--vq-text)] mb-2">Create &amp; contribute</h2>
        <div className="grid grid-cols-2 gap-2.5">
          {onOpenContribution && <>
            <ContributionTile icon={MessageCircle} label="Post a Vibe" description="Share with the live feed" onClick={() => onOpenContribution('post')} />
            <ContributionTile icon={MapPin} label="Add a Place" description="Contribute to Explore" onClick={() => onOpenContribution('place')} />
          </>}
          {onCreateActivity && <ContributionTile icon={UsersRound} label="Create Activity" accessibleLabel="+ Create Activity" description="Gather with others" onClick={onCreateActivity} />}
          {onHostEvent && <ContributionTile icon={CalendarDays} label="Host Event" accessibleLabel="+ Create Event" description="For eligible organizers" onClick={onHostEvent} />}
          {onOpenContribution && <ContributionTile icon={Route} label="Curate Trail" description="Build a route" onClick={() => onOpenContribution('trail')} />}
          <ContributionTile icon={Lightbulb} label="Suggest Vibe" accessibleLabel="Suggest a Vibe" description="Send an idea" onClick={onSuggestVibe} />
        </div>
      </section>
      {onNavigateCircles && <section aria-labelledby="share-connect-heading">
        <h2 id="share-connect-heading" className="text-base font-black tracking-tight text-[var(--vq-text)] mb-2">Connect</h2>
        <button type="button" onClick={onNavigateCircles} aria-label="Circles & Communities"
          className="min-h-14 w-full flex items-center gap-3 rounded-2xl border border-[var(--vq-border)] bg-[var(--vq-surface)] p-3.5 text-start hover:bg-[var(--vq-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--vq-accent)] transition-colors">
          <span className="grid place-items-center shrink-0 w-11 h-11 rounded-xl bg-[var(--vq-accent-soft)] text-[#075CE5] dark:text-orange-400"><UsersRound size={22} strokeWidth={1.8} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block text-sm font-extrabold text-[var(--vq-text)]">Circles &amp; Communities</span><span className="block text-xs leading-snug mt-1 text-[var(--vq-text-secondary)]">A home for your people</span></span>
          <ChevronRight aria-hidden="true" size={19} className="shrink-0 text-[var(--vq-text-secondary)] rtl:rotate-180" />
        </button>
      </section>}
    </div>
  );
}

