import React from 'react';
import { SafetyMenu } from './safety/SafetySheet';

interface DmRequestActionsProps {
  requestId: string | null;
  person: { id: string; label: string };
  busy?: boolean;
  error?: string | null;
  onAccept: () => void;
  onDecline: () => void;
}

export function DmRequestActions({ requestId, person, busy, error, onAccept, onDecline }: DmRequestActionsProps) {
  return (
    <div className="pt-2 border-t border-[#E4E6EB] dark:border-neutral-800 space-y-2">
      <p className="text-xs text-[#65676B] dark:text-neutral-400 text-center">This person sent you a message request.</p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onAccept}
          disabled={busy || !requestId}
          className="flex-1 min-h-11 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
        >
          Accept
        </button>
        <button
          type="button"
          onClick={onDecline}
          disabled={busy || !requestId}
          className="min-h-11 px-3 text-xs font-bold text-[#65676B] dark:text-neutral-400 cursor-pointer disabled:opacity-50"
        >
          Decline
        </button>
        <SafetyMenu subject={{ type: 'profile', id: person.id }} person={person} />
      </div>
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
