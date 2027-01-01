import React from 'react';
import { Bell } from 'lucide-react';
import { useGatheringReminder, type GatheringReminderKind } from '../../domains/d23_notifications';

interface Props {
  profileId?: string | null;
  kind: GatheringReminderKind;
  id: string;
  /** Changes when the canonical owner refreshes membership, cancellation or the saved schedule. */
  revision: string;
}

export function GatheringReminderButton({ profileId, kind, id, revision }: Props) {
  const reminder = useGatheringReminder(profileId, kind, id, revision);
  if (!profileId) return null;
  const value = reminder.value;
  if (reminder.status === 'loading') return <p role="status" className="text-xs">Checking reminder…</p>;
  if (reminder.status === 'unavailable' || !value) return <div role="alert" className="text-xs">
    {reminder.error || 'Reminder unavailable.'}{' '}
    <button type="button" className="underline font-bold" onClick={() => void reminder.refresh()}>Retry reminder</button>
  </div>;
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" aria-pressed={value.enabled} disabled={reminder.saving || (!value.enabled && !value.eligible)}
      onClick={() => void reminder.toggle()}
      className={`py-3 px-3 rounded-xl text-xs font-bold flex items-center gap-1 disabled:opacity-50 ${value.enabled?'bg-[#E7F3FF] text-[#075CE5] dark:bg-teal-950 dark:text-teal-300':'bg-[#E4E6EB] dark:bg-neutral-800'}`}>
      <Bell size={16} className={value.enabled?'fill-current':undefined} aria-hidden="true"/>Remind me
    </button>
    {reminder.saving?<span role="status" className="text-xs">Saving reminder…</span>:
      <span className="text-xs text-[#65676B] dark:text-neutral-400">{value.enabled?'Reminder enabled.':value.eligible?'60 minutes before start.':'Available for eligible upcoming participants.'}</span>}
    {reminder.error&&<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{reminder.error}</p>}
  </div>;
}
