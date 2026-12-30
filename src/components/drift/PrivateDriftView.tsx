import React, { useState, useEffect, useRef } from 'react';
import { SafetyMenu } from '../safety/SafetySheet';
import {
  ChevronLeft,
  Sparkles,
  Send,
  Camera,
  Mic,
  Image as ImageIcon,
  CheckCircle2,
  Clock,
  Play,
  Pause,
  AlertCircle,
  X,
  Smile
} from 'lucide-react';
import { pollWhileVisible } from '../../lib/requests';
import { onHiddenPeopleChanged } from '../../domains/d21_safety';
import {
  DriftPrivateThread,
  DriftPrivateMessage,
  subscribeDriftInvalidation,
  fetchPrivateThreadById,
  fetchPrivateMessages,
  sendPrivateMessage,
  requestVibeReveal,
  fetchRevealRequest,
  uploadPrivateDriftMedia
} from '../../domains/d15_drift';
import { DriftEmojiPicker } from './DriftEmojiPicker';

interface PrivateDriftViewProps {
  thread: DriftPrivateThread;
  currentUserId: string;
  currentHandle: string;
  onClose: () => void;
  onConfirmedVibeEstablished?: () => void;
}

export const PrivateDriftView: React.FC<PrivateDriftViewProps> = ({
  thread,
  currentUserId,
  currentHandle,
  onClose,
  onConfirmedVibeEstablished
}) => {
  const [messages, setMessages] = useState<DriftPrivateMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [sendError,setSendError]=useState<string|null>(null);
  const [sending,setSending]=useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [revealState, setRevealState] = useState<'idle' | 'pending' | 'accepted'>('idle');
  const [revealCelebration, setRevealCelebration] = useState(false);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);

  const isOnlyEmojis = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || trimmed.length > 12) return false;
    const emojiRegex = /^(\p{Extended_Pictographic}|\p{Emoji_Presentation}|\u200D|\uFE0F|\s)+$/u;
    return emojiRegex.test(trimmed);
  };

  const getEmojiAnimationClass = (char: string) => {
    if (char.includes('🔥') || char.includes('❤️‍🔥')) return 'animate-flame-flicker inline-block drop-shadow-[0_0_12px_rgba(249,115,22,0.85)]';
    if (char.includes('❤️') || char.includes('💖') || char.includes('💕') || char.includes('💗')) return 'animate-heart-pulse inline-block drop-shadow-[0_0_10px_rgba(244,63,94,0.8)]';
    if (char.includes('✨') || char.includes('⭐') || char.includes('💎')) return 'animate-star-spin inline-block drop-shadow-[0_0_10px_rgba(250,204,21,0.8)]';
    if (char.includes('⚡') || char.includes('🔮') || char.includes('🧿')) return 'animate-neon-glow inline-block drop-shadow-[0_0_12px_rgba(45,212,191,0.9)]';
    if (char.includes('🚀') || char.includes('👻')) return 'animate-emoji-float inline-block';
    if (char.includes('🎉') || char.includes('😂') || char.includes('🤣') || char.includes('👾')) return 'animate-emoji-bounce inline-block';
    if (char.includes('🤯') || char.includes('😈') || char.includes('👋')) return 'animate-emoji-shake inline-block';
    return 'animate-heart-pulse inline-block';
  };

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<any>(null);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamRef=useRef<MediaStream|null>(null);
  const activeRef=useRef(false);
  useEffect(() => {
    activeRef.current=true;
    return () => {
      activeRef.current=false;
      clearInterval(recordingTimerRef.current);
      audioPlayerRef.current?.pause();
      const recorder=mediaRecorderRef.current;
      if (recorder) { recorder.onstop=null; if (recorder.state!=='inactive') recorder.stop(); }
      streamRef.current?.getTracks().forEach(track=>track.stop());
    };
  }, [thread.id,currentUserId]);

  const partnerHandle = thread.user_1_id === 'self' ? thread.alias_2_handle : thread.alias_1_handle;
  const partnerUserId = thread.user_1_id === 'self' ? thread.user_2_id : thread.user_1_id;
  // A report from here is about the newest message received.
  const lastReceived = messages.filter(message => message.sender_user_id === partnerUserId).at(-1);

  // Calculate 3-hour expiry remaining time
  const [timeLeft, setTimeLeft] = useState('02:59:59');
  const [serverStatus, setServerStatus] = useState<DriftPrivateThread['status']>(thread.status);
  const canWrite = serverStatus === 'active' && timeLeft !== '00:00:00';

  useEffect(() => {
    const updateCountdown = () => {
      const expiresAt = new Date(thread.expires_at).getTime();
      const diff = Math.max(0, expiresAt - Date.now());
      const hours = Math.floor(diff / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);
      setTimeLeft(
        `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
      );
    };

    updateCountdown();
    const timer = setInterval(updateCountdown, 1000);
    return () => clearInterval(timer);
  }, [thread.expires_at]);

  // Load messages and reveal status
  useEffect(() => {
    let active = true;
    let busy = false;
    let revision=0, pending=false;
    setMessages([]);
    setRevealState('idle');
    const refresh = async () => {
      if (busy) { pending=true; return; }
      busy = true;
      const requested=revision;
      try {
        const [rows, reqs, status] = await Promise.all([fetchPrivateMessages(thread.id), fetchRevealRequest(thread.id), fetchPrivateThreadById(thread.id)]);
        if (!active || requested!==revision) return;
        setMessages(rows);
        setServerStatus(status?.status ?? 'closed');
        if (reqs.some(r => r.status === 'accepted')) setRevealState('accepted');
        else if (reqs.some(r => r.requester_user_id === 'self')) setRevealState('pending');
        else setRevealState('idle');
      } finally { busy = false; if (active && pending) { pending=false; void refresh(); } }
    };
    void refresh();
    const stop = pollWhileVisible(refresh, 15000);
    const unsubscribe = subscribeDriftInvalidation('thread:'+thread.id,refresh);
    const hidden=onHiddenPeopleChanged(()=>{ revision++; setMessages([]); void refresh(); });
    return () => { active = false; stop(); unsubscribe(); hidden(); };
  }, [thread.id, currentUserId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Audio recording handlers
  const startRecording = async () => {
    if (!canWrite) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!activeRef.current) { stream.getTracks().forEach(track=>track.stop()); return; }
      streamRef.current=stream;
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        stream.getTracks().forEach((track) => track.stop());

        if (!activeRef.current) return;
        setUploading(true);
        const res = await uploadPrivateDriftMedia(audioBlob, 'voice',currentUserId);
        if (!activeRef.current) return;
        setUploading(false);

        if (res.success && res.url) {
          const result=await sendPrivateMessage({
            threadId: thread.id,
            senderUserId: currentUserId,
            senderAliasHandle: currentHandle,
            content: null,
            mediaUrl: res.url,
            mediaType: 'voice',
            voiceDuration: recordingDuration || 5
          });
          if (!result.success) setSendError(result.error || 'Voice message was not sent.');
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingDuration(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      // Microphone permissions not granted or blocked in preview sandbox
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingTimerRef.current);
    }
  };

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canWrite || sending || !inputText.trim()) return;
    const text = inputText.trim();
    setSending(true); setSendError(null);

    const res = await sendPrivateMessage({
      threadId: thread.id,
      senderUserId: currentUserId,
      senderAliasHandle: currentHandle,
      content: text
    });

    setSending(false);
    if (res.success && res.message) {
      setInputText(current=>current.trim()===text?'':current);
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message!.id)) return prev;
        return [...prev, res.message!];
      });
    } else setSendError(res.error || 'Message was not sent.');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!canWrite || !file) return;

    setUploading(true);
    const res = await uploadPrivateDriftMedia(file, 'photo',currentUserId);
    setUploading(false);

    if (res.success && res.url) {
      const result=await sendPrivateMessage({
        threadId: thread.id,
        senderUserId: currentUserId,
        senderAliasHandle: currentHandle,
        content: null,
        mediaUrl: res.url,
        mediaType: 'photo'
      });
      if (!result.success) setSendError(result.error || 'Photo message was not sent.');
    }
  };

  const handleAudioPlay = (msgId: string, url: string) => {
    if (playingAudioId === msgId) {
      audioPlayerRef.current?.pause();
      setPlayingAudioId(null);
    } else {
      if (audioPlayerRef.current) audioPlayerRef.current.pause();
      const audio = new Audio(url);
      audioPlayerRef.current = audio;
      setPlayingAudioId(msgId);
      audio.play();
      audio.onended = () => setPlayingAudioId(null);
    }
  };

  const handleRevealRequest = async () => {
    if (!canWrite) return;
    const res = await requestVibeReveal(thread.id, currentUserId, partnerUserId);
    if (res.success) {
      if (res.mutualAccepted) {
        setRevealState('accepted');
        setRevealCelebration(true);
        if (onConfirmedVibeEstablished) onConfirmedVibeEstablished();
      } else {
        setRevealState('pending');
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#F0F2F5] dark:bg-[#0a0a0f] text-[#050505] dark:text-white flex flex-col animate-fadeIn select-none">
      {/* Top Bar */}
      <div className="bg-white/95 dark:bg-neutral-900/90 border-b border-[#DBDBDB] dark:border-neutral-800 p-3 flex items-center justify-between backdrop-blur-md">
        <div className="flex items-center space-x-3">
          <button aria-label="Back"
            onClick={onClose}
            className="p-2 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 hover:bg-[#E4E6EB] dark:hover:bg-neutral-700 text-[#050505] dark:text-neutral-300 dark:hover:text-white transition cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center space-x-2.5">
            <span className="text-2xl select-none">🎭</span>
            <div>
              <div className="flex items-center space-x-1.5">
                <span className="font-bold text-sm text-[#050505] dark:text-white">{partnerHandle}</span>
                <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
              </div>
              <p className="text-xs text-[#65676B] dark:text-neutral-400">Private Drift • Anonymous 1:1</p>
            </div>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <SafetyMenu subject={lastReceived ? { type: 'drift_private_message', id: lastReceived.id } : { type: 'drift_person', id: partnerUserId }}
            person={{ id: partnerUserId, label: partnerHandle }} />
          {/* 3-Hour Expiry badge */}
          <div className="px-2.5 py-1 rounded-full bg-[#F0F2F5] dark:bg-neutral-950 border border-pink-300 dark:border-pink-500/40 text-pink-700 dark:text-pink-400 font-mono text-xs flex items-center space-x-1">
            <Clock className="w-3 h-3" />
            <span>{serverStatus === 'blocked' ? 'Blocked' : !canWrite ? 'Closed' : timeLeft}</span>
          </div>

          {/* Reveal Vibe Handle button */}
          <button
            onClick={handleRevealRequest}
            disabled={!canWrite || revealState === 'accepted'}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1 cursor-pointer ${
              revealState === 'accepted'
                ? 'bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-300 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                : revealState === 'pending'
                ? 'bg-amber-50 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-500/40 text-amber-700 dark:text-amber-300'
                : 'bg-gradient-to-r from-amber-500 to-yellow-500 text-neutral-950 hover:opacity-90 shadow'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {revealState === 'accepted' ? 'Revealed' : revealState === 'pending' ? 'Pending Reveal' : '✨ Reveal'}
            </span>
          </button>
        </div>
      </div>

      {/* Ephemeral Warning Banner */}
      <div className="bg-[#FAFAFA] dark:bg-neutral-950/80 border-b border-[#E4E6EB] dark:border-neutral-800/80 px-4 py-2 text-xs text-[#65676B] dark:text-neutral-400 flex items-center justify-between">
        <span>🔒 Temporary conversation. Messages self-destruct after 3 hours.</span>
        <span className="text-pink-700 dark:text-pink-400 font-bold">Hidden names</span>
      </div>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((msg) => {
          const isMine = msg.sender_user_id === 'self';
          return (
            <div key={msg.id} className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[78%] rounded-2xl p-3 text-xs space-y-1.5 shadow-sm dark:shadow-lg ${
                  isMine
                    ? 'bg-[#0866FF] dark:bg-gradient-to-br dark:from-purple-600 dark:to-pink-600 text-white rounded-br-none'
                    : 'bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 text-[#050505] dark:text-neutral-200 rounded-bl-none'
                }`}
              >
                {!isMine && (
                  <p className="text-xs font-bold text-[#075CE5] dark:text-teal-400">{msg.sender_alias_handle}</p>
                )}

                {msg.content && (
                  isOnlyEmojis(msg.content) ? (
                    <div className="py-1">
                      <span className={`text-4xl leading-none select-none ${getEmojiAnimationClass(msg.content)}`}>
                        {msg.content}
                      </span>
                    </div>
                  ) : (
                    <p className="leading-relaxed">{msg.content}</p>
                  )
                )}

                {/* Photo attachment */}
                {msg.media_type === 'photo' && msg.media_url && (
                  <div className="rounded-xl overflow-hidden mt-1 border border-[#DBDBDB] dark:border-white/10">
                    <img src={msg.media_url} alt="Shared drift photo" className="max-h-60 w-full object-cover" />
                  </div>
                )}

                {/* Voice note playback */}
                {msg.media_type === 'voice' && msg.media_url && (
                  <div className="flex items-center space-x-2 bg-black/10 dark:bg-black/30 p-2 rounded-xl">
                    <button
                      onClick={() => handleAudioPlay(msg.id, msg.media_url!)}
                      className="w-8 h-8 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow hover:scale-105 transition cursor-pointer"
                    >
                      {playingAudioId === msg.id ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </button>
                    <div className="flex-1 h-2 bg-black/15 dark:bg-white/20 rounded-full overflow-hidden">
                      <div className={`h-full bg-teal-400 rounded-full ${playingAudioId === msg.id ? 'animate-pulse w-full' : 'w-1/3'}`} />
                    </div>
                    <span className="text-xs font-mono opacity-80">
                      0:{String(msg.voice_duration || 5).padStart(2, '0')}
                    </span>
                  </div>
                )}

                <p className="text-xs opacity-60 text-right">
                  {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {sendError && <p role="alert" className="px-4 py-2 text-sm text-red-600 dark:text-red-400">{sendError}</p>}
      {/* Recording bar if mic active */}
      {isRecording && (
        <div className="bg-rose-50 dark:bg-rose-500/20 border-t border-rose-200 dark:border-rose-500/40 p-3 flex items-center justify-between text-xs text-rose-700 dark:text-rose-300">
          <div className="flex items-center space-x-2">
            <span className="w-3 h-3 rounded-full bg-rose-500 animate-ping" />
            <span>Recording voice note... ({recordingDuration}s)</span>
          </div>
          <button
            onClick={stopRecording}
            className="px-3 py-1 rounded-xl bg-rose-500 text-white font-bold cursor-pointer"
          >
            Send Audio
          </button>
        </div>
      )}

      {/* Composer */}
      <form onSubmit={handleSendText} className="bg-white dark:bg-neutral-900 border-t border-[#DBDBDB] dark:border-neutral-800 p-3 flex items-center space-x-2 relative">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          accept="image/*"
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={!canWrite || uploading}
          className="p-2.5 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 hover:bg-[#E4E6EB] dark:hover:bg-neutral-700 text-[#65676B] dark:text-neutral-400 hover:text-[#050505] dark:hover:text-white transition cursor-pointer"
          title="Attach Photo"
        >
          <ImageIcon className="w-4 h-4" />
        </button>

        <button
          type="button"
          onMouseDown={startRecording}
          onMouseUp={stopRecording}
          onTouchStart={startRecording}
          onTouchEnd={stopRecording}
          className={`p-2.5 rounded-xl transition cursor-pointer ${
            isRecording
              ? 'bg-rose-500 text-white animate-pulse'
              : 'bg-[#EFEFEF] dark:bg-neutral-800 hover:bg-[#E4E6EB] dark:hover:bg-neutral-700 text-[#65676B] dark:text-neutral-400 hover:text-[#050505] dark:hover:text-white'
          }`}
          title="Hold to Record Voice"
        >
          <Mic className="w-4 h-4" />
        </button>

        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          placeholder="Message anonymously..."
          className="min-w-0 flex-1 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF] dark:focus:border-purple-500"
        />

        {/* Telegram Emoji picker toggle button */}
        <button
          type="button"
          onClick={() => setEmojiPickerOpen((prev) => !prev)}
          className={`p-2.5 rounded-xl transition cursor-pointer ${
            emojiPickerOpen ? 'text-amber-500 dark:text-amber-400 bg-[#EFEFEF] dark:bg-neutral-800' : 'text-[#65676B] dark:text-neutral-400 hover:text-amber-500 dark:hover:text-amber-300'
          }`}
          title="Telegram & Animated Emojis"
        >
          <Smile className="w-4 h-4" />
        </button>

        <button aria-label="Send"
          type="submit"
          disabled={!canWrite || sending || !inputText.trim() || uploading}
          className="p-2.5 rounded-xl bg-[#0866FF] hover:bg-[#075CE5] dark:bg-gradient-to-r dark:from-purple-500 dark:to-pink-500 text-white hover:opacity-90 transition disabled:opacity-40 cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      {/* Floating Telegram Drift Emoji Picker */}
      {emojiPickerOpen && (
        <div className="absolute bottom-16 right-3 sm:right-6 z-50 shadow-2xl">
          <DriftEmojiPicker
            onSelectEmoji={(char) => {
              setInputText((prev) => `${prev}${char}`);
              setEmojiPickerOpen(false);
            }}
            onClose={() => setEmojiPickerOpen(false)}
          />
        </div>
      )}

      {/* Mutual Reveal Celebration Modal */}
      {revealCelebration && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/90 backdrop-blur-md flex items-center justify-center p-4 animate-fadeIn">
          <div className="w-full max-w-sm bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-teal-500/50 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-amber-400 via-pink-500 to-teal-400 p-1 mx-auto shadow-xl">
              <div className="w-full h-full bg-white dark:bg-neutral-950 rounded-full flex items-center justify-center text-2xl">
                ✨
              </div>
            </div>

            <h3 className="font-black text-xl text-[#050505] dark:text-white font-serif">Mutual Vibe Confirmed!</h3>
            <p className="text-xs text-[#262626] dark:text-neutral-300 leading-relaxed">
              Both of you agreed to reveal your real Vibe Handles! You are now official double-matched companions.
            </p>

            <div className="p-3 bg-teal-50 dark:bg-teal-500/10 border border-teal-200 dark:border-teal-500/30 rounded-2xl text-xs text-teal-800 dark:text-teal-300">
              ⚡ You can find each other any time in your Vibes tab. A confirmed Vibe lets messages skip the request.
            </div>

            <button
              onClick={() => {
                setRevealCelebration(false);
                onClose();
              }}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 text-neutral-950 font-black text-xs shadow-lg hover:opacity-90 transition cursor-pointer"
            >
              Go to Confirmed Vibes
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
