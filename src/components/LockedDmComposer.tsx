import React from 'react';
import { Lock } from 'lucide-react';
import { FollowState } from '../domains/d03_social_graph';
import { DM_LOCKED_NOTE } from '../domains/d14_messaging';

interface LockedDmComposerProps {
  followState: FollowState | null;
  loadError: boolean;
  busy?: boolean;
  onEcho: () => void;
  onRetry: () => void;
}

export function LockedDmComposer({ followState, loadError, busy, onEcho, onRetry }: LockedDmComposerProps) {
  return (
    <div className="pt-2 border-t border-[#E4E6EB] dark:border-neutral-800 space-y-3">
      <div className="py-3 px-3 text-center space-y-2">
        <div className="w-10 h-10 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto text-red-500 dark:text-red-400">
          <Lock className="w-5 h-5" />
        </div>
        <h4 className="font-bold text-sm text-[#050505] dark:text-white">You cannot message yet</h4>
        {loadError ? (
          <>
            <p className="text-xs text-[#262626] dark:text-neutral-300">Couldn't check</p>
            <button
              type="button"
              onClick={onRetry}
              disabled={busy}
              className="px-3 py-1.5 rounded-xl bg-[#0866FF] dark:bg-teal-500 text-white dark:text-neutral-950 font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              Retry
            </button>
          </>
        ) : (
          <>
            <p className="text-xs text-amber-800 bg-amber-50 border-amber-200 dark:text-amber-300/80 dark:bg-neutral-950 p-3 rounded-xl border dark:border-neutral-800">
              {DM_LOCKED_NOTE}
            </p>
            {followState === 'none' && (
              <button
                type="button"
                onClick={onEcho}
                disabled={busy}
                className="px-4 py-2 rounded-xl border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/10 font-mono text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50"
              >
                ECHO
              </button>
            )}
            {followState === 'i_echo' && (
              <p className="text-xs font-bold text-[#65676B] dark:text-neutral-400">Waiting for their ECHO back</p>
            )}
            {followState === 'they_echo' && (
              <button
                type="button"
                onClick={onEcho}
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-[#0866FF] dark:bg-gradient-to-r dark:from-teal-500 dark:to-emerald-600 text-white font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                ECHO Back
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
