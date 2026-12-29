import React, { useState, useEffect } from 'react';
import { SafetyMenu } from './safety/SafetySheet';
import { motion, AnimatePresence } from 'motion/react';
import { X, MessageSquare, Settings, ShieldCheck, Send, ArrowLeft } from 'lucide-react';
import { UserProfile } from '../domains/d01_auth';
import { fetchProfilesByIds } from '../domains/d02_profiles';
import {
  fetchAllUserDirectMessages, sendDirectMessage, checkDmAuthorization,
  respondToDmRequest, DirectMessage, DmPairState, DM_REQUEST_DECLINED, DM_REQUEST_SENT
} from '../domains/d14_messaging';
import { DmRequestActions } from './DmRequestActions';
import { DmRequestsPanel } from './DmRequestsPanel';

interface PulseDmModalProps {
  user: UserProfile | null;
  onClose: () => void;
  initialRecipient?: string | null;
  initialTab?: 'feed' | 'requests' | 'privacy';
}

export const PulseDmModal: React.FC<PulseDmModalProps> = ({ user, onClose, initialRecipient = null, initialTab = 'feed' }) => {
  const [activeTab, setActiveTab] = useState<'feed' | 'requests' | 'privacy'>(initialTab);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRecipient, setSelectedRecipient] = useState<string | null>(initialRecipient);
  const [replyContent, setReplyContent] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [pairState, setPairState] = useState<DmPairState | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [checking, setChecking] = useState(false);

  const userId = user?.id || 'guest';

  const loadMessages = async () => {
    setLoading(true);
    try {
      const items = await fetchAllUserDirectMessages(userId);
      setMessages(items);
      const partners = [...new Set(items.map(item => item.sender_id === userId ? item.recipient_id : item.sender_id))];
      if (initialRecipient && !partners.includes(initialRecipient)) partners.push(initialRecipient);
      const profiles = await fetchProfilesByIds(partners);
      setNames(Object.fromEntries(profiles.map(profile => [profile.id, profile.username])));
    } catch (e) {
      console.warn('Failed to load DMs:', e);
    } finally {
      setLoading(false);
    }
  };

  const refreshAuthorization = async (recipientId: string | null) => {
    if (!recipientId || !user?.id) {
      setComposerOpen(false);
      setPairState(null);
      setRequestId(null);
      setLoadError(false);
      setAuthReady(true);
      return;
    }
    setChecking(true);
    const authCheck = await checkDmAuthorization(user.id, recipientId);
    setPairState(authCheck.state ?? null);
    setLoadError(Boolean(authCheck.loadError));
    setComposerOpen(authCheck.authorized);
    setRequestId(authCheck.state === 'request_received' ? authCheck.requestId || null : null);
    if (authCheck.authorized || authCheck.loadError || authCheck.state === 'request_sent' || authCheck.state === 'declined_sent') setSendError(null);
    setAuthReady(true);
    setChecking(false);
  };

  useEffect(() => {
    void loadMessages();
  }, [userId]);

  useEffect(() => {
    if (initialRecipient) setSelectedRecipient(initialRecipient);
  }, [initialRecipient]);

  useEffect(() => {
    setAuthReady(false);
    setSendError(null);
    void refreshAuthorization(selectedRecipient);
  }, [selectedRecipient, user?.id]);

  useEffect(() => {
    if (!selectedRecipient || !user?.id) return;
    const refresh = () => { void refreshAuthorization(selectedRecipient); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [selectedRecipient, user?.id]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyContent.trim() || !selectedRecipient || !composerOpen) return;
    setSending(true);
    try {
      const res = await sendDirectMessage(userId, selectedRecipient, replyContent.trim());
      if (res.success) {
        setReplyContent('');
        setSendError(null);
        await refreshAuthorization(selectedRecipient);
      } else {
        await refreshAuthorization(selectedRecipient);
        if (res.error !== DM_REQUEST_SENT && res.error !== DM_REQUEST_DECLINED) {
          setSendError(res.error || 'Your message was not sent. Please try again.');
        }
      }
      await loadMessages();
    } catch (err) {
      console.warn('Failed to send DM:', err);
    } finally {
      setSending(false);
    }
  };

  const answerRequest = async (accept: boolean) => {
    if (!requestId || !selectedRecipient) return;
    setChecking(true);
    const res = await respondToDmRequest(requestId, accept);
    if (!res.success) {
      setSendError(res.error || 'Your answer could not be saved. Please try again.');
      setChecking(false);
      return;
    }
    setSendError(null);
    await refreshAuthorization(selectedRecipient);
    await loadMessages();
  };

  const nameOf = (id: string) => names[id] ? `@${names[id]}` : 'Deleted or hidden account';
  // A report from here is about the newest message received.
  const lastReceived = messages.filter(m => m.sender_id === selectedRecipient)
    .reduce<DirectMessage | null>((newest, m) => !newest || m.created_at > newest.created_at ? m : newest, null);

  const formatTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '01:07 PM';
    }
  };

  const threadMessages = selectedRecipient
    ? messages.filter(m => m.sender_id === selectedRecipient || m.recipient_id === selectedRecipient)
    : [];

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center p-4 bg-black/50 dark:bg-black/80 backdrop-blur-sm select-none font-sans">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="w-full max-w-[440px] bg-white dark:bg-zinc-950 border border-[#DBDBDB] dark:border-zinc-800 rounded-[28px] shadow-2xl dark:shadow-[0_0_60px_rgba(0,0,0,0.95)] flex flex-col overflow-hidden max-h-[85vh] text-[#050505] dark:text-white"
      >
        {/* Header matching exact reference */}
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-[#E4E6EB] dark:border-zinc-900">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#E7F3FF] dark:bg-purple-600/20 border border-[#0866FF]/20 dark:border-purple-500/30 flex items-center justify-center text-[#075CE5] dark:text-purple-400">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-[18px] font-extrabold text-[#050505] dark:text-white tracking-wide italic font-mono uppercase">
                PULSE DMS
              </h2>
              <p className="text-[12px] text-[#65676B] dark:text-zinc-400 font-medium">
                Cozy Direct Messages
              </p>
            </div>
          </div>

          <button aria-label="Close"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#EFEFEF] dark:bg-zinc-900 hover:bg-[#E4E6EB] dark:hover:bg-zinc-800 flex items-center justify-center text-[#65676B] dark:text-zinc-400 hover:text-[#050505] dark:hover:text-white transition-colors cursor-pointer border border-[#DBDBDB] dark:border-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switchers matching reference image */}
        <div className="px-6 py-3.5 border-b border-[#E4E6EB] dark:border-zinc-900 bg-[#FAFAFA] dark:bg-zinc-950/80">
          <div className="grid grid-cols-3 gap-2 p-1 bg-[#EFEFEF] dark:bg-zinc-900/90 rounded-2xl border border-[#DBDBDB] dark:border-white/5">
            <button
              onClick={() => { setActiveTab('feed'); setSelectedRecipient(null); }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'feed'
                  ? 'bg-[#0866FF] dark:bg-gradient-to-r dark:from-purple-600 dark:to-indigo-600 text-white shadow-sm dark:shadow-lg'
                  : 'text-[#65676B] dark:text-zinc-400 hover:text-[#050505] dark:hover:text-white'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              Direct Feed
            </button>
            <button
              onClick={() => { setActiveTab('requests'); setSelectedRecipient(null); }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'requests'
                  ? 'bg-[#0866FF] dark:bg-gradient-to-r dark:from-purple-600 dark:to-indigo-600 text-white shadow-sm dark:shadow-lg'
                  : 'text-[#65676B] dark:text-zinc-400 hover:text-[#050505] dark:hover:text-white'
              }`}
            >
              Requests
            </button>
            <button
              onClick={() => setActiveTab('privacy')}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'privacy'
                  ? 'bg-[#0866FF] dark:bg-gradient-to-r dark:from-purple-600 dark:to-indigo-600 text-white shadow-sm dark:shadow-lg'
                  : 'text-[#65676B] dark:text-zinc-400 hover:text-[#050505] dark:hover:text-white'
              }`}
            >
              <Settings className="w-4 h-4" />
              Privacy Rules
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {activeTab === 'privacy' ? (
            <div className="space-y-4 py-2 text-[#262626] dark:text-zinc-300">
              <div className="bg-[#F0F2F5] dark:bg-zinc-900/50 border border-[#DBDBDB] dark:border-zinc-800/80 rounded-2xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-[#075CE5] dark:text-purple-400 font-bold text-sm">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Who can read your messages</span>
                </div>
                <p className="text-xs text-[#65676B] dark:text-zinc-400 leading-relaxed">
                  You and the person you write to. A message that one of you reports is also seen by the administrator. Messages are not end-to-end encrypted.
                </p>
              </div>
              <div className="bg-[#F0F2F5] dark:bg-zinc-900/50 border border-[#DBDBDB] dark:border-zinc-800/80 rounded-2xl p-4 space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[#050505] dark:text-zinc-400">Allowed Sender Policy</span>
                <p className="text-xs text-[#65676B] dark:text-zinc-400 leading-relaxed">
                  Anyone signed in can send you a message request. People you both ECHO, or who have a confirmed Vibe with you, go straight to your inbox. Nobody you blocked can write.
                </p>
              </div>
            </div>
          ) : activeTab === 'requests' && user?.id ? (
            <DmRequestsPanel userId={user.id} onOpen={(requesterId) => { setActiveTab('feed'); setSelectedRecipient(requesterId); }} />
          ) : selectedRecipient ? (
            <div className="flex flex-col h-full space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-[#E4E6EB] dark:border-zinc-900">
                <button
                  onClick={() => setSelectedRecipient(null)}
                  className="flex items-center gap-1.5 text-xs text-[#075CE5] dark:text-purple-400 hover:text-[#075CE5] dark:hover:text-purple-300 font-bold cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Feed</span>
                </button>
                <span className="ms-auto truncate text-xs font-mono text-[#65676B] dark:text-zinc-400">{nameOf(selectedRecipient)}</span>
                <SafetyMenu subject={lastReceived ? { type: 'direct_message', id: lastReceived.id } : { type: 'profile', id: selectedRecipient }}
                  person={{ id: selectedRecipient, label: nameOf(selectedRecipient) }} />
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto max-h-[220px] pr-1">
                {threadMessages.map(m => {
                    const isMe = m.sender_id === userId;
                    return (
                      <div
                        key={m.id}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                            isMe
                              ? 'bg-[#0866FF] dark:bg-purple-600 text-white rounded-br-sm'
                              : 'bg-[#EFEFEF] dark:bg-zinc-900 border border-[#DBDBDB] dark:border-zinc-800 text-[#050505] dark:text-zinc-200 rounded-bl-sm'
                          }`}
                        >
                          {m.content}
                        </div>
                        <span className="text-xs text-[#65676B] dark:text-zinc-400 font-mono mt-1 px-1">
                          {formatTime(m.created_at)}
                        </span>
                      </div>
                    );
                  })}
              </div>

              {sendError && pairState !== 'request_received' && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{sendError}</p>}
              {!authReady ? null : pairState === 'request_received' && requestId ? (
                <DmRequestActions
                  requestId={requestId}
                  person={{ id: selectedRecipient, label: nameOf(selectedRecipient) }}
                  busy={checking}
                  error={sendError}
                  onAccept={() => { void answerRequest(true); }}
                  onDecline={() => { void answerRequest(false); }}
                />
              ) : composerOpen ? (
              <form onSubmit={handleSend} className="flex gap-2 pt-2 border-t border-[#E4E6EB] dark:border-zinc-900">
                <input
                  type="text"
                  placeholder="Write a message"
                  value={replyContent}
                  onChange={(e) => setReplyContent(e.target.value)}
                  className="min-w-0 flex-1 bg-[#F0F2F5] dark:bg-zinc-900 border border-[#DBDBDB] dark:border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-zinc-500 outline-none focus:border-[#0866FF] dark:focus:border-purple-500"
                />
                <button aria-label="Send"
                  type="submit"
                  disabled={sending || !replyContent.trim()}
                  className="bg-[#0866FF] hover:bg-[#075CE5] dark:bg-purple-600 dark:hover:bg-purple-500 disabled:opacity-50 text-white px-4 rounded-xl text-xs font-bold flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
              ) : (
                <div className="pt-2 border-t border-[#E4E6EB] dark:border-zinc-900 text-center space-y-2">
                  {loadError ? (
                    <>
                      <p className="text-xs text-[#262626] dark:text-neutral-300">Couldn't check</p>
                      <button type="button" onClick={() => { void refreshAuthorization(selectedRecipient); }} className="px-3 py-1.5 rounded-xl bg-[#0866FF] text-white text-xs font-bold cursor-pointer">Retry</button>
                    </>
                  ) : (
                    <p className="text-xs font-bold text-[#65676B] dark:text-neutral-400">
                      {pairState === 'declined_sent' ? DM_REQUEST_DECLINED : DM_REQUEST_SENT}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : loading ? (
            <div className="py-12 text-center text-xs font-mono text-[#65676B] dark:text-zinc-400 animate-pulse">
              Loading messages...
            </div>
          ) : messages.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <MessageSquare className="w-8 h-8 text-[#65676B] dark:text-zinc-400 mx-auto" />
              <p className="text-sm font-bold text-[#050505] dark:text-zinc-300">No Direct Messages</p>
              <p className="text-xs text-[#65676B] dark:text-zinc-400">Conversations from matched guardians and voyagers will appear here.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {messages.map((msg) => {
                const partner = msg.sender_id === userId ? msg.recipient_id : msg.sender_id;
                const displayName = nameOf(partner);
                const initials = (names[partner] ?? '?').slice(0, 2).toUpperCase();

                return (
                  <div
                    key={msg.id}
                    onClick={() => setSelectedRecipient(partner)}
                    className="bg-[#F0F2F5] dark:bg-zinc-900/60 hover:bg-[#E4E6EB] dark:hover:bg-zinc-900 border border-[#DBDBDB] dark:border-zinc-900 hover:border-[#0866FF]/40 dark:hover:border-purple-500/30 rounded-2xl p-3.5 flex items-start gap-3.5 transition-all cursor-pointer group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#E7F3FF] dark:bg-purple-950 border border-[#0866FF]/20 dark:border-purple-500/30 flex items-center justify-center text-[#075CE5] dark:text-purple-300 font-mono font-bold text-xs shrink-0 group-hover:scale-105 transition-transform">
                      {initials}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[13px] font-bold text-[#050505] dark:text-white font-mono tracking-wide truncate">
                          {displayName}
                        </span>
                        <span className="text-xs font-mono text-[#65676B] dark:text-zinc-400 shrink-0">
                          {formatTime(msg.created_at)}
                        </span>
                      </div>
                      <p className="text-xs text-[#65676B] dark:text-zinc-400 truncate leading-relaxed">
                        {msg.content}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="px-6 py-3 border-t border-[#E4E6EB] dark:border-zinc-900 bg-[#FAFAFA] dark:bg-zinc-950 text-center">
          <span className="text-xs font-mono text-[#65676B] dark:text-zinc-400 uppercase tracking-wider">
            Private messages
          </span>
        </div>
      </motion.div>
    </div>
  );
};
