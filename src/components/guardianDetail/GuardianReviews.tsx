import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Award, Send, Sparkles, Star } from 'lucide-react';
import type { VibeGuardian } from '../../domains/d06_trails';
import { askForAccount, type UserProfile } from '../../domains/d01_auth';
import { fetchGuardianReviews, hasReviewedGuardian, submitGuardianReview, GuardianReview } from '../../domains/d19_reviews';
import type { HandshakeStatus } from '../../domains/d22_handshake';

export function GuardianReviews({ guardian, currentUser, handshakeStatus, eligible, actor, onToast }: {
  guardian: VibeGuardian;
  currentUser: UserProfile | null;
  handshakeStatus: HandshakeStatus;
  eligible: boolean;
  actor?: string;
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
  const [alreadyReviewed, setAlreadyReviewed] = useState<boolean|null>(null);
  const live=useRef(false);
  const readGeneration=useRef(0);
  useLayoutEffect(()=>{live.current=true;return()=>{live.current=false;++readGeneration.current;};},[]);

  // Load Handshake-gated reviews
  useEffect(() => {
    let active = true;
    const generation=++readGeneration.current;
    const current=()=>active&&live.current&&generation===readGeneration.current;
    setReviewsLoading(true);
    setLoadFailed(false);
    setAlreadyReviewed(null);
    void fetchGuardianReviews(guardian.id)
      .then(items => {
        if (!current()) return;
        setReviews(items);
      })
      .catch(() => { if (current()) setLoadFailed(true); })
      .finally(() => { if (current()) setReviewsLoading(false); });
    if (currentUser?.id && actor) {
      void hasReviewedGuardian(guardian.id, currentUser.id,actor)
        .then(reviewed => { if (current()) setAlreadyReviewed(reviewed); })
        .catch(() => {if(current())setAlreadyReviewed(null);});
    }
    return () => { active = false; };
  }, [guardian.id, currentUser?.id,actor,eligible]);

  // Submit Review
  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      askForAccount();
      return;
    }
    if(!eligible||!actor||alreadyReviewed!==false||submittingReview)return;
    setReviewError(null);
    setSubmittingReview(true);
    try {
      const res = await submitGuardianReview({
        guardianId: guardian.id,
        reviewerId: currentUser.id,
        reviewerName: currentUser.full_name || currentUser.username || 'Explorer',
        reviewerAvatar: currentUser.avatar_url,
        rating: reviewRating,
        comment: reviewComment,
        expectedActor:actor
      });

      if(!live.current)return;
      if (res.success && res.review) {
        // Retire list and eligibility responses that started before the saved write.
        const saved=res.review;
        const generation=++readGeneration.current;
        setReviews(prev => [saved, ...prev.filter(item=>item.id!==saved.id)]);
        setReviewsLoading(false);
        setLoadFailed(false);
        // Re-read the authoritative list without discarding the just-confirmed row on an outage.
        void fetchGuardianReviews(guardian.id).then(items=>{
          if(live.current&&generation===readGeneration.current)
            setReviews(items.some(item=>item.id===saved.id)?items:[saved,...items].slice(0,100));
        }).catch(()=>{
          if(live.current&&generation===readGeneration.current)setLoadFailed(true);
        });
        setReviewComment('');
        setAlreadyReviewed(true);
        onToast?.(t('guardianDetail.reviewPosted'));
      } else if (res.error === 'You already reviewed this Guardian.') {
        setAlreadyReviewed(true);
        setReviewError(t('guardianDetail.alreadyReviewed'));
      } else if (res.error === 'Handshake required before reviews can be posted.') {
        setReviewError(t('guardianDetail.handshakeRequired'));
      } else {
        setReviewError(res.notSaved ? t('guardianDetail.reviewNotSaved') : res.error || t('guardianDetail.reviewNotSaved'));
      }
    } catch (err) {
      if(!live.current)return;
      setReviewError(err instanceof Error ? err.message : t('guardianDetail.reviewNotSaved'));
    } finally {
      if(live.current)setSubmittingReview(false);
    }
  };

  const canWriteReview = Boolean(currentUser&&actor&&eligible&&handshakeStatus==='accepted'&&alreadyReviewed===false);
  const blockedCopy = alreadyReviewed
    ? t('guardianDetail.alreadyReviewed')
    : handshakeStatus === 'accepted' && (!eligible||alreadyReviewed===null)
      ? 'Review eligibility unavailable. Reconnect to refresh.'
      : handshakeStatus === 'pending_sent' || handshakeStatus === 'pending_received'
      ? t('guardianDetail.handshakePending')
      : handshakeStatus === 'declined'
        ? t('guardianDetail.handshakeDeclined')
        : t('guardianDetail.handshakeRequired');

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
      {loadFailed && reviews.length>0 && <p role="status" className="text-xs text-amber-600">{t('guardianDetail.reviewsFailed')}</p>}
      {reviewsLoading ? (
        <div className="p-4 text-center text-xs text-[#65676B] dark:text-zinc-400 font-mono">
          Loading verified reviews...
        </div>
      ) : loadFailed && reviews.length === 0 ? (
        <p role="alert" className="p-4 text-center text-xs text-red-600 dark:text-red-400">{t('guardianDetail.reviewsFailed')}</p>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl bg-[#FAFAFA] dark:bg-zinc-900/40 border border-[#E4E6EB] dark:border-zinc-800/80 p-5 text-center text-xs text-[#65676B] dark:text-zinc-400">
          {t('guardianDetail.noReviews')}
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
      {canWriteReview ? (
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
          <span>{alreadyReviewed ? '⭐' : '🔒'}</span>
          <span>{blockedCopy}</span>
        </div>
      )}
    </div>
  );
}
