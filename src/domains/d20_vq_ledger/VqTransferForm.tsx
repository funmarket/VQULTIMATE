import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { executeVqTransfer, lookupUserByHandle, resolveTransferActor, resolveTransferRecipient } from './api';
import {
  acknowledgeTransferIntent, persistTransferIntent, readTransferIntent, validTransferAmount,
  type TransferIntent, type TransferOutcome, type TransferReceipt
} from './transferIntent';

interface Props {
  senderProfileId: string;
  recipient?: { id: string; username: string };
  onClose: () => void;
  onComplete: (receipt: TransferReceipt, intent: TransferIntent) => void;
}
const field = 'w-full bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-4 py-3 text-xs text-[#050505] dark:text-white';
const primary = 'px-4 py-2.5 rounded-xl bg-[#0866FF] text-white dark:bg-gradient-to-r dark:from-teal-500 dark:to-cyan-600 dark:text-neutral-950 font-black text-xs disabled:opacity-50';
const secondary = 'px-4 py-2.5 rounded-xl bg-[#E4E6EB] dark:bg-neutral-800 text-xs font-bold';

export function VqTransferForm({ senderProfileId, recipient, onClose, onComplete }: Props) {
  const [actor, setActor] = useState<string | null>(null);
  const [handle, setHandle] = useState('');
  const [amount, setAmount] = useState(recipient ? '50' : '');
  const [message, setMessage] = useState('');
  const [prepared, setPrepared] = useState<TransferIntent | null>(null);
  const [pending, setPending] = useState<TransferIntent | null>(null);
  const [outcome, setOutcome] = useState<TransferOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const actorRef = useRef<string | null>(null);
  const locked = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    active.current = true;
    const revision = ++generation.current;
    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || (actorRef.current && session?.user.id !== actorRef.current)) {
        ++generation.current;
        actorRef.current = null;
        setActor(null);
        setPrepared(null);
        setPending(null);
        setOutcome(null);
        setError('Account changed. Close and reopen this form.');
      }
    });
    resolveTransferActor(senderProfileId).then(id => {
      if (!active.current || generation.current !== revision) return;
      if (!id) throw new Error('Sign in again to send VQ.');
      const saved = readTransferIntent(localStorage, id);
      actorRef.current = id;
      setActor(id);
      setPending(saved);
    }).catch(err => {
      if (active.current && generation.current === revision) setError(err instanceof Error ? err.message : 'Could not restore transfer.');
    });
    return () => {
      active.current = false;
      ++generation.current;
      actorRef.current = null;
      subscription.subscription.unsubscribe();
    };
  }, [senderProfileId]);

  function begin(): boolean {
    if (locked.current || !actorRef.current) return false;
    locked.current = true;
    setBusy(true);
    setError(null);
    return true;
  }
  function finish() {
    locked.current = false;
    if (active.current) setBusy(false);
  }
  function current(snapshot: string, revision: number) {
    return active.current && generation.current === revision && actorRef.current === snapshot;
  }

  async function review(e: React.FormEvent) {
    e.preventDefault();
    if (!actor || !begin()) return;
    const revision = generation.current;
    try {
      const saved = readTransferIntent(localStorage, actor);
      if (saved) { setPending(saved); return; }
      const value = Number(amount);
      if (!validTransferAmount(value)) throw new Error('Enter a valid positive VQ amount (up to four decimal places).');
      const selected = recipient ?? await lookupUserByHandle(handle);
      if (!selected) throw new Error('Recipient was not found.');
      const canonical = await resolveTransferRecipient(actor, selected.id);
      if (!canonical || canonical === actor) throw new Error('Choose another valid explorer.');
      if (!current(actor, revision)) return;
      const kind = recipient ? 'tip' : 'transfer';
      const note = (kind === 'tip' ? 'Tip to @' : 'Transfer to @') + selected.username + (message ? ': ' + message : '');
      setPrepared({ id: crypto.randomUUID(), actor, recipient: canonical, username: selected.username,
        type: kind, amount: value, note: note.slice(0, 200) });
    } catch (err) {
      if (current(actor, revision)) setError(err instanceof Error ? err.message : 'Could not prepare transfer.');
    } finally { finish(); }
  }

  async function send(intent: TransferIntent, confirm: boolean) {
    if (actorRef.current !== intent.actor || !begin()) return;
    const revision = generation.current;
    try {
      // A confirmed intent must survive a lost response, modal close or reload.
      const saved = confirm ? persistTransferIntent(localStorage, intent) : readTransferIntent(localStorage, intent.actor);
      if (!current(intent.actor, revision)) return;
      setPrepared(null);
      setPending(saved);
      setOutcome(null);
      if (!saved || saved.id !== intent.id) {
        setError('The saved transfer changed. Review the current transfer before sending.');
        return;
      }
      const result = await executeVqTransfer(saved);
      if (current(intent.actor, revision)) setOutcome(result);
    } catch (err) {
      if (current(intent.actor, revision)) setError(err instanceof Error ? err.message : 'Could not save the transfer.');
    } finally { finish(); }
  }

  function finishResult() {
    if (!pending || !outcome || (!outcome.success && !outcome.definitive)) return;
    if (actorRef.current !== pending.actor || locked.current) return;
    try {
      acknowledgeTransferIntent(localStorage, pending);
      if (outcome.success) {
        onComplete(outcome.receipt, pending);
      } else {
        setPending(null);
        setPrepared(null);
        setOutcome(null);
      }
    } catch { setError('Could not clear the saved transfer. Reopen to retrieve its result.'); }
  }

  const selected = pending ?? prepared;
  const notice = error ?? (outcome && !outcome.success ? outcome.error : null);
  return (
    <div className="space-y-3">
      {notice && <div role="alert" className="p-2.5 rounded-xl bg-red-50 dark:bg-red-500/10 text-xs text-red-700 dark:text-red-400 flex gap-2">
        <AlertCircle className="w-4 h-4 shrink-0" />{notice}
      </div>}
      {selected ? (
        <>
          <div className="rounded-xl border border-[#DBDBDB] dark:border-neutral-800 p-3 text-sm space-y-1">
            <p className="font-bold">{pending ? 'Confirmed transfer' : 'Review transfer'}</p>
            <p className="font-black text-lg">{selected.amount} VQ</p>
            <p>To @{selected.username}</p>
            <p className="text-xs break-words">{selected.note}</p>
            <p className="text-xs capitalize">{selected.type}</p>
          </div>
          {outcome?.success ? (
            <>
              <div role="status" className="text-xs text-emerald-700 dark:text-emerald-400 break-all">
                <CheckCircle2 className="w-4 h-4 inline mr-1" />Transfer completed. Receipt: {outcome.receipt.id}
              </div>
              <button type="button" onClick={finishResult} className={primary}>Done</button>
            </>
          ) : outcome && outcome.definitive ? (
            <button type="button" onClick={finishResult} className={secondary}>Return to form</button>
          ) : (
            <div className="space-y-2">
              {pending && <p className="text-xs">Retry this exact transfer to retrieve its result. Do not start another payment for it.</p>}
              <div className="flex justify-end gap-2">
                <button type="button" disabled={busy} className={secondary} onClick={() => pending ? onClose() : setPrepared(null)}>{pending ? 'Close' : 'Edit'}</button>
                <button type="button" disabled={!actor || busy} className={primary} onClick={() => void send(selected, !pending)}>
                  {busy ? 'Sending…' : pending ? 'Retry transfer' : 'Confirm and send VQ'}
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <form onSubmit={review} className="space-y-3">
          {recipient ? <p className="text-sm font-bold">To @{recipient.username}</p> :
            <label className="block text-xs font-bold">Recipient @Username *
              <input required value={handle} onChange={e => setHandle(e.target.value)} placeholder="e.g. tariq" className={field} />
            </label>}
          <label className="block text-xs font-bold">Amount (VQ) *
            <input type="number" min="0.0001" step="0.0001" required value={amount} onChange={e => setAmount(e.target.value)} className={field} />
          </label>
          <label className="block text-xs font-bold">Optional Message
            <input maxLength={160} value={message} onChange={e => setMessage(e.target.value)} placeholder="Great exploration vibe!" className={field} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className={secondary}>Cancel</button>
            <button type="submit" disabled={!actor || busy} className={primary}>{busy ? 'Preparing…' : 'Review transfer'}</button>
          </div>
        </form>
      )}
    </div>
  );
}
