import React, { useEffect, useState } from 'react';
import { Avatar } from '../Avatar';
import { SafetyMenu } from '../safety/SafetySheet';
import { Send, X } from 'lucide-react';
import { UserProfile } from '../../domains/d02_profiles';
import {
  sendDirectMessage, checkDmAuthorization, respondToDmRequest,
  DirectMessage, DmPairState, DM_REQUEST_DECLINED, DM_REQUEST_SENT
} from '../../domains/d14_messaging';
import { DmRequestActions } from '../DmRequestActions';

interface SecureChatModalProps {
  activeChatUser: { id: string; name: string; handle: string; avatar: string } | null;
  user: UserProfile | null;
  setChatMessages: React.Dispatch<React.SetStateAction<DirectMessage[]>>;
  chatMessages: DirectMessage[];
  setDmAuthError: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveChatUser: React.Dispatch<React.SetStateAction<{ id: string; name: string; handle: string; avatar: string } | null>>;
  dmAuthError: string | null;
}

export function SecureChatModal({ activeChatUser, user, setChatMessages, chatMessages, setDmAuthError, setActiveChatUser, dmAuthError }: SecureChatModalProps) {
  const [newChatMessage, setNewChatMessage] = useState('');
  const [pairState, setPairState] = useState<DmPairState | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [checking, setChecking] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [requestId, setRequestId] = useState<string | null>(null);
  const lastReceived = chatMessages.filter(message => message.sender_id === activeChatUser?.id).at(-1);

  const refreshAuthorization = async () => {
    if (!activeChatUser || !user) {
      setComposerOpen(false);
      setPairState(null);
      setLoadError(false);
      setAuthReady(true);
      return;
    }
    setChecking(true);
    const authCheck = await checkDmAuthorization(user.id, activeChatUser.id);
    setPairState(authCheck.state ?? null);
    setLoadError(Boolean(authCheck.loadError));
    setComposerOpen(authCheck.authorized);
    setRequestId(authCheck.state === 'request_received' ? authCheck.requestId || null : null);
    if (authCheck.authorized || authCheck.loadError || authCheck.state === 'request_sent' || authCheck.state === 'declined_sent') {
      setDmAuthError(null);
    }
    setAuthReady(true);
    setChecking(false);
  };

  useEffect(() => {
    setAuthReady(false);
    void refreshAuthorization();
  }, [activeChatUser?.id, user?.id]);

  useEffect(() => {
    if (!activeChatUser || !user) return;
    const refresh = () => { void refreshAuthorization(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [activeChatUser?.id, user?.id]);

  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChatUser || !newChatMessage.trim() || !user || !composerOpen) return;
    const res = await sendDirectMessage(user.id, activeChatUser.id, newChatMessage);
    if (res.success && res.message) {
      setChatMessages([...chatMessages, res.message]);
      setNewChatMessage('');
      setDmAuthError(null);
      await refreshAuthorization();
    } else {
      await refreshAuthorization();
      if (res.error !== DM_REQUEST_SENT && res.error !== DM_REQUEST_DECLINED) {
        setDmAuthError(res.error || 'Failed to send message');
      }
    }
  };

  const answer = async (accept: boolean) => {
    if (!requestId) return;
    setChecking(true);
    const res = await respondToDmRequest(requestId, accept);
    if (!res.success) {
      setDmAuthError(res.error || 'Your answer could not be saved. Please try again.');
      setChecking(false);
      return;
    }
    setDmAuthError(null);
    await refreshAuthorization();
  };

  return (
    <>
      {activeChatUser && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/85 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn">
          <div className="w-full sm:max-w-md bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[85vh] flex flex-col shadow-2xl text-[#050505] dark:text-white">
            <div className="flex items-center justify-between border-b border-[#E4E6EB] dark:border-neutral-800 pb-3">
              <div className="flex items-center space-x-3">
                <Avatar src={activeChatUser.avatar} alt={activeChatUser.name} className="w-9 h-9 rounded-full object-cover border border-[#DBDBDB] dark:border-teal-500/40" />
                <div>
                  <h4 className="font-bold text-sm text-[#050505] dark:text-white">{activeChatUser.name}</h4>
                  <p className="text-xs text-[#075CE5] dark:text-teal-400">@{activeChatUser.handle}</p>
                </div>
              </div>
              <SafetyMenu className="ms-auto text-[#65676B] dark:text-neutral-400"
                subject={lastReceived ? { type: 'direct_message', id: lastReceived.id } : { type: 'profile', id: activeChatUser.id }}
                person={{ id: activeChatUser.id, label: `@${activeChatUser.handle}` }} />
              <button aria-label="Close"
                onClick={() => {
                  setActiveChatUser(null);
                  setDmAuthError(null);
                }}
                className="p-1.5 rounded-xl bg-[#EFEFEF] text-[#65676B] hover:text-[#050505] dark:bg-neutral-800 dark:text-neutral-400 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 min-h-[220px]">
              {chatMessages.length > 0 ? (
                chatMessages.map((msg) => (
                  <div key={msg.id} className={`flex ${msg.sender_id === user?.id ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] p-3 rounded-2xl text-xs space-y-1 ${
                      msg.sender_id === user?.id
                        ? 'bg-[#0866FF] dark:bg-gradient-to-r dark:from-orange-500 dark:to-amber-600 text-white rounded-br-sm'
                        : 'bg-[#EFEFEF] border-[#DBDBDB] text-[#050505] dark:bg-neutral-950 border dark:border-neutral-800 dark:text-neutral-200 rounded-bl-sm'
                    }`}>
                      <p>{msg.content}</p>
                      <p className={`text-xs text-right ${msg.sender_id === user?.id ? 'text-white/75' : 'text-[#65676B] dark:text-white/60'}`}>
                        {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                  </div>
                ))
              ) : composerOpen ? (
                <div className="py-12 text-center text-xs text-[#65676B] dark:text-neutral-400 italic">
                  Send a message to start the conversation.
                </div>
              ) : null}
            </div>

            {dmAuthError && pairState !== 'request_received' && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{dmAuthError}</p>}

            {!authReady ? null : pairState === 'request_received' && requestId ? (
              <DmRequestActions
                requestId={requestId}
                person={{ id: activeChatUser.id, label: `@${activeChatUser.handle}` }}
                busy={checking}
                error={dmAuthError}
                onAccept={() => { void answer(true); }}
                onDecline={() => { void answer(false); }}
              />
            ) : composerOpen ? (
              <form onSubmit={handleSendChatMessage} className="flex items-center space-x-2 pt-2 border-t border-[#E4E6EB] dark:border-neutral-800">
                <input
                  type="text"
                  value={newChatMessage}
                  onChange={(e) => setNewChatMessage(e.target.value)}
                  placeholder="Send a private vibe message..."
                  className="min-w-0 flex-1 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF] dark:focus:border-teal-500"
                />
                <button aria-label="Send" type="submit" className="p-2.5 rounded-xl bg-[#0866FF] dark:bg-gradient-to-r dark:from-orange-500 dark:to-teal-500 text-white hover:opacity-90 transition cursor-pointer">
                  <Send className="w-4 h-4" />
                </button>
              </form>
            ) : (
              <div className="pt-2 border-t border-[#E4E6EB] dark:border-neutral-800 text-center space-y-2">
                {loadError ? (
                  <>
                    <p className="text-xs text-[#262626] dark:text-neutral-300">Couldn't check</p>
                    <button type="button" onClick={() => { void refreshAuthorization(); }} className="px-3 py-1.5 rounded-xl bg-[#0866FF] text-white text-xs font-bold cursor-pointer">Retry</button>
                  </>
                ) : (
                  <p className="text-xs font-bold text-[#65676B] dark:text-neutral-400">
                    {pairState === 'declined_sent' ? DM_REQUEST_DECLINED : DM_REQUEST_SENT}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
