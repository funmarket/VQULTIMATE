import React from 'react';
import { useDialogKeyboard } from '../lib/useDialogKeyboard';
import { X, Shield, MessageSquare } from 'lucide-react';
import type { VibeGuardian, CulturalTrail, CommunityTrail } from '../domains/d06_trails';
import { askForAccount, type UserProfile } from '../domains/d01_auth';
import { GuardianAbout } from './guardianDetail/GuardianAbout';
import { GuardianIdentity } from './guardianDetail/GuardianIdentity';
import { GuardianReviews } from './guardianDetail/GuardianReviews';
import { GuardianTours } from './guardianDetail/GuardianTours';
import { useGuardianHandshake } from './guardianDetail/useGuardianHandshake';

interface GuardianDetailModalProps {
  guardian: VibeGuardian;
  currentUser: UserProfile | null;
  trails: CulturalTrail[];
  onClose: () => void;
  onSelectTrail?: (trail: CulturalTrail) => void;
  onLocateMap?: (guardian: VibeGuardian) => void;
  onToast?: (message: string) => void;
  onReserveTour?: (tour: CommunityTrail) => void;
  onOpenMessage?: (guardian: VibeGuardian) => void;
}

export const GuardianDetailModal: React.FC<GuardianDetailModalProps> = ({
  guardian,
  currentUser,
  trails,
  onClose,
  onSelectTrail,
  onLocateMap,
  onToast,
  onReserveTour,
  onOpenMessage
}) => {
  const cleanHandle = guardian.handle.replace(/^@/, '');
  const isSelf = currentUser?.id === guardian.id || (currentUser?.username && currentUser.username === cleanHandle);
  const handshake = useGuardianHandshake(guardian, currentUser, isSelf, onToast);

  const handleMessage = () => {
    if (!currentUser) {
      askForAccount();
      return;
    }
    if (onOpenMessage) {
      onOpenMessage(guardian);
    } else {
      onToast?.(`Opening direct conversation with ${guardian.name}...`);
    }
  };

  const dialogRef = useDialogKeyboard(onClose);
  const isPro = guardian.type === 'pro';

  return (
    <div className="fixed inset-0 z-50 bg-black/50 dark:bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn select-none font-sans">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={guardian.name} tabIndex={-1} className="w-full sm:max-w-lg bg-white dark:bg-[#0d0b12] border border-[#DBDBDB] dark:border-zinc-800/90 rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl text-[#050505] dark:text-white max-h-[92vh] flex flex-col">
        {/* Header Bar matching Screenshot 3 */}
        <div className="px-6 pt-5 pb-3 flex items-center justify-between border-b border-[#E4E6EB] dark:border-zinc-900 bg-white dark:bg-[#0d0b12] shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="text-[12px] font-extrabold uppercase tracking-wider text-purple-700 dark:text-purple-400 font-mono">
              GUARDIAN PROFILE
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-amber-700 dark:text-amber-300 font-black text-xs uppercase tracking-wider flex items-center gap-1 shadow-sm">
              <Shield className="w-2.5 h-2.5 text-amber-700 dark:text-amber-400" />
              <span>{isPro ? 'PRO GUIDE' : 'LOCAL LEGEND'}</span>
            </span>
          </div>
          <button
            onClick={onClose}
            aria-label="Close Guardian Modal" data-dialog-initial-focus
            className="w-8 h-8 rounded-full bg-[#EFEFEF] dark:bg-zinc-900 hover:bg-[#E4E6EB] dark:hover:bg-zinc-800 text-[#050505] dark:text-zinc-400 dark:hover:text-white flex items-center justify-center cursor-pointer transition border border-[#DBDBDB] dark:border-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content Container */}
        <div className="overflow-y-auto flex-1 divide-y divide-[#E4E6EB] dark:divide-zinc-900">
          <GuardianIdentity guardian={guardian} handshake={handshake} />
          <GuardianAbout guardian={guardian} />
          <GuardianTours guardian={guardian} currentUser={currentUser} trails={trails} onToast={onToast} onReserveTour={onReserveTour} />
          <GuardianReviews key={handshake.reviewKey} guardian={guardian} currentUser={currentUser} handshakeStatus={handshake.handshakeStatus} eligible={handshake.eligible} actor={handshake.reviewActor} onToast={onToast} />
        </div>

        {/* Fixed Sticky Bottom Action Bar matching Screenshot 2 */}
        <div className="p-4 sm:p-5 border-t border-[#E4E6EB] dark:border-zinc-900 bg-white dark:bg-[#0d0b12] shrink-0">
          <button
            onClick={handleMessage}
            className="w-full py-3.5 rounded-2xl bg-[#7c3aed] hover:bg-[#6d28d9] text-white font-extrabold text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-xl shadow-purple-600/30 active:scale-98 transition cursor-pointer"
          >
            <MessageSquare className="w-4 h-4" />
            <span>MESSAGE GUARDIAN</span>
          </button>
        </div>
      </div>
    </div>
  );
};
