import React from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { UserPlus } from 'lucide-react';

interface AccountPromptProps {
  onChoose: (panel: 'register' | 'login') => void;
  onClose: () => void;
}

/** Shown to a visitor who starts something that needs an account. The screen behind it stays as it was. */
export function AccountPrompt({ onChoose, onClose }: AccountPromptProps) {
  const { t, i18n } = useTranslation();
  return createPortal(
    <div dir={i18n.language.startsWith('ar') ? 'rtl' : 'ltr'} className="fixed inset-0 z-[80] bg-black/60 flex items-end justify-center font-sans" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="account-prompt-title" onClick={event => event.stopPropagation()}
        onKeyDown={event => { if (event.key === 'Escape') onClose(); }}
        className="w-full max-w-md rounded-t-3xl bg-white dark:bg-neutral-900 text-[#050505] dark:text-white p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center space-y-4">
        <UserPlus className="w-8 h-8 mx-auto text-[#075CE5] dark:text-teal-400" aria-hidden="true" />
        <div className="space-y-1">
          <h2 id="account-prompt-title" className="text-lg font-black">{t('accountPrompt.title')}</h2>
          <p className="text-sm text-[#65676B] dark:text-neutral-300">{t('accountPrompt.hint')}</p>
        </div>
        <button type="button" autoFocus onClick={() => onChoose('register')} className="w-full h-12 rounded-xl bg-[#0866FF] hover:bg-[#075CE5] text-white text-sm font-bold cursor-pointer">{t('accountPrompt.create')}</button>
        <button type="button" onClick={() => onChoose('login')} className="w-full h-12 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 text-sm font-bold cursor-pointer">{t('accountPrompt.signIn')}</button>
        <button type="button" onClick={onClose} className="w-full min-h-11 text-sm font-semibold text-[#65676B] dark:text-neutral-300 cursor-pointer">{t('accountPrompt.later')}</button>
      </div>
    </div>,
    document.body,
  );
}
