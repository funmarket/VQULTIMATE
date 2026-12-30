import { useState, useEffect } from 'react';
import { onHiddenPeopleChanged } from '../../domains/d21_safety';
import { DriftPresence, fetchRoomPresenceSouls, recordRoomPresence, leaveRoomPresence, DriftAlias } from '../../domains/d15_drift';

export function useDriftPresence(roomId: string, currentUserId: string, currentAlias: DriftAlias) {
  const [activeSouls, setActiveSouls] = useState<DriftPresence[]>([]);

  useEffect(() => {
    let active=true;
    let revision=0;
    setActiveSouls([]);
    fetchRoomPresenceSouls(roomId).then((souls) => {
      if (!active || revision!==0) return;
      const hasSelf = souls.some((s) => s.user_id === 'self');
      if (!hasSelf) {
        setActiveSouls([
          {
            id: 'self',
            room_id: roomId,
            user_id: 'self',
            alias_id: currentAlias.id,
            alias_handle: currentAlias.handle,
            avatar_color: currentAlias.avatar_color,
            gender: currentAlias.gender,
            last_heartbeat: new Date().toISOString(),
            joined_at: new Date().toISOString()
          },
          ...souls
        ]);
      } else {
        setActiveSouls(souls);
      }
    });

    recordRoomPresence(roomId, currentUserId, currentAlias.id, currentAlias.handle, currentAlias.avatar_color, currentAlias.gender);

    const heartbeatInterval = setInterval(() => {
      recordRoomPresence(roomId, currentUserId, currentAlias.id, currentAlias.handle, currentAlias.avatar_color, currentAlias.gender);
      const requested=revision;
      fetchRoomPresenceSouls(roomId).then(souls => { if (active && revision===requested) setActiveSouls(souls); });
    }, 45000);

    const hidden=onHiddenPeopleChanged(()=>{ const requested=++revision; setActiveSouls([]); void fetchRoomPresenceSouls(roomId).then(souls=>{if(active && revision===requested) setActiveSouls(souls);}); });
    return () => {
      active=false; hidden();
      clearInterval(heartbeatInterval);
      leaveRoomPresence(roomId, currentUserId);
    };
  }, [roomId, currentUserId, currentAlias]);

  return { activeSouls, setActiveSouls };
}
