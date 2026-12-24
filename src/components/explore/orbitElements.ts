import type { VibePlace } from '../../domains/d03_vibe_orbit';

// Category colours follow the reference artwork (0DvcX_6bc6cde4.jpg). Icon shapes are from Lucide (ISC licence),
// matching the icons used elsewhere in the app.
const PIN_STYLES: Record<string, { bg: string; glow: string; icon: string }> = {
  Food: { bg: 'bg-amber-500', glow: 'rgba(245, 158, 11, 0.55)', icon: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>' },
  Art: { bg: 'bg-teal-500', glow: 'rgba(6, 182, 212, 0.55)', icon: '<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"/><circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/>' },
  Spots: { bg: 'bg-purple-500', glow: 'rgba(168, 85, 247, 0.55)', icon: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>' },
  Culture: { bg: 'bg-blue-500', glow: 'rgba(59, 130, 246, 0.55)', icon: '<path d="M10 18v-7"/><path d="M11.12 2.198a2 2 0 0 1 1.76.006l7.866 3.847c.476.233.31.949-.22.949H3.474c-.53 0-.695-.716-.22-.949z"/><path d="M14 18v-7"/><path d="M18 18v-7"/><path d="M3 22h18"/><path d="M6 18v-7"/>' },
  'Night Owl': { bg: 'bg-pink-500', glow: 'rgba(236, 72, 153, 0.55)', icon: '<path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"/>' }
};

function element(tag: string, className: string, text?: string): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text; // textContent keeps place names safe against XSS
  return node;
}

/** A category icon; the name label stays hidden until the pin is selected. */
export function placePin(place: VibePlace): HTMLElement {
  const style = PIN_STYLES[place.category] ?? PIN_STYLES.Spots;
  const pin = element('div', 'w-11 h-11 flex items-center justify-center cursor-pointer select-none');
  const disc = element('span', `w-8 h-8 rounded-full ${style.bg} text-white flex items-center justify-center ring-2 ring-white/80`);
  disc.style.boxShadow = `0 2px 10px ${style.glow}`;
  disc.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${style.icon}</svg>`;
  pin.appendChild(disc);

  const label = element('span', 'absolute bottom-full left-1/2 -translate-x-1/2 min-h-8 px-3 py-1.5 rounded-xl bg-neutral-950/95 border border-white/20 text-white text-xs font-bold whitespace-nowrap shadow-xl hidden items-center gap-1.5');
  label.dataset.pinLabel = '';
  label.appendChild(element('span', 'truncate max-w-[180px]', place.title));
  if (place.is_promoted && place.vq_reward) label.appendChild(element('span', 'text-amber-300', `+${place.vq_reward} PTS`));
  label.appendChild(element('span', 'text-white/70', '›'));
  pin.appendChild(label);
  return pin;
}

/** `x` is the pin's position across a map `width` wide, so a name near an edge opens inwards. */
export function setPinSelected(pin: HTMLElement, selected: boolean, x = 0, width = 0): void {
  const label = pin.querySelector<HTMLElement>('[data-pin-label]');
  const side = x < 120 ? 'start' : x > width - 120 ? 'end' : 'middle';
  label?.classList.toggle('left-0', side === 'start');
  label?.classList.toggle('right-0', side === 'end');
  label?.classList.toggle('left-1/2', side === 'middle');
  label?.classList.toggle('-translate-x-1/2', side === 'middle');
  label?.classList.toggle('hidden', !selected);
  label?.classList.toggle('flex', selected);
  pin.style.zIndex = selected ? '5' : '';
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
