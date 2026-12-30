import { deleteRoomMessage, logModerationAction, updateRoomAnnouncement, DriftMessage } from '../../domains/d15_drift';

export function useDriftModeration(
  roomId: string,
  currentUserId: string,
  roomName: string,
  showToast: (msg: string) => void,
  applySavedAnnouncement: (value: string | null) => void
) {
  const saveAnnouncement = async (announcement: string | null, scope: 'room' | 'all') => {
    const res = await updateRoomAnnouncement({ roomId, announcement, scope });
    if (!res.success) throw new Error(res.error);
    applySavedAnnouncement(res.announcement);
    if (announcement === null) {
      showToast(scope === 'all' ? `Announcement unpinned from all ${res.updatedCount} rooms.` : `Announcement unpinned from ${roomName}.`);
    } else {
      showToast(scope === 'all' ? `Announcement pinned across all ${res.updatedCount} rooms!` : `Announcement pinned to ${roomName}.`);
    }
  };

  const pinMessage = async (msg: DriftMessage, scope: 'room' | 'all' = 'room') => {
    if (!msg.content) return;
    try {
      await saveAnnouncement(msg.content, scope);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Failed to pin announcement.');
    }
  };

  // Reject so the admin modal stays open with its existing error message and draft.
  const adminSetAnnouncement = (text: string, scope: 'room' | 'all') => saveAnnouncement(text, scope);
  const adminUnpinAnnouncement = (scope: 'room' | 'all') => saveAnnouncement(null, scope);

  const deleteMessage = async (msg: DriftMessage, setMessages: React.Dispatch<React.SetStateAction<DriftMessage[]>>) => {
    if (!await deleteRoomMessage(msg.id,currentUserId)) { showToast('Message could not be removed.'); return; }
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    await logModerationAction({
      roomId,
      actionType: 'delete_message',
      targetId: msg.id,
      reason: 'Deleted by moderator',
      moderatorUserId: currentUserId
    });
    showToast('Message removed.');
  };

  return { pinMessage, adminSetAnnouncement, adminUnpinAnnouncement, deleteMessage };
}
