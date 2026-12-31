export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: 'alert' | 'reward' | 'trail' | 'system' | 'match' | 'dm' | 'dm_request';
  created_at: string;
  read: boolean;
  action_label?: string;
  action_url?: string;
}

export interface NotificationSnapshot {
  items: AppNotification[];
  ownerIds: string[];
  unreadCount: number;
}
