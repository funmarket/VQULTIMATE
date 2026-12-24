import { useEffect, useState } from 'react';

/** A person's photo, or their initials when there is none or it does not load. Never someone else's picture. */
export function Avatar({ src, alt, className = '' }: { src?: string | null; alt: string; className?: string }) {
  const url = src?.trim() || null;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (url && !failed) return <img src={url} alt={alt} className={className} onError={() => setFailed(true)} referrerPolicy="no-referrer" />;
  const words = alt.replace(/[@_.-]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const initials = words.slice(0, 2).map(word => [...word][0]).join('').toLocaleUpperCase() || '?';
  return (
    <span role="img" aria-label={alt || 'No photo'} style={{ containerType: 'size' }}
      className={`${className} inline-flex shrink-0 items-center justify-center overflow-hidden bg-[#E7F3FF] text-[#0755C9] dark:bg-neutral-800 dark:text-neutral-200`}>
      <span aria-hidden="true" className="font-bold leading-none" style={{ fontSize: '40cqmin' }}>{initials}</span>
    </span>
  );
}
