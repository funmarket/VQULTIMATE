import React, { useEffect, useState } from 'react';
import { MessageSquare } from 'lucide-react';
import { Avatar } from './Avatar';
import { SafetyMenu } from './safety/SafetySheet';
import { fetchIncomingDmRequests, respondToDmRequest, subscribeToDirectMessageChanges, type DmRequest } from '../domains/d14_messaging';

export function DmRequestsPanel({ userId, onOpen }: { userId: string; onOpen: (requesterId: string) => void }) {
  const [requests, setRequests] = useState<DmRequest[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const load = () => {
    setLoadFailed(false);
    void fetchIncomingDmRequests(userId)
      .then(setRequests)
      .catch(() => setLoadFailed(true));
  };

  useEffect(() => {
    load();
    return subscribeToDirectMessageChanges(load);
  }, [userId]);

  const answer = async (id: string, accept: boolean) => {
    setBusy(id);
    setFailed(null);
    const res = await respondToDmRequest(id, accept);
    if (res.success) setRequests(list => list.filter(item => item.id !== id));
    else setFailed(res.error || 'Your answer could not be saved. Please try again.');
    setBusy(null);
  };

  if (loadFailed) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-[#262626] dark:text-neutral-300">Couldn't check</p>
        <button type="button" onClick={load} className="px-3 py-1.5 rounded-xl bg-[#0866FF] text-white text-xs font-bold cursor-pointer">Retry</button>
      </div>
    );
  }
  if (!requests.length) {
    return <p className="text-xs text-[#65676B] dark:text-neutral-400 text-center py-8">No message requests.</p>;
  }

  return (
    <section className="space-y-2">
      <h4 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
        <MessageSquare className="w-3.5 h-3.5" />
        <span>Requests ({requests.length})</span>
      </h4>
      <ul className="space-y-2">
        {requests.map(request => (
          <li key={request.id} className="space-y-1 rounded-2xl border border-[#DBDBDB] dark:border-neutral-800 p-3">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => onOpen(request.requesterId)} className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer">
                <Avatar src={request.avatarUrl} alt={request.name} className="w-9 h-9 rounded-full object-cover shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{request.name}</p>
                  <p className="text-xs text-[#65676B] dark:text-neutral-400 truncate">{request.handle}</p>
                  {request.preview && <p className="text-xs text-[#65676B] dark:text-neutral-400 truncate">{request.preview}</p>}
                </div>
              </button>
              <button
                type="button"
                onClick={() => answer(request.id, true)}
                disabled={busy !== null}
                className="min-h-11 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Accept
              </button>
              <button
                type="button"
                onClick={() => answer(request.id, false)}
                disabled={busy !== null}
                className="min-h-11 px-2 text-xs font-bold text-[#65676B] dark:text-neutral-400 cursor-pointer disabled:opacity-50"
              >
                Decline
              </button>
              <SafetyMenu subject={{ type: 'profile', id: request.requesterId }} person={{ id: request.requesterId, label: request.handle || request.name }} />
            </div>
            {failed && busy === null && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{failed}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
