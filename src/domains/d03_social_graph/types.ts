export interface FollowRelation {
  id: string;
  follower_id: string;
  following_id: string;
  created_at: string;
}

export interface SocialFollowResult {
  success: boolean;
  following: boolean;
  error?: string;
}

/** Directed ECHO between two people, from the first person's point of view. */
export type FollowState = 'none' | 'i_echo' | 'they_echo' | 'mutual';

export interface FollowStateResult {
  state: FollowState | null;
  error?: string;
}
