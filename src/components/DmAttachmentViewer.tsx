import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { FileText, Image, Mic, X } from 'lucide-react';
import { readDmAttachment, type DmAttachment } from '../domains/d14_messaging';

export function DmAttachmentViewer({ attachment }: { attachment: DmAttachment }) {
  const {t}=useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const generation = useRef(0);
  const object = useRef<string | null>(null);
  useEffect(() => () => {
    generation.current++;
    if (object.current) URL.revokeObjectURL(object.current);
    object.current = null;
  }, [attachment.path]);
  useEffect(() => {
    if (!full) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setFull(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [full]);
  const open = async () => {
    if (busy) return;
    const current = ++generation.current;
    setBusy(true); setError(null);
    try {
      const blob = await readDmAttachment(attachment);
      if (generation.current !== current) return;
      if (object.current) URL.revokeObjectURL(object.current);
      object.current = URL.createObjectURL(blob);
      setUrl(object.current);
      if (attachment.mime.startsWith('image/')) setFull(true);
    } catch { if (generation.current === current) setError(t('messages.attachmentUnavailable')); }
    finally { if (generation.current === current) setBusy(false); }
  };
  const photo = attachment.mime.startsWith('image/');
  const voice = attachment.mime.startsWith('audio/');
  const Icon = photo ? Image : voice ? Mic : FileText;
  return (
    <div className="my-1 max-w-full space-y-1">
      {!url && <button type="button" disabled={busy} onClick={() => { void open(); }} className="flex items-center gap-2 min-h-11 text-start max-w-full underline-offset-2 hover:underline"><Icon className="w-4 h-4 shrink-0" /><span className="break-all">{busy ? t('messages.loadingAttachment') : attachment.name}</span></button>}
      {error && <p role="alert" className="text-xs">{error}</p>}
      {url && photo && <button type="button" className="block max-w-full" onClick={() => setFull(true)} aria-label={t('messages.openPhoto')}><img src={url} alt={attachment.name} className="max-h-36 max-w-full rounded-lg object-contain" /></button>}
      {url && voice && <audio src={url} controls preload="metadata" className="w-full max-w-full" />}
      {url && !photo && !voice && <a href={url} download={attachment.name} className="break-all underline">{t('messages.downloadAttachment',{name:attachment.name})}</a>}
      {photo && full && url && createPortal(<div role="dialog" aria-modal="true" aria-label={t('messages.photoAttachment')} className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-5">
        <button type="button" aria-label={t('messages.closePhoto')} className="absolute right-5 top-5 text-white p-3" onClick={() => setFull(false)}><X className="w-6 h-6" /></button>
        <img src={url} alt={attachment.name} className="max-h-[85dvh] max-w-full object-contain" />
      </div>, document.body)}
    </div>
  );
}
