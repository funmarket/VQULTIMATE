import React, { useEffect, useState } from 'react';
import { X, Shield } from 'lucide-react';
import { AppErrorCount, fetchAppErrors } from '../domains/ops';
import {OrganizerAuthorityPanel} from './admin/OrganizerAuthorityPanel';
import {SuggestionReviewPanel} from './admin/SuggestionReviewPanel';
import { ModerationQueue } from './safety/ModerationQueue';

function AppErrors() {
  const [errors, setErrors] = useState<AppErrorCount[] | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void fetchAppErrors().then(list => { if (active) setErrors(list); });
    return () => { active = false; };
  }, []);
  return (
    <section>
      <h4 className="text-sm font-bold">App errors, last 30 days</h4>
      {errors === null && <p role="alert" className="py-3 text-sm text-red-600 dark:text-red-400">Errors could not be loaded.</p>}
      {errors?.length === 0 && <p className="py-3 text-sm text-[#65676B] dark:text-neutral-400">None recorded.</p>}
      <ul className="divide-y divide-[#E4E6EB] dark:divide-neutral-800">
        {errors?.map(item => (
          <li key={`${item.day}${item.area}${item.name}${item.place}`} className="py-2 text-xs break-words">
            <span className="font-bold">{item.area}: {item.name}</span> · {item.times}× on {item.day}
            {item.place && <span className="block text-[#65676B] dark:text-neutral-400">{item.place}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The database decides who may see or do anything here. */
export const AdminModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 bg-black/50 dark:bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn">
    <div role="dialog" aria-modal="true" aria-label="Administrator" className="w-full max-w-md bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-orange-500/30 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl text-[#050505] dark:text-white max-h-[85vh] overflow-y-auto">
      <div className="flex items-center justify-between border-b border-[#E4E6EB] dark:border-neutral-800 pb-2">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#075CE5] dark:text-orange-400" />
          <h3 className="font-black text-sm text-[#050505] dark:text-orange-400">Administrator</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 -me-2 flex items-center justify-center rounded-full text-[#65676B] dark:text-neutral-400 cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>
      <ModerationQueue />
      <OrganizerAuthorityPanel />
      <SuggestionReviewPanel />
      <AppErrors />
    </div>
  </div>
);
