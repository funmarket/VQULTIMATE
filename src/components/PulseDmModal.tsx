import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { SafetyMenu } from './safety/SafetySheet';
import { motion, AnimatePresence } from 'motion/react';
import { X, MessageSquare, Settings, ShieldCheck, ArrowLeft } from 'lucide-react';
import { UserProfile } from '../domains/d01_auth';
import { fetchProfilesByIds } from '../domains/d02_profiles';
import {
  fetchAllUserDirectMessages, fetchDirectMessages, sendDirectMessage, checkDmAuthorization,
  directMessagePartner, latestDirectConversations, orderDirectMessages, subscribeToDirectMessageChanges, directMessagePreview, mergeDirectMessages, DM_PAGE_SIZE, fetchDmThreadPage, refreshDirectMessagePage,
  respondToDmRequest, DirectMessage, DmPairState, DM_REQUEST_DECLINED, DM_REQUEST_SENT
} from '../domains/d14_messaging';
import { DmRequestActions } from './DmRequestActions';
import { DmRequestsPanel } from './DmRequestsPanel';
import { useDmTimelineScroll } from './useDmTimelineScroll';
import { DmComposer } from './DmComposer';
import { DmAttachmentViewer } from './DmAttachmentViewer';
import { useOlderDmPage } from './useOlderDmPage';

interface PulseDmModalProps {
  user: UserProfile | null;
  onClose: () => void;
  initialRecipient?: string | null;
  initialTab?: 'feed' | 'requests' | 'privacy';
}

