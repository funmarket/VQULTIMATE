import React, { useEffect, useRef, useState } from 'react';
import { Mic, Paperclip, Send, Square, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DM_FILE_ACCEPT, DM_ATTACHMENT_LIMIT, validateDmAttachment } from '../domains/d14_messaging';

const VOICE_MAX_SECONDS = 120;

type Props = {
  placeholder: string;
  accentClass: string;
  onSend: (text: string, file: File | null, messageId: string, retry: boolean) => Promise<boolean>;
};

/** Shared D14 composer, mounted only when DM authorization allows sending. */
export function DmComposer({ placeholder, accentClass, onSend }: Props) {
  const {t}=useTranslation();
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [recording, setRecording] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const alive = useRef(true);
  const cancelled = useRef(false);
  const pending = useRef<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const micPending = useRef(false);

  const cleanup = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    stream.current?.getTracks().forEach(track => track.stop());
    stream.current = null;
  };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false; cancelled.current = true;
      if (recorder.current?.state === 'recording') recorder.current.stop();
      cleanup();
    };
  }, []);
  useEffect(() => {
    if (!file || !file.type.startsWith('audio/')) { setPreview(null); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const select = (next: File | null) => {
    pending.current = null;
    setError(null);
    try { if (next) validateDmAttachment(next); setFile(next); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unsupported file.'); }
  };
  const stop = (cancel = false) => {
    cancelled.current = cancel;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    cleanup();
    setRecording(false);
  };
  const start = async () => {
    if (micPending.current || recording || busy.current) return;
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Voice recording is not available on this device.'); return;
    }
    micPending.current = true;
    setRequesting(true);
    cancelled.current = false;
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current || cancelled.current) { media.getTracks().forEach(track => track.stop()); return; }
      stream.current = media;
      const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find(type => MediaRecorder.isTypeSupported(type));
      if (!mimeType) throw new Error('This browser cannot record a supported voice format.');
      const active = new MediaRecorder(media, { mimeType, audioBitsPerSecond: 64000 });
      recorder.current = active;
      const parts: Blob[] = [];
      let byteCount = 0;
      active.ondataavailable = event => {
        if (!event.data.size) return;
        byteCount += event.data.size;
        if (byteCount > DM_ATTACHMENT_LIMIT) {
          cancelled.current = true;
          if (alive.current) setError('Your voice message exceeded 5 MB.');
          if (active.state === 'recording') active.stop();
          return;
        }
        parts.push(event.data);
      };
      active.onerror = () => {
        cancelled.current = true;
        if (active.state === 'recording') active.stop();
        cleanup();
        if (alive.current) { setRecording(false); setError('Could not record this voice message.'); }
      };
      active.onstop = () => {
        cleanup();
        recorder.current = null;
        if (!alive.current) return;
        setRecording(false);
        if (cancelled.current) return;
        const mime = active.mimeType.split(';')[0];
        const ext = mime === 'audio/mp4' ? 'm4a' : mime === 'audio/ogg' ? 'ogg' : 'webm';
        select(new File(parts, `voice.${ext}`, { type: mime }));
      };
      active.start(250);
      setSeconds(0);
      setRecording(true);
      const started = performance.now();
      timer.current = setInterval(() => {
        const elapsed = Math.floor((performance.now() - started) / 1000);
        setSeconds(elapsed);
        if (elapsed >= VOICE_MAX_SECONDS) stop();
      }, 250);
    } catch (err) {
      cleanup();
      if (alive.current) setError(err instanceof Error ? err.message : 'Microphone permission was not granted.');
    } finally {
      micPending.current = false;
      if (alive.current) setRequesting(false);
    }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || recording || requesting || (!text.trim() && !file)) return;
    busy.current = true; setSending(true); setError(null);
    const retry = pending.current !== null;
    pending.current ??= 'dm_' + crypto.randomUUID();
    try {
      const sent = await onSend(text.trim(), file, pending.current, retry);
      if (sent && alive.current) { setText(''); setFile(null); pending.current = null; }
    } catch {
      if (alive.current) setError('Your message was not sent. Try again.');
    } finally {
      busy.current = false;
      if (alive.current) setSending(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-2 pt-2 border-t border-[#E4E6EB] dark:border-zinc-800">
      {file && <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#DBDBDB] dark:border-zinc-800 p-2 text-xs">
        <span className="truncate min-w-0 flex-1">{file.name}</span>
        <span className="text-[#65676B] dark:text-zinc-400">{Math.ceil(file.size / 1024)} KB</span>
        <button type="button" disabled={sending} aria-label={t('messages.removeAttachment')} onClick={() => select(null)} className="min-h-10 min-w-10 flex items-center justify-center"><X className="w-4 h-4" /></button>
        {preview && <audio className="w-full" src={preview} controls preload="metadata" />}
      </div>}
      {recording && <div className="flex items-center gap-2 text-xs" role="status">
        <span className="text-red-600 dark:text-red-400 font-semibold">● {t('messages.recording',{seconds})}</span>
        <button type="button" onClick={() => stop()} className="min-h-10 px-2 flex items-center gap-1"><Square className="w-4 h-4" /> {t('messages.stopRecording')}</button>
        <button type="button" onClick={() => stop(true)} className="min-h-10 px-2">{t('messages.cancelRecording')}</button>
      </div>}
      {error && <p role="alert" className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      <div className="flex items-end gap-1.5">
        <input ref={input} type="file" accept={DM_FILE_ACCEPT} hidden onChange={event => { select(event.target.files?.[0] || null); event.target.value = ''; }} />
        <button type="button" aria-label={t('messages.attachFile')} disabled={sending || recording || requesting} onClick={() => input.current?.click()} className="min-h-11 min-w-10 flex items-center justify-center rounded-xl text-[#65676B] dark:text-zinc-300 disabled:opacity-50"><Paperclip className="w-5 h-5" /></button>
        <button type="button" aria-label={t('messages.recordVoice')} disabled={sending || recording || requesting} onClick={() => { void start(); }} className="min-h-11 min-w-10 flex items-center justify-center rounded-xl text-[#65676B] dark:text-zinc-300 disabled:opacity-50"><Mic className="w-5 h-5" /></button>
        <input type="text" value={text} disabled={sending || recording || requesting} placeholder={placeholder} onChange={event => { pending.current=null; setText(event.target.value); }} className="min-w-0 flex-1 min-h-11 rounded-xl bg-[#F0F2F5] dark:bg-zinc-900 border border-[#DBDBDB] dark:border-zinc-800 px-3 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-zinc-500 outline-none focus:border-[#0866FF]" />
        <button type="submit" aria-label={t('messages.sendMessage')} disabled={sending || recording || requesting || (!text.trim() && !file)} className={`min-h-11 min-w-11 rounded-xl flex items-center justify-center text-white disabled:opacity-50 ${accentClass}`}><Send className="w-4 h-4" /></button>
      </div>
    </form>
  );
}
