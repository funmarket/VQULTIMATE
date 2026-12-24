import React from 'react';
import { Send } from 'lucide-react';
import { Avatar } from '../Avatar';
import type { VibeComment } from '../../domains/d12_social';

interface Props {
  comments: VibeComment[];
  draft: string;
  onDraft: (text: string) => void;
  onSend: (event: React.FormEvent) => void;
  onClose: () => void;
}

/** Comments on a post from the Home feed. */
export function HomeCommentsModal({ comments, draft, onDraft, onSend, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn">
      <div className="w-full sm:max-w-lg bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 rounded-t-3xl sm:rounded-3xl p-6 space-y-4 max-h-[80vh] flex flex-col shadow-2xl text-[#050505] dark:text-white">
        <div className="flex items-center justify-between border-b border-[#E4E6EB] dark:border-neutral-800 pb-3">
          <h3 className="font-bold text-base">District Comments</h3>
          <button
            onClick={onClose}
            className="text-xs text-[#65676B] hover:text-[#050505] dark:text-neutral-400 dark:hover:text-white px-2.5 py-1 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-3 min-h-[160px]">
          {comments.length > 0 ? (
            comments.map((comm) => (
              <div key={comm.id} className="flex space-x-3 items-start bg-[#F0F2F5] dark:bg-neutral-950/60 p-3 rounded-2xl border border-[#E4E6EB] dark:border-neutral-800">
                <Avatar src={comm.avatar_url} alt={comm.username} className="w-8 h-8 rounded-full object-cover" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[#050505] dark:text-white">@{comm.username}</span>
                    <span className="text-xs text-[#65676B] dark:text-neutral-400">
                      {new Date(comm.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-xs text-[#262626] dark:text-neutral-300 mt-1">{comm.content}</p>
                </div>
              </div>
            ))
          ) : (
            <div className="py-6 text-center text-xs text-[#65676B] dark:text-neutral-400 italic">
              No comments yet. Start the conversation!
            </div>
          )}
        </div>

        <form onSubmit={onSend} className="flex items-center space-x-2 pt-2 border-t border-[#E4E6EB] dark:border-neutral-800">
          <input
            type="text"
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            placeholder="Write a comment..."
            className="min-w-0 flex-1 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF] dark:focus:border-teal-500"
          />
          <button aria-label="Send"
            type="submit"
            className="p-2.5 rounded-xl bg-[#0866FF] dark:bg-gradient-to-r dark:from-orange-500 dark:to-teal-500 text-white hover:opacity-90 transition cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
