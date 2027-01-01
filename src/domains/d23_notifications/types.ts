export type GatheringNotificationDestination = { kind: 'activity' | 'event'; id: string };
export type NotificationDestination = GatheringNotificationDestination | { kind: 'dm'; id: string } | { kind: 'requests' };

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'alert' | 'reward' | 'trail' | 'system' | 'match' | 'dm' | 'dm_request';
  created_at: string;
  read: boolean;
  action_label?: string;
  action_url?: string;
  destination?: NotificationDestination;
}

export interface NotificationSnapshot {
  items: AppNotification[];
  ownerIds: string[];
  unreadCount: number;
}
