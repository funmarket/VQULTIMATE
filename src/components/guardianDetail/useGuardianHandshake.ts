import { useEffect, useState } from 'react';
import type { VibeGuardian } from '../../domains/d06_trails';
import { askForAccount, type UserProfile } from '../../domains/d01_auth';
import {
  initiateHandshake,
  acceptHandshake,
  declineHandshake,
  getHandshakeStatus,
  HandshakeStatus
} from '../../domains/d22_handshake';

export function useGuardianHandshake(guardian: VibeGuardian, currentUser: UserProfile | null, isSelf: unknown, onToast?: (message: string) => void) {
  const [handshakeStatus, setHandshakeStatus] = useState<HandshakeStatus>('none');
  const [activeHandshakeId, setActiveHandshakeId] = useState<string | null>(null);
  const [handshakeLoading, setHandshakeLoading] = useState(false);

  // Load Handshake status
  useEffect(() => {
    let active = true;
    if (currentUser?.id && guardian.id) {
      void getHandshakeStatus(currentUser.id, guardian.id).then(res => {
        if (active) {
          setHandshakeStatus(res.status);
          if (res.handshake?.id) setActiveHandshakeId(res.handshake.id);
        }
      });
    }
    return () => { active = false; };
  }, [currentUser?.id, guardian.id]);

  // Handshake action
  const handleHandshakeAction = async () => {
    if (!currentUser) {
      askForAccount();
      return;
    }
    if (isSelf) {
      onToast?.('You cannot Handshake with your own profile.');
      return;
    }
    if (handshakeStatus === 'accepted') {
      onToast?.('You already have a verified Handshake with this Guardian.');
      return;
    }
    if (handshakeStatus === 'pending_sent') {
      onToast?.('Handshake request already sent. Awaiting Guardian confirmation.');
      return;
    }

    setHandshakeLoading(true);
    try {
      const res = await initiateHandshake(currentUser.id, guardian.id);
      if (res.success && res.handshake) {
        setHandshakeStatus('pending_sent');
        setActiveHandshakeId(res.handshake.id);
        onToast?.(`🤝 Handshake request sent to ${guardian.name}! Awaiting confirmation.`);
      } else {
        onToast?.(res.error || 'Could not initiate Handshake.');
      }
    } catch {
      onToast?.('Handshake request failed.');
    } finally {
      setHandshakeLoading(false);
    }
  };

  const handleAcceptHandshake = async () => {
    if (!activeHandshakeId || !currentUser) return;
    setHandshakeLoading(true);
    try {
      const res = await acceptHandshake(activeHandshakeId, currentUser.id);
      if (res.success) {
        setHandshakeStatus('accepted');
        onToast?.('🤝 Handshake accepted and verified!');
      } else {
        onToast?.(res.error || 'Could not accept the Handshake.');
      }
    } finally {
      setHandshakeLoading(false);
    }
  };

  const handleDeclineHandshake = async () => {
    if (!activeHandshakeId || !currentUser) return;
    setHandshakeLoading(true);
    try {
      const res = await declineHandshake(activeHandshakeId, currentUser.id);
      if (res.success) {
        setHandshakeStatus('declined');
        onToast?.('Handshake request declined.');
      } else {
        onToast?.(res.error || 'Could not decline the Handshake.');
      }
    } finally {
      setHandshakeLoading(false);
    }
  };

  return { handshakeStatus, handshakeLoading, handleHandshakeAction, handleAcceptHandshake, handleDeclineHandshake };
}
