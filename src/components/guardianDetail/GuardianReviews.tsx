import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Award, Send, Sparkles, Star } from 'lucide-react';
import type { VibeGuardian } from '../../domains/d06_trails';
import { askForAccount, type UserProfile } from '../../domains/d01_auth';
import { fetchGuardianReviews, submitGuardianReview, GuardianReview } from '../../domains/d19_reviews';
import type { HandshakeStatus } from '../../domains/d22_handshake';

export function GuardianReviews({ guardian, currentUser, handshakeStatus, onToast }: {
  guardian: VibeGuardian;
  currentUser: UserProfile | null;
  handshakeStatus: HandshakeStatus;
  onToast?: (message: string) => void;
}) {
  const { t } = useTranslation();
  const [loadFailed, setLoadFailed] = useState(false);
  const [reviews, setReviews] = useState<GuardianReview[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);

  // Load Handshake-gated reviews
  useEffect(() => {
    let active = true;
    setReviewsLoading(true);
    setLoadFailed(false);
    setReviews([]);
    void fetchGuardianReviews(guardian.id)
      .then(items => { if (active) setReviews(items); })
      .catch(() => { if (active) setLoadFailed(true); })
      .finally(() => { if (active) setReviewsLoading(false); });
    return () => { active = false; };
  }, [guardian.id]);

  // Submit Review
  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      askForAccount();
      return;
    }
    setReviewError(null);
    setSubmittingReview(true);
    try {
      const res = await submitGuardianReview({
        guardianId: guardian.id,
        reviewerId: currentUser.id,
        reviewerName: currentUser.full_name || currentUser.username || 'Explorer',
        reviewerAvatar: currentUser.avatar_url,
        rating: reviewRating,
        comment: reviewComment
      });

      if (res.success && res.review) {
        setReviews(prev => [res.review!, ...prev]);
        setReviewComment('');
        onToast?.('⭐ Verified review posted successfully!');
      } else {
        setReviewError(res.notSaved ? t('guardianDetail.reviewNotSaved') : res.error || 'Could not submit review.');
      }
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Review submission failed.');
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="p-6 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
          <Award className="w-4 h-4 text-amber-700 dark:text-amber-400" />
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            HANDSHAKE-GATED REVIEWS{reviewsLoading || loadFailed ? '' : ` (${reviews.length})`}
          </span>
        </div>
        <span className="text-xs font-mono text-[#65676B] dark:text-zinc-400">
          Max 111 chars
        </span>
      </div>

      {/* Reviews display */}
      {reviewsLoading ? (
        <div className="p-4 text-center text-xs text-[#65676B] dark:text-zinc-400 font-mono">
          Loading verified reviews...
        </div>
      ) : loadFailed && reviews.length === 0 ? (
        <p role="alert" className="p-4 text-center text-xs text-red-600 dark:text-red-400">{t('guardianDetail.reviewsFailed')}</p>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl bg-[#FAFAFA] dark:bg-zinc-900/40 border border-[#E4E6EB] dark:border-zinc-800/80 p-5 text-center text-xs text-[#65676B] dark:text-zinc-400">
          No reviews yet. Complete a Handshake to share the first review!
        </div>
      ) : (
        <div className="space-y-2">
          {reviews.map(rev => (
            <div key={rev.id} className="rounded-xl bg-[#FAFAFA] dark:bg-zinc-900/50 border border-[#E4E6EB] dark:border-zinc-800/80 p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full bg-purple-50 dark:bg-purple-900/50 border border-purple-200 dark:border-purple-500/30 flex items-center justify-center text-xs text-purple-700 dark:text-purple-300 font-bold">
                    {rev.reviewer_name.slice(0, 1)}
                  </span>
                  <span className="text-xs font-bold text-[#050505] dark:text-zinc-200">{rev.reviewer_name}</span>
                </div>
                <div className="flex items-center gap-0.5 text-amber-500 dark:text-amber-400 text-xs">
                  {Array.from({ length: rev.rating }).map((_, i) => (
                    <Star key={i} className="w-3 h-3 fill-amber-500 dark:fill-amber-400" />
                  ))}
                </div>
              </div>
              <p className="text-xs text-[#262626] dark:text-zinc-300 font-normal dark:font-light leading-relaxed">
                &ldquo;{rev.comment}&rdquo;
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Handshake Gating State */}
      {handshakeStatus === 'accepted' ? (
        <form onSubmit={handleSubmitReview} className="rounded-2xl bg-[#F0F2F5] dark:bg-zinc-900/60 border border-[#E4E6EB] dark:border-zinc-800 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Verified Handshake Review
            </span>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map(star => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setReviewRating(star)}
                  className={`text-sm cursor-pointer ${star <= reviewRating ? 'text-amber-500 dark:text-amber-400' : 'text-[#65676B] dark:text-zinc-400'}`}
                >
                  ★
                </button>
              ))}
            </div>
          </div>

          <textarea
            maxLength={111}
            rows={2}
            required
            placeholder="Share your verified encounter experience (max 111 chars)..."
            value={reviewComment}
            onChange={e => setReviewComment(e.target.value)}
            className="w-full bg-white dark:bg-zinc-950 border border-[#DBDBDB] dark:border-zinc-800 rounded-xl p-2.5 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-zinc-500 outline-none focus:border-[#0866FF] dark:focus:border-amber-500"
          />

          <div className="flex items-center justify-between">
            <span className="text-xs font-mono text-[#65676B] dark:text-zinc-400">
              {reviewComment.length}/111
            </span>
            <button
              type="submit"
              disabled={submittingReview || !reviewComment.trim()}
              className="px-3.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-neutral-950 font-bold text-xs flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3 h-3" />
              <span>{submittingReview ? 'Posting...' : 'Post Review'}</span>
            </button>
          </div>
          {reviewError && <p role="alert" className="text-red-600 dark:text-red-400 text-xs">{reviewError}</p>}
        </form>
      ) : (
        <div className="p-3 rounded-xl bg-[#FAFAFA] dark:bg-zinc-900/40 border border-[#E4E6EB] dark:border-zinc-800/80 text-center text-xs text-[#65676B] dark:text-zinc-400 flex items-center justify-center gap-2">
          <span>🔒</span>
          <span>Handshake required before reviews can be posted.</span>
        </div>
      )}
    </div>
  );
}
