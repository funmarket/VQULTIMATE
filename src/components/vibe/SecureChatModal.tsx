import React, { useState } from 'react';
import { Avatar } from '../Avatar';
import { SafetyMenu } from '../safety/SafetySheet';
import { Send, X, Lock } from 'lucide-react';
import { UserProfile } from '../../domains/d02_profiles';
import { sendDirectMessage, DirectMessage } from '../../domains/d14_messaging';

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
  // A report from here is about the newest message received.
  const lastReceived = chatMessages.filter(message => message.sender_id === activeChatUser?.id).at(-1);
  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChatUser || !newChatMessage.trim() || !user) return;
    
    const res = await sendDirectMessage(user.id, activeChatUser.id, newChatMessage);
    if (res.success && res.message) {
      setChatMessages([...chatMessages, res.message]);
      setNewChatMessage('');
    } else {
      setDmAuthError(res.error || 'Failed to send message');
    }
  };

  return (
    <>
      {/* 1:1 Secure Chat Modal (SOC-002) governed by D14 authorization */}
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

            {dmAuthError ? (
              <div className="py-8 px-4 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto text-red-500 dark:text-red-400">
                  <Lock className="w-6 h-6" />
                </div>
                <h4 className="font-bold text-sm text-[#050505] dark:text-white">You cannot message yet</h4>
                <p className="text-xs text-[#262626] dark:text-neutral-300 leading-relaxed max-w-xs mx-auto">
                  {dmAuthError}
                </p>
                <p className="text-xs text-amber-800 bg-amber-50 border-amber-200 dark:text-amber-300/80 dark:bg-neutral-950 p-3 rounded-xl border dark:border-neutral-800">
                  Following someone is not enough. You can message each other once one of you accepts the other's request.
                </p>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-y-auto space-y-3 min-h-[220px]">
                  {chatMessages.length > 0 ? (
                    chatMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${msg.sender_id === user?.id ? 'justify-end' : 'justify-start'}`}
                      >
                        <div
                          className={`max-w-[75%] p-3 rounded-2xl text-xs space-y-1 ${
                            msg.sender_id === user?.id
                              ? 'bg-[#0866FF] dark:bg-gradient-to-r dark:from-orange-500 dark:to-amber-600 text-white rounded-br-sm'
                              : 'bg-[#EFEFEF] border-[#DBDBDB] text-[#050505] dark:bg-neutral-950 border dark:border-neutral-800 dark:text-neutral-200 rounded-bl-sm'
                          }`}
                        >
                          <p>{msg.content}</p>
                          <p className={`text-xs text-right ${msg.sender_id === user?.id ? 'text-white/75' : 'text-[#65676B] dark:text-white/60'}`}>
                            {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-12 text-center text-xs text-[#65676B] dark:text-neutral-400 italic">
                      Confirmed Vibe established. Start your 1:1 conversation!
                    </div>
                  )}
                </div>

                <form onSubmit={handleSendChatMessage} className="flex items-center space-x-2 pt-2 border-t border-[#E4E6EB] dark:border-neutral-800">
                  <input
                    type="text"
                    value={newChatMessage}
                    onChange={(e) => setNewChatMessage(e.target.value)}
                    placeholder="Send a private vibe message..."
                    className="min-w-0 flex-1 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF] dark:focus:border-teal-500"
                  />
                  <button aria-label="Send"
                    type="submit"
                    className="p-2.5 rounded-xl bg-[#0866FF] dark:bg-gradient-to-r dark:from-orange-500 dark:to-teal-500 text-white hover:opacity-90 transition cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
