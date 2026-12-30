import { useState, useEffect } from 'react';
import { pollWhileVisible } from '../../lib/requests';
import { onHiddenPeopleChanged } from '../../domains/d21_safety';
import { subscribeDriftInvalidation, DriftMessage, fetchRoomMessages, sendRoomMessage, toggleMessageReaction, DriftAlias } from '../../domains/d15_drift';

export function useDriftRoomMessages(roomId: string, currentAlias: DriftAlias, currentUserId: string) {
  const [messages, setMessages] = useState<DriftMessage[]>([]);

  useEffect(() => {
    let active = true;
    let busy = false;
    let revision=0, pending=false;
    setMessages([]);
    const refresh = async () => {
      if (busy) { pending=true; return; }
      busy = true;
      const requested=revision;
      try { const rows = await fetchRoomMessages(roomId); if (active && requested===revision) setMessages(rows); }
      finally { busy = false; if (active && pending) { pending=false; void refresh(); } }
    };
    void refresh();
    const stop = pollWhileVisible(refresh, 15000);
    const unsubscribe = subscribeDriftInvalidation('room:'+roomId,refresh);
    const hidden=onHiddenPeopleChanged(()=>{ revision++; setMessages([]); void refresh(); });
    return () => { active = false; stop(); unsubscribe(); hidden(); };
  }, [roomId, currentUserId]);

  const sendMessage = async (content: string, replyingTo?: DriftMessage | null) => {
    const res = await sendRoomMessage({
      roomId,
      aliasId: currentAlias.id,
      aliasHandle: currentAlias.handle,
      avatarColor: currentAlias.avatar_color,
      gender: currentAlias.gender,
      senderUserId: currentUserId,
      content,
      replyToId: replyingTo?.id,
      replyToHandle: replyingTo?.alias_handle,
      replyToSnippet: replyingTo?.content?.substring(0, 48)
    });

    if (res.success && res.message) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message!.id)) return prev;
        return [...prev, res.message!];
      });
    }
    return res;
  };

  const toggleReaction = async (messageId: string, emoji: string) => {
    const isNowReacted = await toggleMessageReaction(messageId, currentAlias.handle, emoji, currentUserId);
    if (isNowReacted === null) return;
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const currentCount = m.reactions?.[emoji] || 0;
        const newCount = isNowReacted ? currentCount + 1 : Math.max(0, currentCount - 1);
        const myReactions = m.my_reactions || [];
        const updatedMy = isNowReacted
          ? [...myReactions, emoji]
          : myReactions.filter((e) => e !== emoji);

        return {
          ...m,
          reactions: {
            ...m.reactions,
            [emoji]: newCount
          },
          my_reactions: updatedMy
        };
      })
    );
  };

  return { messages, setMessages, sendMessage, toggleReaction };
}
