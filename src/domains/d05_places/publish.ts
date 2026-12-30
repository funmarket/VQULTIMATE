/** D05 commands that create places. Nothing else in the app writes the places table. */
import { supabase } from '@/lib/supabase';
import { FRESHNESS } from '../../lib/features';
import type { VibePlace } from './types';

const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

/** Stores the photo in the signed-in person's own folder and returns its public link. */
export async function uploadPlacePhoto(file: File): Promise<string> {
  const extension = PHOTO_TYPES[file.type];
  if (!extension) throw new Error('Choose a JPG, PNG or WebP photo.');
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in to add a photo.');
  const path = `${data.session.user.id}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from('place_photos').upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error('The photo could not be uploaded. Try again, or publish without a photo.');
  return supabase.storage.from('place_photos').getPublicUrl(path).data.publicUrl;
}

export interface NewPlace {
  name: string;
  category: string;
  description: string;
  image_url: string | null;
  lat: number;
  lng: number;
  created_by: string;
  address: string;
  phone?: string;
  opening_hours?: string;
}

// Not every column: the table fills some counts with sample numbers nobody gave.
const SHOWN = 'id, name, category, description, address, phone, lat, lng, image_url, created_by';

/** Saves the place, then reads it back so success is only reported for a row everyone can see. */
export async function publishPlace(place: NewPlace): Promise<VibePlace> {
  const { data, error } = await supabase.from('places').insert([place]).select(SHOWN).single();
  if (error) throw new Error(`Publication rejected: ${error.message}`);
  if (!data || !data.id || data.created_by !== place.created_by) {
    throw new Error('Server confirmation failed or creator identity mismatch.');
  }
  const places = supabase.from('places');
  const readback = FRESHNESS
    ? places.select('id, name, created_by, lat, lng, image_url, opening_hours')
    : places.select('id, name, created_by, lat, lng, image_url');
  const { data: saved, error: readError } = await readback
    .eq('id', data.id)
    .single();
  if (readError || !saved || saved.created_by !== place.created_by) {
    throw new Error('Database readback verification failed.');
  }
  return { ...data, title: data.name, image_url: data.image_url ?? '', opening_hours: FRESHNESS && 'opening_hours' in saved ? saved.opening_hours as string | null : undefined, pulse_intensity: 0 } as VibePlace;
}
