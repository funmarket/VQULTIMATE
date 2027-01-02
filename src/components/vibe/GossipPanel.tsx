import React, { useEffect, useRef, useState } from 'react';
import { Avatar } from '../Avatar';
import { SafetyMenu } from '../safety/SafetySheet';
import { Heart, MessageCircle, Share2, Sparkles, Send, Camera, Users, Smile } from 'lucide-react';
import {
  createVibePost, VibePostItem, fetchCommentsForPost, VibeComment,
  addReactionToPost, removeReactionFromPost, fetchVibePosts, VIBE_POSTS_PAGE
} from '../../domains/d12_social';
import { fetchPublicProfileByHandle, UserProfile } from '../../domains/d02_profiles';
import { DriftEmojiPicker } from '../drift/DriftEmojiPicker';
import { PlaceMeetup } from '../../domains/d10_activities';
import { MeetupCard } from '../MeetupCard';
import { askForAccount } from '../../domains/d01_auth';

interface GossipPanelProps {
  initialComposer?: boolean;
  setActivePostId: React.Dispatch<React.SetStateAction<string | null>>;
  setComments: React.Dispatch<React.SetStateAction<VibeComment[]>>;
  setPosts: React.Dispatch<React.SetStateAction<VibePostItem[]>>;
  user: UserProfile | null;
  showToast: (msg: string) => void;
  posts: VibePostItem[];
  activeSubTab: 'gossip' | 'drift' | 'vibes' | 'orbit' | 'echo' | 'pulls';
  setDualCameraOpen: React.Dispatch<React.SetStateAction<boolean>>;
  spotMeetups: PlaceMeetup[];
  setSelectedProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

export function GossipPanel({ initialComposer = false, setActivePostId, setComments, setPosts, user, showToast, posts, activeSubTab, setDualCameraOpen, spotMeetups, setSelectedProfile }: GossipPanelProps) {
  const [newPostCaption, setNewPostCaption] = useState('');
  const composerRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!initialComposer) return;
    const frame = requestAnimationFrame(() => {
      composerRef.current?.scrollIntoView({ block: 'center' });
      composerRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [initialComposer]);
  const [likedPosts, setLikedPosts] = useState<Set<string>>(new Set());
  const [hasOlder, setHasOlder] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [gossipEmojiPickerOpen, setGossipEmojiPickerOpen] = useState(false);
  const handleOpenComments = async (postId: string) => {
    setActivePostId(postId);
    const comms = await fetchCommentsForPost(postId);
    setComments(comms);
  };
  const showLike = (postId: string, liked: boolean) => {
    setLikedPosts((prev) => {
      const next = new Set(prev);
      if (liked) next.add(postId);
      else next.delete(postId);
      return next;
    });
    setPosts((prev) => prev.map((p) =>
      p.id === postId ? { ...p, reactions_count: Math.max(0, p.reactions_count + (liked ? 1 : -1)) } : p));
  };
  const handleToggleLike = async (postId: string) => {
    if (!user) {
      askForAccount();
      return;
    }
    const liked = !likedPosts.has(postId);
    showLike(postId, liked);
    if (!(await (liked ? addReactionToPost(postId) : removeReactionFromPost(postId)))) {
      showLike(postId, !liked);
      showToast('Your like was not saved. Please try again.');
    }
  };
  const handleShowOlder = async () => {
    setLoadingOlder(true);
    const older = await fetchVibePosts(posts[posts.length - 1]?.created_at);
    setPosts((prev) => [...prev, ...older.filter((post) => !prev.some((p) => p.id === post.id))]);
    setHasOlder(older.length === VIBE_POSTS_PAGE);
    setLoadingOlder(false);
  };
  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPostCaption.trim()) return;
    if (!user) { askForAccount(); return; }
    const newPost: VibePostItem = {
      id: 'post_' + crypto.randomUUID(),
      user_id: user.id,
      username: user.username,
      avatar_url: user.avatar_url,
      caption: newPostCaption,
      image_url: '',
      selfie_url: undefined,
      created_at: new Date().toISOString(),
      reactions_count: 0,
      comments_count: 0
    };
    if (!(await createVibePost(newPost))) {
      showToast('Your post was not published. Please try again.');
      return;
    }
    setPosts([newPost, ...posts]);
    setNewPostCaption('');
    showToast('Vibe broadcast published to district live feed!');
  };
  const handleSharePost = async (post: VibePostItem) => {
    const shareText = `Check out this Vibe broadcast by @${post.username} on VibeQuest: "${post.caption}"`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'VibeQuest Gossip',
          text: shareText,
          url: window.location.href
        });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(`${shareText} - ${window.location.href}`);
      showToast('Post link copied to clipboard!');
    } catch {
      showToast('Share link ready!');
    }
  };

  return (
    <>
      {/* GOSSIP TAB CONTENT */}
      {activeSubTab === 'gossip' && (
        <div className="space-y-4">
          {/* Composer */}
          <form onSubmit={handleCreatePost} className="relative rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-4 space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl">
            <div className="flex space-x-3 items-start">
              <Avatar
                src={user?.avatar_url}
                alt="User"
                className="w-9 h-9 rounded-full object-cover border border-[#DBDBDB] dark:border-orange-500/40"
              />
              <textarea
                ref={composerRef}
                aria-label="Vibe post caption"
                value={newPostCaption}
                onChange={(e) => setNewPostCaption(e.target.value)}
                placeholder={`What's your vibe today, @${user?.username || 'explorer'}? Post to Gossip & My Network...`}
                className="min-w-0 flex-1 bg-transparent border-none text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none resize-none h-16"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#E4E6EB] dark:border-neutral-800 text-xs">
              <div className="flex items-center space-x-3 text-[#65676B] dark:text-neutral-400">
                <button
                  type="button"
                  onClick={() => setDualCameraOpen(true)}
                  className="flex items-center space-x-1 hover:text-[#0866FF] dark:hover:text-teal-400 transition cursor-pointer"
                  title="Capture dual photo"
                >
                  <Camera className="w-4 h-4 text-[#075CE5] dark:text-teal-400" />
                </button>
                <button
                  type="button"
                  onClick={() => setGossipEmojiPickerOpen(!gossipEmojiPickerOpen)}
                  className={`flex items-center space-x-1 hover:text-amber-600 dark:hover:text-amber-300 transition cursor-pointer ${gossipEmojiPickerOpen ? 'text-amber-700 dark:text-amber-400 font-bold' : ''}`}
                  title="Telegram & Animated Emojis"
                >
                  <Smile className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                  <span className="text-xs">Emoji</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewPostCaption(prev => prev ? `${prev} #MissionAccepted` : 'Completed District Heritage Mission! #MissionAccepted')}
                  className="flex items-center space-x-1 text-orange-700 dark:text-orange-400 font-bold hover:underline cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Mission</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewPostCaption(prev => prev ? `${prev} ✨ #VibeCheck` : 'Electric sunset vibe across the old souk. ✨ #VibeCheck')}
                  className="flex items-center space-x-1 text-purple-600 dark:text-purple-400 font-bold hover:underline cursor-pointer"
                >
                  <span>✨ Vibe</span>
                </button>
              </div>
              <button aria-label="Send"
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#0866FF] dark:bg-gradient-to-r dark:from-orange-500 dark:to-teal-500 text-white font-black text-xs shadow-sm dark:shadow-lg hover:opacity-90 transition flex items-center space-x-1 cursor-pointer"
              >
                <span>POST</span>
                <Send className="w-3 h-3" />
              </button>
            </div>

            {gossipEmojiPickerOpen && (
              <div className="absolute top-28 left-4 z-50">
                <DriftEmojiPicker
                  onSelectEmoji={(char) => {
                    setNewPostCaption(prev => prev + char);
                    setGossipEmojiPickerOpen(false);
                  }}
                  onClose={() => setGossipEmojiPickerOpen(false)}
                />
              </div>
            )}
          </form>

          {/* Vibe Signals & Gossip Feed (D12) Header */}
          <div className="flex items-center justify-between text-xs font-bold text-[#65676B] dark:text-neutral-400 px-1">
            <span className="flex items-center space-x-1.5 text-[#050505] dark:text-amber-400">
              <Sparkles className="w-3.5 h-3.5 text-[#075CE5] dark:text-amber-400" />
              <span>GOSSIP</span>
            </span>
            <span className="flex items-center space-x-1 text-emerald-700 dark:text-emerald-400 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
              <span>LIVE NETWORK</span>
            </span>
          </div>

          {/* Active Spot Meetups Cross-Feed Propagation */}
          {spotMeetups.length > 0 && (
            <div className="space-y-2.5 pb-2">
              <div className="flex items-center justify-between text-xs font-bold text-[#65676B] dark:text-neutral-400 uppercase tracking-wider px-1">
                <span className="flex items-center gap-1.5 text-[#075CE5] dark:text-blue-400 font-black">
                  <Users className="w-3.5 h-3.5" />
                  <span>Spot Meetups & Circles ({spotMeetups.length})</span>
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {spotMeetups.slice(0, 2).map((m) => (
                  <MeetupCard key={m.id} meetup={m} currentUser={user} />
                ))}
              </div>
            </div>
          )}

          {/* Posts List or Clean Empty State */}
          {posts.length > 0 ? (
            <div className="space-y-4">
              {posts.map((post) => {
                const authorUsername = post.username || 'explorer';
                const isLiked = likedPosts.has(post.id);
                return (
                  <div key={post.id} className="rounded-3xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-2xl">
                    {/* Post Header */}
                    <div className="p-4 flex items-center justify-between border-b border-[#E4E6EB] dark:border-neutral-800/80">
                      <div
                        onClick={async () => {
                          const profile = await fetchPublicProfileByHandle(authorUsername);
                          if (profile) {
                            setSelectedProfile(profile);
                          } else {
                            setSelectedProfile({
                              id: post.user_id,
                              username: authorUsername,
                              full_name: authorUsername,
                              avatar_url: post.avatar_url,
                              reputation: 0,
                              role: 'explorer',
                              created_at: post.created_at
                            });
                          }
                        }}
                        className="flex items-center space-x-3 cursor-pointer group"
                      >
                        <Avatar
                          src={post.avatar_url}
                          alt={authorUsername}
                          className="w-10 h-10 rounded-full object-cover border border-[#DBDBDB] dark:border-orange-500/40 group-hover:border-[#0866FF] dark:group-hover:border-teal-400 transition"
                        />
                        <div>
                          <h4 className="font-bold text-sm text-[#050505] dark:text-white group-hover:text-[#0866FF] dark:group-hover:text-teal-400 transition">
                            @{authorUsername}
                          </h4>
                          <p className="text-xs text-[#65676B] dark:text-neutral-400">{new Date(post.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
                        </div>
                      </div>
                      <button
                        onClick={() => handleSharePost(post)}
                        className="text-[#65676B] hover:text-[#050505] dark:text-neutral-400 dark:hover:text-white transition cursor-pointer"
                        aria-label="Share post"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <SafetyMenu subject={{ type: 'post', id: post.id }} person={post.user_id !== user?.id ? { id: post.user_id, label: `@${post.username}` } : undefined} />
                    </div>

                    {/* Post Image with PIP Selfie - only if image_url is provided */}
                    {post.image_url && post.image_url.trim() !== '' && (
                      <div className="relative aspect-[4/5] bg-[#F0F2F5] dark:bg-neutral-950">
                        <img src={post.image_url} alt="Scene" className="w-full h-full object-cover" />
                        {post.selfie_url && (
                          <div className="absolute top-4 left-4 w-24 h-32 rounded-2xl overflow-hidden border-4 border-orange-500 shadow-2xl">
                            <img src={post.selfie_url} alt="Selfie" className="w-full h-full object-cover" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* Caption & Actions */}
                    <div className="p-4 space-y-3">
                      <p className="text-sm text-[#262626] dark:text-neutral-200">{post.caption}</p>

                      <div className="flex items-center justify-between pt-2 border-t border-[#E4E6EB] dark:border-neutral-800 text-xs text-[#65676B] dark:text-neutral-400">
                        <span className="flex items-center space-x-1">
                          <Heart className={`w-3.5 h-3.5 ${isLiked ? 'text-rose-500 fill-rose-500' : 'text-rose-500 fill-rose-500/30'}`} />
                          <span className="font-bold text-[#050505] dark:text-white">{post.reactions_count}</span>
                          <span>{post.reactions_count === 1 ? 'like' : 'likes'}</span>
                        </span>
                        <span>{post.comments_count} comments</span>
                      </div>

                      <div className="grid grid-cols-3 gap-1 pt-2 border-t border-[#E4E6EB] dark:border-neutral-800 text-xs font-semibold text-[#65676B] dark:text-neutral-300">
                        <button
                          onClick={() => handleToggleLike(post.id)}
                          className={`flex items-center justify-center space-x-1.5 py-2 hover:bg-[#F0F2F5] dark:hover:bg-neutral-800/50 rounded-xl transition cursor-pointer ${
                            isLiked ? 'text-rose-500 dark:text-rose-400 font-bold' : ''
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${isLiked ? 'fill-rose-500 text-rose-500' : 'text-orange-500 dark:text-orange-400'}`} />
                          <span>{isLiked ? 'Liked' : 'Like'}</span>
                        </button>
                        <button
                          onClick={() => handleOpenComments(post.id)}
                          className="flex items-center justify-center space-x-1.5 py-2 hover:bg-[#F0F2F5] dark:hover:bg-neutral-800/50 rounded-xl transition text-[#075CE5] dark:text-teal-400 font-bold cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>Comment</span>
                        </button>
                        <button
                          onClick={() => handleSharePost(post)}
                          className="flex items-center justify-center space-x-1.5 py-2 hover:bg-[#F0F2F5] dark:hover:bg-neutral-800/50 rounded-xl transition cursor-pointer"
                        >
                          <Share2 className="w-4 h-4" />
                          <span>Share</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {hasOlder && posts.length >= VIBE_POSTS_PAGE && (
                <button
                  type="button"
                  onClick={handleShowOlder}
                  disabled={loadingOlder}
                  className="w-full min-h-11 text-sm font-bold text-[#075CE5] dark:text-teal-400 disabled:opacity-50 cursor-pointer"
                >
                  {loadingOlder ? 'Loading…' : 'Show older posts'}
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-3xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-8 text-center space-y-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl">
              <Sparkles className="w-10 h-10 text-[#075CE5] dark:text-teal-400/70 mx-auto animate-pulse" />
              <h4 className="font-black text-base text-[#050505] dark:text-white">No Vibe Signals Yet</h4>
              <p className="text-xs text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto leading-relaxed">
                Be the first explorer to drop an authentic dual-camera moment or gossip signal into your district!
              </p>
              <button
                onClick={() => setDualCameraOpen(true)}
                className="mt-2 px-5 py-2.5 rounded-2xl bg-[#0866FF] dark:bg-gradient-to-r dark:from-orange-500 dark:to-teal-500 text-white font-bold text-xs shadow-sm dark:shadow-lg transition hover:opacity-90 cursor-pointer"
              >
                Launch BeReal Camera
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

