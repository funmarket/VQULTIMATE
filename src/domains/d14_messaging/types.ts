export interface DmAttachment {
  path: string;
  mime: string;
  name: string;
  size: number;
}

export interface DirectMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string;
  created_at: string;
  read: boolean;
  attachment?: DmAttachment | null;
  is_mine?: boolean;
  partner_id?: string;
}

export type DmPairState = 'open' | 'request_sent' | 'request_received' | 'declined_sent' | 'declined_received';

export interface DmAuthorizationResult {
  authorized: boolean;
  reason?: string;
  state?: DmPairState | null;
  requestId?: string | null;
  loadError?: boolean;
}

export interface DmPairStateResult {
  state: DmPairState | null;
  requestId: string | null;
  direction: 'incoming' | 'outgoing' | null;
  error?: string;
}

export interface SendMessageResult {
  success: boolean;
  message?: DirectMessage;
  error?: string;
}

export interface DmRequest {
  id: string;
  requesterId: string;
  recipientId: string;
  status: 'pending' | 'accepted' | 'declined';
  preview: string;
  name: string;
  handle: string;
  avatarUrl: string;
}
