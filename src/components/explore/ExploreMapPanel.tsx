import React, { Suspense, lazy } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { MapBounds, VibePlace, DeviceLocationState } from '../../domains/d03_vibe_orbit';
import { useTheme } from '../../lib/theme';

// The map library is large, so it is only fetched once Explore is on screen.
const OrbitMap = lazy(() => import('./OrbitMap'));

interface ExploreMapPanelProps {
  isFullScreen: boolean;
  mapPlaces: VibePlace[];
  locationState: DeviceLocationState;
  draftCoords: { lat: number; lng: number } | null;
  isDraftModeActive: boolean;
  mapInstance: React.MutableRefObject<MapLibreMap | null>;
  hasInitiallyCenteredRef: React.MutableRefObject<boolean>;
  setMapReady: React.Dispatch<React.SetStateAction<boolean>>;
  setViewport: React.Dispatch<React.SetStateAction<MapBounds | null>>;
  onSelectPlace: (place: VibePlace) => void;
  setDraftCoords: React.Dispatch<React.SetStateAction<{ lat: number; lng: number } | null>>;
  mapTruncated: boolean;
}

export function ExploreMapPanel({ isFullScreen, mapPlaces, locationState, draftCoords, isDraftModeActive, mapInstance, hasInitiallyCenteredRef, setMapReady, setViewport, onSelectPlace, setDraftCoords, mapTruncated }: ExploreMapPanelProps) {
  const { theme } = useTheme();

  return (
    <>
      {/* Vibe Orbit Radar Container / Map View */}
      <div className={`relative rounded-3xl overflow-hidden border border-[#DBDBDB] dark:border-neutral-800 bg-[#EFEFEF] dark:bg-neutral-900 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-2xl ${isFullScreen ? 'h-[70vh]' : 'h-[380px]'}`}>
        <Suspense fallback={<div role="status" className="absolute inset-0 flex items-center justify-center text-xs text-[#65676B] dark:text-neutral-400">Loading map…</div>}>
          <OrbitMap
            theme={theme === 'light' ? 'light' : 'dark'}
            places={mapPlaces}
            userCoords={locationState.coords}
            draftCoords={draftCoords}
            draftActive={isDraftModeActive}
            mapRef={mapInstance}
            onReady={(startedAtUser) => {
              if (startedAtUser) hasInitiallyCenteredRef.current = true;
              setMapReady(true);
            }}
            onViewportChange={setViewport}
            onSelectPlace={onSelectPlace}
            onDraftChange={setDraftCoords}
          />
        </Suspense>

        {/* Soft Organic Concentric Rings Visual Overlay (Matches Reference 0DvcX_6bc6cde4.jpg) */}
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden">
          {/* Outer ring */}
          <div className="absolute w-[320px] h-[320px] rounded-full border border-[#0866FF]/20 dark:border-purple-500/20 animate-pulse" style={{ animationDuration: '6s' }} />
          {/* Middle ring */}
          <div className="absolute w-56 h-56 rounded-full border border-teal-600/20 dark:border-teal-500/25" />
          {/* Inner ring */}
          <div className="absolute w-36 h-36 rounded-full border border-[#0866FF]/25 dark:border-orange-500/30 animate-pulse" style={{ animationDuration: '3s' }} />

          {/* Central Compass Rose Emblem */}
          <div className="absolute flex flex-col items-center justify-center text-center pointer-events-none opacity-85">
            <span className="text-[9px] uppercase tracking-[0.25em] text-[#0866FF] dark:text-amber-200/90 font-bold">
              ✦ VIBE ORBIT ✦
            </span>
            <span className="text-[7.5px] uppercase tracking-[0.18em] text-[#65676B] dark:text-neutral-400 font-medium mt-0.5">
              CULTURAL DISCOVERY RADAR
            </span>
            <span className="text-[7px] text-[#0866FF]/80 dark:text-teal-400/80 font-mono mt-0.5">
              NEAREST FIRST
            </span>
          </div>
        </div>

        {/* Bottom Legend Overlay with Real Device Coordinates */}
        <div className="absolute bottom-3 left-3 right-3 bg-white/90 dark:bg-neutral-950/85 backdrop-blur-xl border border-[#DBDBDB] dark:border-neutral-800 rounded-2xl p-3 flex items-center justify-between text-xs shadow-sm dark:shadow-none">
          <div className="flex items-center space-x-2">
            <span className={`w-2 h-2 rounded-full ${locationState.status === 'granted' ? 'bg-[#0866FF] dark:bg-cyan-400 animate-pulse' : 'bg-[#65676B] dark:bg-neutral-500'}`} />
            <span className="font-bold text-[#050505] dark:text-white">
              {locationState.status === 'granted' && locationState.coords
                ? `GPS Active: ${locationState.coords.lat.toFixed(4)}, ${locationState.coords.lng.toFixed(4)}`
                : locationState.status === 'requesting'
                ? 'Acquiring GPS Signal...'
                : 'GPS Offline'}
            </span>
          </div>
          <span className="ml-2 shrink-0 whitespace-nowrap text-[11px] text-[#65676B] dark:text-neutral-400 font-medium">
            {mapTruncated ? `${mapPlaces.length}+ Places · zoom in` : `${mapPlaces.length} Places`}
          </span>
        </div>
      </div>

      <div className="text-[10px] text-[#65676B] dark:text-neutral-500 flex flex-wrap justify-end gap-x-1 px-2 -mt-4" aria-label="Map attribution">
        <span>MapLibre |</span>
        <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer" className="underline hover:text-[#050505] dark:hover:text-neutral-300">OpenFreeMap</a>
        <a href="https://openmaptiles.org" target="_blank" rel="noopener noreferrer" className="underline hover:text-[#050505] dark:hover:text-neutral-300">© OpenMapTiles</a>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="underline hover:text-[#050505] dark:hover:text-neutral-300">© OpenStreetMap contributors</a>
      </div>
    </>
  );
}
