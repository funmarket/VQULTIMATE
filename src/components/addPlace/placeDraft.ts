import type { VibeCategory } from '../../domains/d05_places';

/** What the person is about to publish. Coordinates stay text so half-typed numbers are kept. */
export interface PlaceDraft {
  name: string;
  category: VibeCategory;
  address: string;
  lat: string;
  lng: string;
  phone: string;
  note: string;
  hours: string;
  imageUrl: string;
}

export const EMPTY_DRAFT: PlaceDraft = { name: '', category: 'Food', address: '', lat: '', lng: '', phone: '', note: '', hours: '', imageUrl: '' };

export function pinOf(lat: string, lng: string): { lat: number; lng: number } | null {
  if (!lat.trim() || !lng.trim()) return null;
  const pin = { lat: Number(lat), lng: Number(lng) };
  return Number.isFinite(pin.lat) && Number.isFinite(pin.lng) && Math.abs(pin.lat) <= 90 && Math.abs(pin.lng) <= 180 ? pin : null;
}

export const FIELD = 'w-full h-11 px-3.5 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl text-sm font-normal text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF]';
export const LABEL = 'block space-y-1 text-xs font-bold text-[#65676B] dark:text-neutral-400';
export const TEXT_ACTION = 'min-h-11 text-sm font-bold text-[#075CE5] dark:text-blue-400 cursor-pointer disabled:opacity-50';
export const tabClass = (active: boolean) => `min-h-11 border-b-2 text-sm font-bold whitespace-nowrap cursor-pointer ${active
  ? 'border-[#0866FF] text-[#075CE5] dark:border-blue-400 dark:text-blue-400' : 'border-transparent text-[#65676B] dark:text-neutral-400'}`;
