import React, { useState } from 'react';
import { useDialogKeyboard } from '../../lib/useDialogKeyboard';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Ban, ChevronLeft, Flag, MoreHorizontal, VolumeX, X } from 'lucide-react';
import { askForAccount } from '../../domains/d01_auth';
import { REPORT_REASONS, ReportReason, ReportSubject, SafetyError, SafetyPerson, reportContent, setPersonHidden } from '../../domains/d21_safety';

interface SafetySheetProps {
  subject: ReportSubject;
  /** Leave out when the author is unknown: then only reporting is offered. */
  person?: SafetyPerson;
  onClose: () => void;
}

const ROW = 'w-full min-h-11 px-3 py-2.5 rounded-xl flex items-center gap-3 text-start text-sm font-semibold hover:bg-[#F0F2F5] dark:hover:bg-neutral-800 disabled:opacity-50 transition cursor-pointer';

/** The one place to report, mute or block, used by every screen. */
export function SafetySheet({ subject, person, onClose }: SafetySheetProps) {
  const { t } = useTranslation();
  const dialogRef = useDialogKeyboard(onClose);
  const [step, setStep] = useState<'menu' | 'report' | 'block' | 'sent'>('menu');
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SafetyError | null>(null);

  const refuse = (reasonGiven: SafetyError) => {
    if (reasonGiven === 'signIn') { onClose(); askForAccount(); } else setError(reasonGiven);
  };
  const hide = async (kind: 'block' | 'mute') => {
    if (!person || busy) return;
    setBusy(true);
    setError(null);
    const result = await setPersonHidden(person, kind);
    setBusy(false);
    if (result.success === false) refuse(result.error);
    else onClose();
  };
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    const result = await reportContent(subject, reason, details);
    setBusy(false);
    if (result.success === false) refuse(result.error);
    else setStep('sent');
  };
  const title = step === 'report' ? t('safety.report') : step === 'block' ? t('safety.blockTitle', { name: person?.label })
    : step === 'sent' ? t('safety.sentTitle') : person?.label || t('safety.options');

  return createPortal(
    <div className="fixed inset-0 z-[70] bg-black/60 flex items-end justify-center" onClick={event => { event.stopPropagation(); onClose(); }}>
      <div ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={event => event.stopPropagation()}
        className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white dark:bg-neutral-900 text-[#050505] dark:text-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] font-sans">
        <div className="flex items-center gap-1 pb-2">
          {(step === 'report' || step === 'block') && (
            <button type="button" onClick={() => { setStep('menu'); setError(null); }} aria-label={t('common.back')} className="w-11 h-11 -ms-2 flex items-center justify-center rounded-full cursor-pointer">
              <ChevronLeft className="w-5 h-5 rtl:rotate-180" />
            </button>
          )}
          <h2 className="flex-1 min-w-0 truncate text-base font-bold">{title}</h2>
          <button type="button" data-dialog-initial-focus onClick={onClose} aria-label={t('common.close')} className="w-11 h-11 -me-2 flex items-center justify-center rounded-full text-[#65676B] dark:text-neutral-400 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {step === 'menu' && (
          <div>
            <button type="button" className={ROW} onClick={() => setStep('report')}><Flag className="w-5 h-5 shrink-0" />{t('safety.report')}</button>
            {person && <>
              <button type="button" className={ROW} disabled={busy} onClick={() => void hide('mute')}>
                <VolumeX className="w-5 h-5 shrink-0" />
                <span>{t('safety.mute')}<span className="block text-xs font-normal text-[#65676B] dark:text-neutral-400">{t('safety.muteHint')}</span></span>
              </button>
              <button type="button" className={`${ROW} text-red-600 dark:text-red-400`} onClick={() => setStep('block')}><Ban className="w-5 h-5 shrink-0" />{t('safety.block')}</button>
            </>}
          </div>
        )}

        {step === 'block' && (
          <div className="space-y-4">
            <p className="text-sm text-[#65676B] dark:text-neutral-300">{t('safety.blockHint')}</p>
            <button type="button" disabled={busy} onClick={() => void hide('block')} className="w-full h-11 rounded-xl bg-red-600 text-white text-sm font-bold disabled:opacity-50 cursor-pointer">{t('safety.block')}</button>
          </div>
        )}

        {step === 'report' && (
          <form onSubmit={send} className="space-y-3">
            <fieldset>
              <legend className="text-sm text-[#65676B] dark:text-neutral-300 pb-1">{t('safety.reasonQuestion')}</legend>
              {REPORT_REASONS.map(value => (
                <label key={value} className="flex items-center gap-3 min-h-11 px-1 text-sm cursor-pointer">
                  <input type="radio" name="reason" checked={reason === value} onChange={() => setReason(value)} className="w-5 h-5 accent-[#0866FF]" />
                  {t(`safety.reasons.${value}`)}
                </label>
              ))}
            </fieldset>
            <textarea value={details} onChange={event => setDetails(event.target.value)} maxLength={500} rows={2} placeholder={t('safety.detailsPlaceholder')} aria-label={t('safety.detailsPlaceholder')}
              className="w-full rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-transparent px-3 py-2 text-sm" />
            {reason === 'self_harm' && <p className="text-xs text-[#65676B] dark:text-neutral-300">{t('safety.danger')}</p>}
            <button type="submit" disabled={!reason || busy} className="w-full h-11 rounded-xl bg-[#0866FF] text-white text-sm font-bold disabled:opacity-50 cursor-pointer">{t('safety.send')}</button>
          </form>
        )}

        {step === 'sent' && (
          <div className="space-y-4">
            <p className="text-sm text-[#65676B] dark:text-neutral-300">{t('safety.sentHint')}</p>
            {person && <button type="button" onClick={() => setStep('block')} className="w-full h-11 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 text-sm font-bold cursor-pointer">{t('safety.blockTitle', { name: person.label })}</button>}
          </div>
        )}
        {error && <p role="alert" className="pt-3 text-sm text-red-600 dark:text-red-400">{t(`safety.errors.${error}`)}</p>}
      </div>
    </div>,
    document.body,
  );
}

/** The "…" button that opens the sheet. */
export function SafetyMenu({ className = '', ...sheet }: Omit<SafetySheetProps, 'onClose'> & { className?: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={t('safety.options')} aria-haspopup="dialog" onClick={event => { event.stopPropagation(); setOpen(true); }}
        className={`w-11 h-11 shrink-0 flex items-center justify-center rounded-full cursor-pointer ${className || 'text-[#65676B] dark:text-neutral-400'}`}>
        <MoreHorizontal className="w-5 h-5" />
      </button>
      {open && <SafetySheet {...sheet} onClose={() => setOpen(false)} />}
    </>
  );
}
