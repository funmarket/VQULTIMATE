import { supabase } from '@/lib/supabase';
import type { DriftEmoji } from './types';

// Drift Emojis (Telegram-style animated & standard emojis)
export const CANONICAL_DRIFT_EMOJIS: DriftEmoji[] = [
  // Animated
  { id: 'anim_fire', name: 'Cosmic Flame', category: 'animated', character: '🔥', animation_type: 'flame', is_animated: true, sort_order: 1 },
  { id: 'anim_heart', name: 'Pulsing Heart', category: 'animated', character: '❤️', animation_type: 'pulse', is_animated: true, sort_order: 2 },
  { id: 'anim_sparkles', name: 'Starlight Spin', category: 'animated', character: '✨', animation_type: 'spin', is_animated: true, sort_order: 3 },
  { id: 'anim_party', name: 'Confetti Pop', category: 'animated', character: '🎉', animation_type: 'bounce', is_animated: true, sort_order: 4 },
  { id: 'anim_rocket', name: 'Wavelength Launch', category: 'animated', character: '🚀', animation_type: 'float', is_animated: true, sort_order: 5 },
  { id: 'anim_mindblown', name: 'Mind Explosion', category: 'animated', character: '🤯', animation_type: 'shake', is_animated: true, sort_order: 6 },
  { id: 'anim_laugh', 'name': 'Rolling Tears', category: 'animated', character: '🤣', animation_type: 'bounce', is_animated: true, sort_order: 7 },
  { id: 'anim_lightning', name: 'Electric Frequency', category: 'animated', character: '⚡', animation_type: 'glow', is_animated: true, sort_order: 8 },
  { id: 'anim_crystal', name: 'Aura Crystal', category: 'animated', character: '🔮', animation_type: 'glow', is_animated: true, sort_order: 9 },
  { id: 'anim_alien', name: 'Pixel Invader', category: 'animated', character: '👾', animation_type: 'bounce', is_animated: true, sort_order: 10 },
  { id: 'anim_ghost', name: 'Medina Ghost', category: 'animated', character: '👻', animation_type: 'float', is_animated: true, sort_order: 11 },
  { id: 'anim_wave', name: 'Ocean Current', category: 'animated', character: '🌊', animation_type: 'pulse', is_animated: true, sort_order: 12 },
  { id: 'anim_100', name: 'Full Energy', category: 'animated', character: '💯', animation_type: 'pulse', is_animated: true, sort_order: 13 },
  { id: 'anim_sunglasses', name: 'Chill Master', category: 'animated', character: '😎', animation_type: 'glow', is_animated: true, sort_order: 14 },
  { id: 'anim_devil', name: 'Neon Imp', category: 'animated', character: '😈', animation_type: 'shake', is_animated: true, sort_order: 15 },
  { id: 'anim_eyes', name: 'Drift Radar Eyes', category: 'animated', character: '👀', animation_type: 'pulse', is_animated: true, sort_order: 16 },
  { id: 'anim_kiss', name: 'Breeze Kiss', category: 'animated', character: '😘', animation_type: 'pulse', is_animated: true, sort_order: 17 },
  { id: 'anim_diamond', name: 'Diamond Gem', category: 'animated', character: '💎', animation_type: 'spin', is_animated: true, sort_order: 18 },

  // Vibes & Hearts
  { id: 'vibe_heart_red', name: 'Red Heart', category: 'vibes', character: '❤️', animation_type: 'pulse', is_animated: false, sort_order: 20 },
  { id: 'vibe_heart_fire', name: 'Heart on Fire', category: 'vibes', character: '❤️‍🔥', animation_type: 'flame', is_animated: true, sort_order: 21 },
  { id: 'vibe_heart_sparkle', name: 'Sparkling Heart', category: 'vibes', character: '💖', animation_type: 'glow', is_animated: false, sort_order: 22 },
  { id: 'vibe_heart_purple', name: 'Purple Heart', category: 'vibes', character: '💜', animation_type: 'pulse', is_animated: false, sort_order: 23 },
  { id: 'vibe_heart_teal', name: 'Cyan Heart', category: 'vibes', character: '🩵', animation_type: 'pulse', is_animated: false, sort_order: 24 },
  { id: 'vibe_heart_orange', name: 'Orange Heart', category: 'vibes', character: '🧡', animation_type: 'pulse', is_animated: false, sort_order: 25 },
  { id: 'vibe_heart_yellow', name: 'Yellow Heart', category: 'vibes', character: '💛', animation_type: 'pulse', is_animated: false, sort_order: 26 },
  { id: 'vibe_heart_green', name: 'Green Heart', category: 'vibes', character: '💚', animation_type: 'pulse', is_animated: false, sort_order: 27 },
  { id: 'vibe_heart_blue', name: 'Blue Heart', category: 'vibes', character: '💙', animation_type: 'pulse', is_animated: false, sort_order: 28 },
  { id: 'vibe_heart_double', name: 'Two Hearts', category: 'vibes', character: '💕', animation_type: 'pulse', is_animated: false, sort_order: 29 },

  // Smiles
  { id: 'smile_grin', name: 'Grinning Face', category: 'smiles', character: '😀', animation_type: 'pulse', is_animated: false, sort_order: 40 },
  { id: 'smile_joy', name: 'Tears of Joy', category: 'smiles', character: '😂', animation_type: 'bounce', is_animated: false, sort_order: 41 },
  { id: 'smile_cool', name: 'Sunglasses', category: 'smiles', character: '😎', animation_type: 'glow', is_animated: false, sort_order: 42 },
  { id: 'smile_star_eyes', name: 'Star-Struck', category: 'smiles', character: '🤩', animation_type: 'spin', is_animated: false, sort_order: 43 },
  { id: 'smile_love', name: 'Heart Eyes', category: 'smiles', character: '😍', animation_type: 'pulse', is_animated: false, sort_order: 44 },
  { id: 'smile_smirk', name: 'Smirking Face', category: 'smiles', character: '😏', animation_type: 'shake', is_animated: false, sort_order: 45 },
  { id: 'smile_wink', name: 'Winking Face', category: 'smiles', character: '😉', animation_type: 'bounce', is_animated: false, sort_order: 46 },
  { id: 'smile_blush', name: 'Blushing Smile', category: 'smiles', character: '😊', animation_type: 'pulse', is_animated: false, sort_order: 47 },
  { id: 'smile_halo', name: 'Angel Smile', category: 'smiles', character: '😇', animation_type: 'glow', is_animated: false, sort_order: 48 },
  { id: 'smile_warm', name: 'Smiling with Hearts', category: 'smiles', character: '🥰', animation_type: 'pulse', is_animated: false, sort_order: 49 },
  { id: 'smile_party', name: 'Partying Face', category: 'smiles', character: '🥳', animation_type: 'bounce', is_animated: false, sort_order: 50 },
  { id: 'smile_thinking', name: 'Thinking Face', category: 'smiles', character: '🤔', animation_type: 'bounce', is_animated: false, sort_order: 51 },

  // Gestures
  { id: 'gest_wave', name: 'Waving Hand', category: 'gestures', character: '👋', animation_type: 'shake', is_animated: false, sort_order: 60 },
  { id: 'gest_thumbsup', name: 'Thumbs Up', category: 'gestures', character: '👍', animation_type: 'bounce', is_animated: false, sort_order: 61 },
  { id: 'gest_peace', name: 'Victory Peace', category: 'gestures', character: '✌️', animation_type: 'bounce', is_animated: false, sort_order: 62 },
  { id: 'gest_clap', name: 'Clapping Hands', category: 'gestures', character: '👏', animation_type: 'bounce', is_animated: false, sort_order: 63 },
  { id: 'gest_pray', name: 'Folded Hands', category: 'gestures', character: '🙏', animation_type: 'pulse', is_animated: false, sort_order: 64 },
  { id: 'gest_handshake', name: 'Handshake', category: 'gestures', character: '🤝', animation_type: 'pulse', is_animated: false, sort_order: 65 },
  { id: 'gest_flex', name: 'Flexed Biceps', category: 'gestures', character: '💪', animation_type: 'pulse', is_animated: false, sort_order: 66 },
  { id: 'gest_fingerheart', name: 'Finger Heart', category: 'gestures', character: '🫰', animation_type: 'pulse', is_animated: false, sort_order: 67 },
  { id: 'gest_rock', name: 'Sign of the Horns', category: 'gestures', character: '🤘', animation_type: 'shake', is_animated: false, sort_order: 68 },

  // Symbols
  { id: 'symb_fire', name: 'Flame', category: 'symbols', character: '🔥', animation_type: 'flame', is_animated: false, sort_order: 80 },
  { id: 'symb_sparkles', name: 'Sparkles', category: 'symbols', character: '✨', animation_type: 'spin', is_animated: false, sort_order: 81 },
  { id: 'symb_zap', name: 'High Voltage', category: 'symbols', character: '⚡', animation_type: 'glow', is_animated: false, sort_order: 82 },
  { id: 'symb_hundred', name: 'Hundred Points', category: 'symbols', character: '💯', animation_type: 'pulse', is_animated: false, sort_order: 83 },
  { id: 'symb_crystal', name: 'Crystal Ball', category: 'symbols', character: '🔮', animation_type: 'glow', is_animated: false, sort_order: 84 },
  { id: 'symb_nazar', name: 'Nazar Amulet', category: 'symbols', character: '🧿', animation_type: 'glow', is_animated: false, sort_order: 85 },
  { id: 'symb_target', name: 'Bullseye', category: 'symbols', character: '🎯', animation_type: 'spin', is_animated: false, sort_order: 86 },
  { id: 'symb_note', name: 'Musical Notes', category: 'symbols', character: '🎶', animation_type: 'float', is_animated: false, sort_order: 87 }
];

export async function fetchDriftEmojis(): Promise<DriftEmoji[]> {
  try {
    const { data, error } = await supabase
      .from('drift_emojis')
      .select('*')
      .order('sort_order', { ascending: true })
      .limit(500);

    if (!error && data && data.length > 0) {
      return data as DriftEmoji[];
    }
  } catch (err) {
    console.warn('fetchDriftEmojis warning, falling back to canonical:', err);
  }
  return CANONICAL_DRIFT_EMOJIS;
}
