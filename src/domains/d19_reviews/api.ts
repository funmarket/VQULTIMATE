import { supabase } from '@/lib/supabase';
import { GuardianReview } from './types';
import { hasCompletedHandshake } from '../d22_handshake';

function mapReview(row: Record<string, unknown>): GuardianReview {
  return {
    id: String(row.id),
    guardian_id: String(row.guardian_id),
    reviewer_id: String(row.user_id || row.reviewer_id || ''),
    reviewer_name: String(row.user_name || row.reviewer_name || 'Explorer'),
    reviewer_avatar: (row.user_avatar_url || row.reviewer_avatar) as string | undefined,
    rating: Number(row.rating),
    comment: String(row.comment || ''),
    created_at: String(row.created_at || '')
  };
}

function reviewWriteError(message: string | undefined): string {
  const text = message || '';
  if (/already reviewed/i.test(text)) return 'You already reviewed this Guardian.';
  if (/handshake required/i.test(text)) return 'Handshake required before reviews can be posted.';
  if (/cannot review themselves/i.test(text)) return 'Guardians cannot review themselves.';
  if (/profile first/i.test(text)) return 'Create your profile first.';
  if (/sign in/i.test(text)) return 'Sign in before submitting a review.';
  return 'Could not submit review.';
}

export async function fetchGuardianReviews(guardianId: string): Promise<GuardianReview[]> {
  if (!guardianId) return [];

  const { data, error } = await supabase
    .from('guardian_reviews')
    .select('*')
    .eq('guardian_id', guardianId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error || !data) throw new Error('Could not load Guardian reviews: ' + (error?.message || 'No result'));

  return (data as Record<string, unknown>[]).map(mapReview);
}

export async function hasReviewedGuardian(guardianId: string, reviewerId: string): Promise<boolean> {
  if (!guardianId || !reviewerId) return false;
  const { data, error } = await supabase
    .from('guardian_reviews')
    .select('id')
    .eq('guardian_id', guardianId)
    .eq('user_id', reviewerId)
    .limit(1);
  if (error) throw new Error('Could not check your review: ' + error.message);
  return Boolean(data?.length);
}

export async function submitGuardianReview(input: {
  guardianId: string;
  reviewerId: string;
  reviewerName: string;
  reviewerAvatar?: string;
  rating: number;
  comment: string;
}): Promise<{ success: boolean; review?: GuardianReview; error?: string; notSaved?: boolean }> {
  if (!input.reviewerId) return { success: false, error: 'Sign in before submitting a review.' };
  if (!input.guardianId) return { success: false, error: 'Target Guardian is required.' };
  if (input.reviewerId === input.guardianId) {
    return { success: false, error: 'Guardians cannot review themselves.' };
  }

  const trimmed = input.comment.trim();
  if (!trimmed) return { success: false, error: 'Review text cannot be empty.' };
  if (trimmed.length > 111) {
    return { success: false, error: 'Review cannot exceed 111 characters.' };
  }

  // Handshake gating check per reference specification. The database enforces the same rule.
  const isEligible = await hasCompletedHandshake(input.reviewerId, input.guardianId);
  if (!isEligible) {
    return { success: false, error: 'Handshake required before reviews can be posted.' };
  }

  const already = await hasReviewedGuardian(input.guardianId, input.reviewerId);
  if (already) {
    return { success: false, error: 'You already reviewed this Guardian.' };
  }

  const rating = Math.max(1, Math.min(5, Math.round(input.rating || 5)));
  const { data, error } = await supabase
    .from('guardian_reviews')
    .insert([{
      id: 'rev_' + crypto.randomUUID(),
      guardian_id: input.guardianId,
      user_id: input.reviewerId,
      // Placeholders only. The database stamps the profile name, photo and Handshake.
      user_name: 'Explorer',
      user_avatar_url: null,
      rating,
      comment: trimmed
    }])
    .select()
    .single();

  if (error || !data) {
    console.warn('Guardian review was not saved:', error?.message);
    const mapped = reviewWriteError(error?.message);
    if (mapped !== 'Could not submit review.') return { success: false, error: mapped };
    return { success: false, notSaved: true };
  }
  return { success: true, review: mapReview(data as Record<string, unknown>) };
}
