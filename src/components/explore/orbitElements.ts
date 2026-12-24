import type { VibePlace } from '../../domains/d03_vibe_orbit';

// Category colours follow the reference artwork (0DvcX_6bc6cde4.jpg).
const ORB_STYLES: Record<string, { glow: string; border: string; bg: string; dot: string }> = {
  Food: { glow: 'rgba(245, 158, 11, 0.5)', border: 'border-amber-400/60', bg: 'from-amber-500/30 via-neutral-950/90 to-amber-950/80', dot: 'bg-amber-400' },
  Art: { glow: 'rgba(6, 182, 212, 0.5)', border: 'border-teal-400/60', bg: 'from-teal-500/30 via-neutral-950/90 to-teal-950/80', dot: 'bg-teal-400' },
  Spots: { glow: 'rgba(168, 85, 247, 0.5)', border: 'border-purple-400/60', bg: 'from-purple-500/30 via-neutral-950/90 to-purple-950/80', dot: 'bg-purple-400' },
  Culture: { glow: 'rgba(59, 130, 246, 0.5)', border: 'border-blue-400/60', bg: 'from-blue-500/30 via-neutral-950/90 to-blue-950/80', dot: 'bg-blue-400' },
  'Night Owl': { glow: 'rgba(236, 72, 153, 0.5)', border: 'border-pink-400/60', bg: 'from-pink-500/30 via-neutral-950/90 to-pink-950/80', dot: 'bg-pink-400' }
};
const DEFAULT_STYLE = { glow: 'rgba(6, 182, 212, 0.4)', border: 'border-cyan-400/60', bg: 'from-cyan-500/30 via-neutral-950/90 to-cyan-950/80', dot: 'bg-cyan-400' };

function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text; // textContent keeps place names safe against XSS
  return node;
}

export function placeOrb(place: VibePlace): HTMLElement {
  const style = ORB_STYLES[place.category] ?? DEFAULT_STYLE;
  const orb = element('div', 'cursor-pointer group flex flex-col items-center select-none');
  const pill = element('div', `px-2.5 py-1 rounded-xl bg-gradient-to-br ${style.bg} backdrop-blur-md border ${style.border} text-[10px] font-bold text-white shadow-xl flex items-center space-x-1.5 transition-transform duration-300 group-hover:scale-110`);
  pill.style.boxShadow = `0 4px 14px ${style.glow}`;
  pill.appendChild(element('span', `w-2 h-2 rounded-full ${style.dot} animate-pulse`));
  pill.appendChild(element('span', 'truncate max-w-[110px]', place.title));
  pill.appendChild(place.is_promoted && place.vq_reward
    ? element('span', 'text-amber-300 font-bold', `+${place.vq_reward} PTS`)
    : element('span', 'text-amber-400/90 font-medium text-[9px]', '📍 Spot'));
  orb.appendChild(pill);
  orb.appendChild(element('div', `w-3.5 h-3.5 rounded-full ${style.dot} ring-4 ring-white/20 mt-1 shadow-lg transition-transform group-hover:scale-125`));
  return orb;
}

export function clusterOrb(count: number): HTMLElement {
  const orb = element('div', 'w-11 h-11 rounded-full flex items-center justify-center cursor-pointer select-none bg-neutral-950/90 text-white text-xs font-black border-2 border-cyan-400/70 ring-4 ring-cyan-500/25 shadow-xl', String(count));
  return orb;
}

export function userBeacon(): HTMLElement {
  const beacon = element('div', 'relative flex items-center justify-center cursor-pointer');
  beacon.innerHTML = `
    <div class="w-8 h-8 rounded-full bg-cyan-500/20 animate-ping absolute"></div>
    <div class="w-5 h-5 rounded-full bg-cyan-400/40 ring-4 ring-cyan-500/40 absolute"></div>
    <div class="w-3.5 h-3.5 rounded-full bg-white shadow-lg shadow-cyan-400 z-10"></div>
  `;
  return beacon;
}

export function draftPin(): HTMLElement {
  const pin = element('div', 'relative flex items-center justify-center cursor-pointer');
  pin.innerHTML = `
    <div class="w-10 h-10 rounded-full bg-amber-500/30 animate-ping absolute"></div>
    <div class="w-6 h-6 rounded-full bg-amber-400 ring-4 ring-amber-500/40 absolute shadow-lg"></div>
    <div class="w-3.5 h-3.5 rounded-full bg-white z-10"></div>
  `;
  return pin;
}
