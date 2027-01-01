import { useCallback, useEffect, useState } from 'react';
import { DmAttachmentViewer } from '../DmAttachmentViewer';
import { ModerationItem, SuspendedAccount, fetchModerationQueue, fetchSuspendedAccounts, liftSuspension, moderate } from '../../domains/d21_safety';

const DECISIONS = [
  { label: 'No problem: dismiss', remove: false, suspendDays: null },
  { label: 'Remove it', remove: true, suspendDays: null },
  { label: 'Remove it and suspend for 7 days', remove: true, suspendDays: 7 },
  { label: 'Remove it and suspend for good', remove: true, suspendDays: 0 },
  { label: 'Keep it and suspend for 7 days', remove: false, suspendDays: 7 },
] as const;
const SUBJECTS: Record<string, string> = {
  event:'Official Event',
  profile: 'Profile', post: 'Post', comment: 'Comment', direct_message: 'Private message', drift_message: 'Drift room message',
  drift_private_message: 'Private Drift message', drift_person: 'Person in Drift', meetup: 'Meetup', flash: 'Vibe Flash', trail: 'Trail', place: 'Place',
};
const REASONS: Record<string, string> = {
  harassment: 'Harassment', hate: 'Hate', sexual: 'Sexual content', violence: 'Violence or threats', self_harm: 'Self-harm',
  minor: 'Someone under 18', spam: 'Spam', scam: 'Scam', other: 'Something else',
  closed: 'Closed down', wrong_location: 'Wrong spot on the map', wrong_details: 'Wrong details', not_real: 'Not a real place',
};
const untilText = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'for good' : `until ${date.toLocaleDateString()}`;
};

function QueueItem({ item, onDone }: { item: ModerationItem; onDone: () => void }) {
  const [choice, setChoice] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const apply = async () => {
    setBusy(true);
    setFailed(false);
    const result = await moderate(item, { ...DECISIONS[Number(choice)], note });
    setBusy(false);
    if (result.success) onDone();
    else setFailed(true);
  };
  return (
    <li className="py-4 space-y-2 text-sm">
      <p className="font-bold">
        {SUBJECTS[item.subject.type] ?? item.subject.type}{item.authorHandle && <span className="font-normal"> by @{item.authorHandle}</span>}
        <span className="block text-xs font-normal text-[#65676B] dark:text-neutral-400">
          {item.reasons.map(reason => REASONS[reason] ?? reason).join(', ')} · {item.reportCount} {item.reportCount === 1 ? 'report' : 'reports'} · {new Date(item.firstReportedAt).toLocaleString()}
          {item.suspendedUntil && ` · already suspended ${untilText(item.suspendedUntil)}`}
        </span>
      </p>
      {item.text && <blockquote dir="auto" className="whitespace-pre-wrap break-words border-s-2 border-[#DBDBDB] dark:border-neutral-700 ps-3">{item.text}</blockquote>}
      {item.dmAttachment && <DmAttachmentViewer attachment={item.dmAttachment} />}
      {item.mediaUrl && <a href={item.mediaUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-[#075CE5] dark:text-blue-400">Open the attached file</a>}
      {item.details.map(detail => <p key={detail} dir="auto" className="text-xs text-[#65676B] dark:text-neutral-400">“{detail}”</p>)}
      <div className="flex gap-2">
        <select value={choice} onChange={event => setChoice(event.target.value)} aria-label="Decision" className="flex-1 min-w-0 h-11 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2">
          <option value="">Choose what to do</option>
          {DECISIONS.map((decision, index) => (item.canSuspend || decision.suspendDays === null) && <option key={decision.label} value={index}>{item.subject.type === 'place' && decision.remove ? 'Hide this place' : decision.label}</option>)}
        </select>
        <button type="button" disabled={choice === '' || busy} onClick={() => void apply()} className="h-11 px-4 rounded-xl bg-[#0866FF] text-white font-bold disabled:opacity-40 cursor-pointer">Apply</button>
      </div>
      {choice !== '' && <input value={note} onChange={event => setNote(event.target.value)} maxLength={500} placeholder="Private note (optional)" aria-label="Private note" className="w-full h-11 rounded-xl border border-[#DBDBDB] dark:border-neutral-700 bg-transparent px-3" />}
      {failed && <p role="alert" className="text-red-600 dark:text-red-400">That did not work, and nothing was changed. Please try again.</p>}
    </li>
  );
}

export function ModerationQueue() {
  const [items, setItems] = useState<ModerationItem[] | null | undefined>(undefined);
  const [suspended, setSuspended] = useState<SuspendedAccount[] | null>(null);
  const [liftFailed, setLiftFailed] = useState(false);
  const load = useCallback(async () => {
    const [queue, accounts] = await Promise.all([fetchModerationQueue(), fetchSuspendedAccounts()]);
    setItems(queue);
    setSuspended(accounts);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const lift = async (id: string) => {
    const result = await liftSuspension(id);
    setLiftFailed(!result.success);
    if (result.success) await load();
  };

  return (
    <div className="space-y-5">
      <section>
        <h4 className="text-sm font-bold">Reports waiting{items ? ` (${items.length === 100 ? 'first 100' : items.length})` : ''}</h4>
        {items === undefined && <p role="status" className="py-3 text-sm text-[#65676B] dark:text-neutral-400">Loading…</p>}
        {items === null && <p role="alert" className="py-3 text-sm text-red-600 dark:text-red-400">Reports could not be loaded. <button type="button" onClick={() => void load()} className="min-h-11 font-bold underline cursor-pointer">Try again</button></p>}
        {items?.length === 0 && <p className="py-3 text-sm text-[#65676B] dark:text-neutral-400">Nothing is waiting for you.</p>}
        <ul className="divide-y divide-[#E4E6EB] dark:divide-neutral-800">
          {items?.map(item => <QueueItem key={`${item.subject.type}:${item.subject.id}`} item={item} onDone={() => void load()} />)}
        </ul>
      </section>
      {suspended && suspended.length > 0 && (
        <section>
          <h4 className="text-sm font-bold">Suspended accounts</h4>
          <ul className="divide-y divide-[#E4E6EB] dark:divide-neutral-800">
            {suspended.map(account => (
              <li key={account.id} className="flex items-center gap-3 min-h-12 py-1 text-sm">
                <span className="flex-1 min-w-0">@{account.handle ?? 'unknown'} <span className="text-xs text-[#65676B] dark:text-neutral-400">{untilText(account.until)}{account.note && ` · ${account.note}`}</span></span>
                <button type="button" onClick={() => void lift(account.id)} className="min-h-11 px-2 font-bold text-[#075CE5] dark:text-blue-400 cursor-pointer">Lift</button>
              </li>
            ))}
          </ul>
          {liftFailed && <p role="alert" className="text-sm text-red-600 dark:text-red-400">The suspension could not be lifted. Please try again.</p>}
        </section>
      )}
    </div>
  );
}
