/**
 * Create Vibe Flash Modal Component
 * Allows creators to launch secret after-hours flash events with duration, entry rules, VQ Hunt pools, and 1 event photo.
 */

import React, { useState, useEffect } from 'react';
import { X, Zap, Sparkles, MapPin, Clock, DollarSign, Shield, Send, Camera } from 'lucide-react';
import { VibeFlashCategory } from '../domains/d18_challenges';
import { createVibeFlash, recoverFlashPublication, acknowledgeFlashPublication, cancelFlashPublication } from '../domains/d18_challenges';
import { getDeviceLocation, type UserCoordinates } from '../domains/d04_geo_presence';
import { fetchNearbyPlaces, type VibePlace } from '../domains/d05_places';
import { askForAccount, type UserProfile } from '../domains/d01_auth';

interface CreateVibeFlashModalProps {
  isOpen: boolean;
  user: UserProfile | null;
  onClose: () => void;
  onCreated: () => void;
}

const CATEGORIES: VibeFlashCategory[] = [
  'Secret Pop-up',
  'After-Hours',
  'Rooftop / Underground',
  'Live Music / DJ',
  'Flash Meetup',
  'House / Private Vibe'
];

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        const maxDim = 900;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(e.target?.result as string || '');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = e.target?.result as string;
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export const CreateVibeFlashModal: React.FC<CreateVibeFlashModalProps> = ({
  isOpen,
  user,
  onClose,
  onCreated
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [vibeType, setVibeType] = useState<VibeFlashCategory>('Secret Pop-up');
  const [venueName, setVenueName] = useState('');
  const [address, setAddress] = useState('');
  const [point, setPoint] = useState<UserCoordinates | null>(null);
  const [places, setPlaces] = useState<VibePlace[]>([]);
  const [placeId, setPlaceId] = useState('');
  const [locating, setLocating] = useState(false);
  const locateVenue = async () => {
    setLocating(true); setErrorMsg(null);
    try {
      const gps = await getDeviceLocation();
      if (!gps.coords) { setErrorMsg(gps.error || 'Location unavailable.'); return; }
      if(placeId){setVenueName('');setAddress('');}
      setPlaceId('');setPoint(gps.coords);
      setPlaces(await fetchNearbyPlaces(gps.coords));
    } catch { setErrorMsg('Venue location unavailable.'); }
    finally { setLocating(false); }
  };
  const [durationMinutes, setDurationMinutes] = useState<number>(120);
  const [entryType, setEntryType] = useState<'Free' | 'Paid' | 'Guestlist / Password'>('Free');
  const [entryPriceTnd, setEntryPriceTnd] = useState('');
  const [entryRules, setEntryRules] = useState('');
  const [parkingNotes, setParkingNotes] = useState('');
  const [maxCapacity, setMaxCapacity] = useState<number>(20);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [photoFailed,setPhotoFailed]=useState(false);
  useEffect(()=>{
    let current=true;
    if(isOpen&&user)recoverFlashPublication(user.id).then(saved=>{
      if(current&&saved){onCreated();void acknowledgeFlashPublication(user.id);}
    }).catch(()=>undefined);
    return ()=>{current=false;};
  },[isOpen,user?.id]);
  const closeDraft=()=>{
    if(submitting)return;
    if(user)void cancelFlashPublication(user.id).catch(()=>undefined);
    onClose();
  };
  if (!isOpen) return null;

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file);
      setPhotoUrl(compressed);setPhotoFailed(false);
    } catch {
      setPhotoFailed(true);setErrorMsg('Failed to process uploaded photo.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if(locating||submitting)return;
    if (!user) {
      askForAccount();
      return;
    }
    if(photoFailed){setErrorMsg('Select a valid photo before publishing.');return;}
    if (!title.trim()) {
      setErrorMsg('Please enter a Vibe Flash title.');
      return;
    }

    if (!point || !venueName.trim()) { setErrorMsg('Select a venue or confirm your public venue point.'); return; }
    setSubmitting(true);
    setErrorMsg(null);

    const res = await createVibeFlash({
      title: title.trim(),
      description: description.trim(),
      vibeType,
      venueName: venueName.trim(),
      address: address.trim(),
      placeId: placeId || undefined,
      lat: point.lat,
      lng: point.lng,
      creatorId: user.id,
      creatorName: user.username || user.full_name || 'Explorer',
      creatorAvatar: user.avatar_url,
      startsAt: new Date().toISOString(),
      durationMinutes,
      entryType,
      entryPriceTnd: entryPriceTnd.trim() || undefined,
      entryRules: entryRules.trim() || undefined,
      parkingTransportNotes: parkingNotes.trim() || undefined,
      photo_url: photoUrl || undefined,
      photos: photoUrl ? [photoUrl] : [],
      maxCapacity
    });

    setSubmitting(false);
    if (!res.success) {
      setErrorMsg(res.error || 'Failed to create Vibe Flash.');
      return;
    }

    void acknowledgeFlashPublication(user.id);
    onCreated();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 dark:bg-black/85 backdrop-blur-md overflow-y-auto"
    >
      <div className="relative w-full max-w-lg bg-white dark:bg-[#14101c] border border-[#DBDBDB] dark:border-fuchsia-500/50 rounded-[28px] overflow-hidden shadow-2xl text-[#050505] dark:text-white my-auto flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="p-5 border-b border-[#E4E6EB] dark:border-neutral-800 flex items-center justify-between bg-[#FAFAFA] dark:bg-gradient-to-r dark:from-fuchsia-950/40 dark:via-neutral-900 dark:to-neutral-900">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-fuchsia-50 dark:bg-fuchsia-500/20 text-fuchsia-700 dark:text-fuchsia-400 border border-fuchsia-200 dark:border-fuchsia-500/40">
              <Zap className="w-5 h-5 fill-fuchsia-500 dark:fill-fuchsia-400" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#050505] dark:text-white tracking-wide">
                Launch ⚡ Vibe Flash
              </h3>
              <p className="text-xs text-[#65676B] dark:text-neutral-400">
                Drop secret after-hours events or pop-up gatherings
              </p>
            </div>
          </div>
          <button
            onClick={closeDraft}
            aria-label="Close"
            className="p-2 text-[#65676B] dark:text-neutral-400 hover:text-[#050505] dark:hover:text-white rounded-xl hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {errorMsg && (
            <div className="p-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-500/40 text-red-700 dark:text-red-200 rounded-xl">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="font-bold text-[#262626] dark:text-neutral-300 uppercase tracking-wider">Vibe Category</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CATEGORIES.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setVibeType(cat)}
                  className={`py-2 px-3 rounded-xl border text-left font-bold transition cursor-pointer ${
                    vibeType === cat
                      ? 'border-fuchsia-500 bg-fuchsia-50 dark:bg-fuchsia-950/50 text-fuchsia-700 dark:text-fuchsia-300 shadow-sm'
                      : 'border-[#DBDBDB] dark:border-neutral-800 bg-[#F0F2F5] dark:bg-neutral-900/60 text-[#262626] dark:text-neutral-400 hover:bg-[#E4E6EB] dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-bold text-[#262626] dark:text-neutral-300 uppercase tracking-wider">Flash Title</label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. Rooftop Sunset Synthwave Jam"
              required
              className="w-full px-3.5 py-2.5 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-fuchsia-500 text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-bold text-[#262626] dark:text-neutral-300 uppercase tracking-wider">Venue / Location Name</label>
              <input
                type="text"
                value={venueName}
                disabled={locating||submitting}
                onChange={e => { setVenueName(e.target.value); if(placeId){setPlaceId(''); setPoint(null);} }}
                placeholder="e.g. Secret Rooftop Loft"
                className="w-full px-3.5 py-2.5 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-fuchsia-500 text-xs font-semibold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-[#262626] dark:text-neutral-300 uppercase tracking-wider">Address / Area</label>
              <input
                type="text"
                value={address}
                disabled={locating||submitting}
                onChange={e => { setAddress(e.target.value); if(placeId){setPlaceId(''); setPoint(null);} }}
                placeholder="e.g. Medina District"
                className="w-full px-3.5 py-2.5 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-fuchsia-500 text-xs font-semibold"
              />
            </div>
          </div>

          <div className="space-y-2">
            <button type="button" disabled={locating || submitting} onClick={locateVenue}
              className="py-2 px-3 rounded-xl border border-[#DBDBDB] dark:border-neutral-800 font-semibold">
              {locating ? 'Finding venue…' : 'Use current location as public venue point'}
            </button>
            {places.length > 0 && <label className="block">Or choose a nearby Place
              <select aria-label="Choose nearby Place" disabled={locating||submitting} value={placeId} onChange={e => {
                const selected = places.find(p => p.id === e.target.value);
                setPlaceId(selected?.id ?? ''); setPoint(selected ? {lat:selected.lat,lng:selected.lng} : null);
                if (selected) { setVenueName(selected.title);setAddress(selected.address); }
              }} className="w-full p-2 rounded-xl border border-[#DBDBDB] dark:border-neutral-800 bg-white dark:bg-neutral-900">
                <option value="">Select a Place</option>
                {places.map(place => <option key={place.id} value={place.id}>{place.title}</option>)}
              </select>
            </label>}
            <p role="status">{locating ? 'Finding venue…' : point ? 'Public venue location selected.' : 'Venue location not selected.'}</p>
          </div>

          {/* Event Photo Input */}
          <div className="space-y-1.5">
            <label className="font-bold text-[#262626] dark:text-neutral-300 uppercase tracking-wider flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-fuchsia-700 dark:text-fuchsia-400" />
              <span>Event Photo (Optional — 1 Photo)</span>
            </label>
            {photoUrl ? (
              <div className="relative w-full h-36 rounded-2xl overflow-hidden border border-fuchsia-500/40">
                <img src={photoUrl} alt="Event preview" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => {setPhotoUrl(null);setPhotoFailed(false);}}
                  className="absolute top-2 right-2 px-2.5 py-1 rounded-xl bg-black/80 text-white font-bold text-xs hover:bg-red-600 transition cursor-pointer"
                >
                  ✕ Remove Photo
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center w-full h-28 border-2 border-dashed border-[#DBDBDB] dark:border-neutral-800 hover:border-fuchsia-500/50 rounded-2xl bg-[#FAFAFA] dark:bg-neutral-950/60 cursor-pointer transition">
                <Camera className="w-6 h-6 text-[#65676B] dark:text-neutral-400 mb-1" />
                <span className="text-xs text-[#262626] dark:text-neutral-400 font-semibold">Click to upload event photo</span>
                <span className="text-xs text-[#65676B] dark:text-neutral-400">Compressed automatically (JPEG)</span>
                <input type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
              </label>
            )}
          </div>

          <div className="space-y-1">
            <label className="font-bold text-[#262626] dark:text-neutral-300 uppercase tracking-wider">Description & Secret Access</label>
            <textarea
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Provide vibe details, directions, or secret password notes..."
              rows={3}
              className="w-full px-3.5 py-2.5 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-fuchsia-500 text-xs font-semibold resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-bold text-[#262626] dark:text-neutral-300 uppercase tracking-wider">Duration</label>
              <select
                value={durationMinutes}
                onChange={e => setDurationMinutes(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl text-[#050505] dark:text-white focus:outline-none focus:border-fuchsia-500 text-xs font-semibold cursor-pointer"
              >
                <option value={60}>60 Minutes</option>
                <option value={120}>2 Hours (Default)</option>
                <option value={180}>3 Hours</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-bold text-[#262626] dark:text-neutral-300 uppercase tracking-wider">Max Capacity</label>
              <input
                type="number"
                value={maxCapacity}
                onChange={e => setMaxCapacity(Math.max(5, Number(e.target.value)))}
                min={5}
                max={100}
                className="w-full px-3.5 py-2.5 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl text-[#050505] dark:text-white focus:outline-none focus:border-fuchsia-500 text-xs font-semibold"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting||locating}
            className="w-full py-3.5 px-4 rounded-xl font-black text-xs uppercase tracking-wider bg-fuchsia-600 hover:bg-fuchsia-500 text-white transition cursor-pointer shadow-lg shadow-fuchsia-600/30 disabled:opacity-50 flex items-center justify-center gap-2 mt-2"
          >
            <Send className="w-4 h-4" />
            <span>{submitting ? 'Publishing Flash...' : '🚀 Publish Vibe Flash Now'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