export const PulseDmModal: React.FC<PulseDmModalProps> = ({ user, onClose, initialRecipient = null, initialTab = 'feed' }) => {
  const {t}=useTranslation();
  const [activeTab, setActiveTab] = useState<'feed' | 'requests' | 'privacy'>(initialTab);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [thread, setThread] = useState<{ recipient: string; items: DirectMessage[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [inboxError, setInboxError] = useState(false);
  const [inboxMore, setInboxMore] = useState(false);
  const [threadLoadError, setThreadLoadError] = useState(false);
  const [selectedRecipient, setSelectedRecipient] = useState<string | null>(initialRecipient);
  const [sendError, setSendError] = useState<string | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [pairState, setPairState] = useState<DmPairState | null>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [checking, setChecking] = useState(false);

  const userId = user?.id || 'guest';
  const selectedRef = useRef(selectedRecipient);
  selectedRef.current = selectedRecipient;
  const inboxBusy = useRef(false);
  const authRevision = useRef(0);
  const threadRevision = useRef(0);

  const loadMessages = async (before?: DirectMessage) => {
    if (inboxBusy.current) return;
    inboxBusy.current = true;
    setInboxError(false);
    try {
      const items = await fetchAllUserDirectMessages(userId, before);
      setMessages(previous => latestDirectConversations(before || previous.length > DM_PAGE_SIZE ? [...previous, ...items] : items, userId));
      setInboxMore(items.length === DM_PAGE_SIZE);
      const partners = [...new Set(items.map(item => directMessagePartner(item, userId)).filter((id): id is string => id !== null))];
      if (initialRecipient && !partners.includes(initialRecipient)) partners.push(initialRecipient);
      const profiles = await fetchProfilesByIds(partners);
      setNames(previous => ({ ...previous, ...Object.fromEntries(profiles.map(profile => [profile.id, profile.username])) }));
    } catch (e) {
      setInboxError(true);
      console.warn('Failed to load DMs:', e);
    } finally {
      inboxBusy.current = false;
      setLoading(false);
    }
  };

  const refreshAuthorization = async (recipientId: string | null) => {
    const revision = ++authRevision.current;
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
    if (revision !== authRevision.current || selectedRef.current !== recipientId) return;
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
    setThread(null);
    setThreadLoadError(false);
    if (!selectedRecipient || !user?.id) return;
    let active = true;
    const revision = ++threadRevision.current;
    void fetchDmThreadPage(selectedRecipient,undefined,userId).then(items => {
      if (active && revision === threadRevision.current) setThread({ recipient: selectedRecipient, items });
    }).catch(() => { if (active && revision === threadRevision.current) setThreadLoadError(true); });
    return () => { active = false; };
  }, [selectedRecipient, user?.id]);

  useEffect(() => {
    setAuthReady(false);
    setComposerOpen(false);
    setSendError(null);
    void refreshAuthorization(selectedRecipient);
  }, [selectedRecipient, user?.id]);

  useEffect(() => {
    if (!user?.id || activeTab !== "feed") return;
    let active = true;
    const unsubscribe = subscribeToDirectMessageChanges(() => {
      if (!active) return;
      if (!selectedRecipient) {
        void loadMessages();
        return;
      }
      const revision=++threadRevision.current;
      void fetchDmThreadPage(selectedRecipient,undefined,userId).then(items => {
        if (active && revision === threadRevision.current) {
          setThread(previous => ({ recipient: selectedRecipient, items: refreshDirectMessagePage(previous?.recipient === selectedRecipient ? previous.items : [], items, DM_PAGE_SIZE) }));
          setThreadLoadError(false);
        }
      }).catch(() => { if (active && revision === threadRevision.current) setThreadLoadError(true); });
      void refreshAuthorization(selectedRecipient);
    });
    return () => { active = false; unsubscribe(); };
  }, [selectedRecipient, user?.id, activeTab]);

  const handleSend = async (content: string, file: File | null, messageId: string, retry: boolean): Promise<boolean> => {
    if ((!content.trim() && !file) || !selectedRecipient || !composerOpen) return false;
    try {
      const res = await sendDirectMessage(userId, selectedRecipient, content.trim(), file, messageId, retry);
      if (selectedRef.current !== selectedRecipient) return res.success;
      if (res.success && res.message) {
        setSendError(null);
        threadRevision.current++;
        const saved = res.message;
        setThread(previous => ({ recipient: selectedRecipient, items: mergeDirectMessages(previous?.recipient === selectedRecipient ? previous.items : [], [saved]) }));
        scroll.jumpToLatest();
        await refreshAuthorization(selectedRecipient);
        void loadMessages();
        return true;
      }
      await refreshAuthorization(selectedRecipient);
      if (res.error !== DM_REQUEST_SENT && res.error !== DM_REQUEST_DECLINED) {
        setSendError(res.error || 'Your message was not sent. Please try again.');
      }
      return false;
    } catch {
      setSendError('Your message was not sent. Please try again.');
      return false;
    }
  };

  const answerRequest = async (accept: boolean) => {
    if (!requestId || !selectedRecipient) return;
    setChecking(true);
    const res = await respondToDmRequest(requestId, accept);
    if (selectedRef.current !== selectedRecipient) return;
    if (!res.success) {
      setSendError(res.error || 'Your answer could not be saved. Please try again.');
      setChecking(false);
      return;
    }
    setSendError(null);
    await refreshAuthorization(selectedRecipient);
    const items = await fetchDirectMessages(userId, selectedRecipient);
    if (selectedRef.current === selectedRecipient) setThread(previous => ({ recipient: selectedRecipient, items: refreshDirectMessagePage(previous?.items || [], items, DM_PAGE_SIZE) }));
    await loadMessages();
  };

  const nameOf = (id: string) => names[id] ? `@${names[id]}` : 'Deleted or hidden account';
  // A report from here is about the newest message received.
  const threadMessages = selectedRecipient && thread?.recipient === selectedRecipient
    ? orderDirectMessages(thread.items.filter(m => directMessagePartner(m, userId) === selectedRecipient))
    : [];
  const lastReceived = threadMessages.filter(m => !(m.is_mine ?? (m.sender_id === userId))).at(-1);
  const conversations = latestDirectConversations(messages, userId);
  const scroll = useDmTimelineScroll(userId + ":" + (selectedRecipient || ""), threadMessages.at(-1)?.id, threadMessages[0]?.id);
  const older = useOlderDmPage(userId + ":" + (selectedRecipient || ""), selectedRecipient, userId, threadMessages, items => {
    scroll.preparePrepend();
    setThread(previous => ({ recipient: selectedRecipient!, items: mergeDirectMessages(previous?.items || [], items) }));
  });

  const formatTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '01:07 PM';
    }
  };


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
              onClick={() => { setActiveTab('feed'); setSelectedRecipient(null); void loadMessages(); }}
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
                  onClick={() => { setSelectedRecipient(null); void loadMessages(); }}
                  className="flex items-center gap-1.5 text-xs text-[#075CE5] dark:text-purple-400 hover:text-[#075CE5] dark:hover:text-purple-300 font-bold cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Feed</span>
                </button>
                <span className="ms-auto truncate text-xs font-mono text-[#65676B] dark:text-zinc-400">{nameOf(selectedRecipient)}</span>
                <SafetyMenu subject={lastReceived ? { type: 'direct_message', id: lastReceived.id } : { type: 'profile', id: selectedRecipient }}
                  person={{ id: selectedRecipient, label: nameOf(selectedRecipient) }} />
              </div>

              <div ref={scroll.ref} onScroll={scroll.onScroll} role="log" aria-label={t('messages.history')} className="flex-1 space-y-2 overflow-y-auto max-h-[45dvh] min-h-0 pr-1">
                {older.canLoad && <button type="button" disabled={older.busy} onClick={() => { void older.load(); }} className="w-full min-h-10 text-xs font-semibold text-[#075CE5] dark:text-purple-400">{older.busy ? t('messages.loading') : t('messages.loadOlder')}</button>}
                 {older.error && <p role="alert" className="text-xs">{t('messages.olderFailed')}</p>}
                 {threadLoadError && <button type="button" onClick={() => { if (selectedRecipient) void fetchDmThreadPage(selectedRecipient,undefined,userId).then(items => { setThread({ recipient: selectedRecipient, items }); setThreadLoadError(false); }).catch(() => setThreadLoadError(true)); }} className="text-xs text-red-600">Could not load messages. Retry</button>}
                 {threadMessages.map(m => {
                    const isMe = m.is_mine ?? (m.sender_id === userId);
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
                          {m.attachment && <DmAttachmentViewer key={m.attachment.path} attachment={m.attachment} />}
                          {!isMe && m.attachment && <SafetyMenu subject={{type: 'direct_message', id: m.id}} person={{id: selectedRecipient, label: nameOf(selectedRecipient)}} />}
                        </div>
                        <span className="text-xs text-[#65676B] dark:text-zinc-400 font-mono mt-1 px-1">
                          {formatTime(m.created_at)}
                        </span>
                      </div>
                    );
                  })}
              </div>

              {scroll.away && <button type="button" onClick={scroll.jumpToLatest} className="self-center text-xs font-semibold text-[#075CE5] dark:text-purple-400">{t('messages.jumpLatest')}</button>}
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
              <DmComposer key={userId + ':' + selectedRecipient} placeholder="Write a message" accentClass="bg-[#0866FF] dark:bg-purple-600" onSend={handleSend} />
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
          ) : inboxError && messages.length === 0 ? (
            <button type="button" onClick={() => { void loadMessages(); }} className="text-xs text-red-600">Could not load conversations. Retry</button>
          ) : messages.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <MessageSquare className="w-8 h-8 text-[#65676B] dark:text-zinc-400 mx-auto" />
              <p className="text-sm font-bold text-[#050505] dark:text-zinc-300">No Direct Messages</p>
              <p className="text-xs text-[#65676B] dark:text-zinc-400">Conversations from matched guardians and voyagers will appear here.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {inboxError && <button type="button" onClick={() => { void loadMessages(); }} className="text-xs text-red-600">Could not refresh. Retry</button>}
              {conversations.map((msg) => {
                const partner = directMessagePartner(msg,userId)!;
                const displayName = nameOf(partner);
                const initials = (names[partner] ?? '?').slice(0, 2).toUpperCase();

                return (
                  <div
                    key={partner}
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
                        {directMessagePreview(msg)}
                      </p>
                    </div>
                  </div>
                );
              })}
              {inboxMore && <button type="button" className="min-h-11 w-full text-xs font-semibold text-[#075CE5] dark:text-purple-400" onClick={() => { const before=conversations.at(-1); if (before) void loadMessages(before); }}>{t('messages.loadConversations')}</button>}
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
