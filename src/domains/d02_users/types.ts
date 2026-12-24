export interface UserProfile {
  id: string;
  username: string;
  full_name: string;
  avatar_url: string;
  bio?: string;
  district?: string;
  interests?: string[];
  city?: string;
  /** Missing when it could not be read; never guessed. */
  vq_balance?: number;
  reputation: number;
  role: 'guardian' | 'explorer' | 'admin';
  created_at: string;
  tier?: string;
  trust_score?: number;
}
