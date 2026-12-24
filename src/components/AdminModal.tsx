import React from 'react';
import { X, Shield } from 'lucide-react';
import { ModerationQueue } from './safety/ModerationQueue';

/** The database decides who may see or do anything here. */
export const AdminModal: React.FC<{ onClose: () => void }> = ({ onClose }) => (
  <div className="fixed inset-0 z-50 bg-black/50 dark:bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn">
    <div role="dialog" aria-modal="true" aria-label="Administrator" className="w-full max-w-md bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-orange-500/30 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl text-[#050505] dark:text-white max-h-[85vh] overflow-y-auto">
      <div className="flex items-center justify-between border-b border-[#E4E6EB] dark:border-neutral-800 pb-2">
        <div className="flex items-center gap-2">
          <Shield className="w-5 h-5 text-[#0866FF] dark:text-orange-400" />
          <h3 className="font-black text-sm text-[#050505] dark:text-orange-400">Administrator</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="w-11 h-11 -me-2 flex items-center justify-center rounded-full text-[#65676B] dark:text-neutral-400 cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>
      <ModerationQueue />
    </div>
  </div>
);
