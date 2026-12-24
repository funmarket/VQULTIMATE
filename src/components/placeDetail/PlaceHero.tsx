import { Coffee, Compass, Landmark, Moon, Rocket, Utensils, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { VibePlace } from '../../domains/d05_places';

/**
 * Returns an appropriate icon based on category
 */
function getCategoryIcon(category: string) {
  const cat = (category || '').toLowerCase();
  if (cat.includes('food') || cat.includes('restaurant')) return <Utensils className="w-4 h-4 text-amber-400" />;
  if (cat.includes('culture') || cat.includes('history')) return <Landmark className="w-4 h-4 text-purple-400" />;
  if (cat.includes('night') || cat.includes('owl')) return <Moon className="w-4 h-4 text-indigo-400" />;
  if (cat.includes('spot') || cat.includes('café') || cat.includes('cafe')) return <Coffee className="w-4 h-4 text-amber-400" />;
  return <Compass className="w-4 h-4 text-teal-400" />;
}

/** Photo, category and close button. */
export function PlaceHero({ place, promoted, onClose }: { place: VibePlace; promoted: boolean; onClose: () => void }) {
  const categoryLabel = ((place as any).categoryLabel || place.category || 'Spots').toUpperCase();
  return (
    <div className="relative h-56 sm:h-60 w-full shrink-0">
      <img
        src={place.image_url && place.image_url.trim() !== '' ? place.image_url : 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=800&q=80'}
        alt={place.title}
        className="w-full h-full object-cover"
      />
      {/* Top-right close button */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Close spot details"
        className="absolute top-3.5 right-3.5 w-8 h-8 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center backdrop-blur-md border border-white/10 transition cursor-pointer z-10 active:scale-90"
      >
        <X className="w-4 h-4" />
      </button>

      {/* Bottom-left Category Pill (Emerald Green, uppercase, bold) */}
      <div className="absolute bottom-3 left-4 z-10 flex items-center gap-2">
        <span className="px-3.5 py-1 rounded-md bg-[#00d68f] text-neutral-950 font-black text-xs uppercase tracking-wider shadow-md">
          {categoryLabel}
        </span>
        {promoted && (
          <span className="px-2.5 py-1 rounded-md bg-amber-500 text-neutral-950 font-black text-xs uppercase tracking-wider shadow-md flex items-center gap-1">
            <Rocket className="w-3 h-3" />
            <span>Promoted</span>
          </span>
        )}
      </div>

      {/* Subtle Gradient overlay on bottom of image */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-black/30 dark:from-[#0d111a] dark:via-transparent dark:to-black/30 pointer-events-none" />
    </div>
  );
}

export function PlaceTitle({ place }: { place: VibePlace }) {
  const { t } = useTranslation();
  return (
    <div>
      <div className="flex items-center gap-2 mb-1.5">
        <span className="w-6 h-6 rounded-full bg-[#EFEFEF] dark:bg-neutral-800/80 flex items-center justify-center text-sm shadow-inner">
          {getCategoryIcon(place.category)}
        </span>
        <span className="px-2.5 py-0.5 rounded-md bg-[#E7F3FF] dark:bg-[#13233c] text-[#075CE5] dark:text-[#60a5fa] border border-[#0866FF]/20 dark:border-[#2563eb]/40 font-extrabold text-xs tracking-wider uppercase">
          {place.is_legendary ? 'LEGENDARY SPOT' : t('placeDetail.communitySpot')}
        </span>
      </div>
      <h2 className="text-2xl font-black text-[#050505] dark:text-white tracking-tight leading-tight">
        {place.title}
      </h2>
    </div>
  );
}
