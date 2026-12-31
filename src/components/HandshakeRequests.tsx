import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Handshake } from 'lucide-react';
import { Avatar } from './Avatar';
import { acceptHandshake, declineHandshake, fetchIncomingRequests, type HandshakeRequest } from '../domains/d22_handshake';

/** Requests waiting for the signed-in person. Shows nothing when there are none. */
export function HandshakeRequests({ userId, onDecision, canAct = () => true }: { userId: string; onDecision?: () => void; canAct?: () => boolean }) {
  const { t } = useTranslation();
  const [requests, setRequests] = useState<HandshakeRequest[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const live = useRef(false);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  useEffect(() => {
    let active = true;
    setRequests([]);
    setLoadFailed(false);
    void fetchIncomingRequests(userId)
      .then(items => { if (active) setRequests(items); })
      .catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [userId]);

  const answer = async (id: string, decide: typeof acceptHandshake) => {
    if (!canAct()) return;
    setBusy(id);
    setFailed(null);
    try {
      const res = await decide(id, userId);
      if (!live.current || !canAct()) return;
      if (res.success) { setRequests(list => list.filter(r => r.id !== id)); onDecision?.(); }
      else setFailed(id);
    } catch {
      if (live.current) setFailed(id);
    } finally {
      if (live.current) setBusy(null);
    }
  };

  if (loadFailed) return <p role="alert" className="text-xs text-red-600 dark:text-red-400">{t('handshake.loadFailed')}</p>;
  if (!requests.length) return null;

  return (
    <section className="space-y-2 border-b border-[#E4E6EB] dark:border-neutral-800 pb-3">
      <h4 className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
        <Handshake className="w-3.5 h-3.5" />
        <span>{t('handshake.requests')} ({requests.length})</span>
      </h4>
      <ul className="space-y-2 max-h-[30vh] overflow-y-auto">
        {requests.map(request => (
          <li key={request.id} className="space-y-1">
            <div className="flex items-center gap-2">
              <Avatar src={request.avatarUrl} alt={request.name} className="w-9 h-9 rounded-full object-cover shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold truncate">{request.name}</p>
                <p className="text-xs text-[#65676B] dark:text-neutral-400 truncate">{request.handle}</p>
              </div>
              <button
                onClick={() => answer(request.id, acceptHandshake)}
                disabled={busy !== null}
                className="min-h-11 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {t('handshake.accept')}
              </button>
              <button
                onClick={() => answer(request.id, declineHandshake)}
                disabled={busy !== null}
                className="min-h-11 px-2 text-xs font-bold text-[#65676B] dark:text-neutral-400 cursor-pointer disabled:opacity-50"
              >
                {t('handshake.decline')}
              </button>
            </div>
            {failed === request.id && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{t('handshake.failed')}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
