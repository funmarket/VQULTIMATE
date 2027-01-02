import React, { useEffect, useRef, useState } from 'react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { Compass, Maximize2, Minimize2, Sparkles, Navigation, AlertCircle, Radio } from 'lucide-react';
import {
  fetchNearbyPlaces,
  fetchPlacesInView,
  MapBounds,
  VibePlace,
  VibeCategory,
  recordCategoryClick,
  subscribeToFreshnessReads
} from '../domains/d05_places';
import {
  fetchCulturalTrails,
  fetchVibeGuardians,
  toggleSavedTrail,
  CommunityTrail,
  CulturalTrail,
  VibeGuardian,
  TrailWaypoint
} from '../domains/d06_trails';
import { UserProfile } from '../domains/d01_auth';
import { getDeviceLocation, type CityMapFocus } from '../domains/d04_geo_presence';
import { supabase } from '../lib/supabase';
import { TrailDetailModal } from './TrailDetailModal';
import { GuardianDetailModal } from './GuardianDetailModal';
import { CurateTrailModal } from './CurateTrailModal';
import {EventDirectory} from './events/OfficialEventsPanel';
import { HomeActivitiesPanel } from './home/HomeActivitiesPanel';
import { VibeFlashBoard } from './VibeFlashBoard';
import { LiveSelfieModal } from './LiveSelfieModal';
import { HireHandshakeModal } from './HireHandshakeModal';
import { HireGuardianForTrailModal } from './HireGuardianForTrailModal';
import { TourReservationModal } from './TourReservationModal';
import { AddPlaceCard } from './AddPlaceCard';
import { ExploreMapPanel } from './explore/ExploreMapPanel';
import { NearbyWaypoints } from './explore/NearbyWaypoints';
import { TrailsSection } from './explore/TrailsSection';
import { areaKey, useExploreLocation } from './explore/useExploreLocation';
import { GuardiansSection } from './explore/GuardiansSection';
import { askForAccount } from '../domains/d01_auth';

interface ExploreTabProps {
  user?: UserProfile | null;
  cityFocus?: CityMapFocus | null;
  initialContribution?: 'place' | 'trail';
  onClearCityFocus?: () => void;
  onSelectPlace: (place: VibePlace) => void;
}

export const ExploreTab: React.FC<ExploreTabProps> = ({
  user = null,
  cityFocus = null,
  initialContribution,
  onClearCityFocus,
  onSelectPlace
}) => {
  const mapInstance = useRef<MapLibreMap | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [viewport, setViewport] = useState<MapBounds | null>(null);
  const [mapPlaces, setMapPlaces] = useState<VibePlace[]>([]);
  const [mapTruncated, setMapTruncated] = useState(false);
  const [draftCoords, setDraftCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isDraftModeActive, setIsDraftModeActive] = useState(false);
  const hasInitiallyCenteredRef = useRef<boolean>(Boolean(cityFocus));

  const [locationState, setLocationState] = useExploreLocation();

  const [places, setPlaces] = useState<VibePlace[]>([]);
  const [trails, setTrails] = useState<CommunityTrail[]>([]);
  const [guardians, setGuardians] = useState<VibeGuardian[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<VibeCategory | 'All'>('All');
  const [visibleWaypointsCount, setVisibleWaypointsCount] = useState<number>(3);

  useEffect(() => {
    setVisibleWaypointsCount(3);
  }, [selectedCategory]);

  const [isFullScreen, setIsFullScreen] = useState(false);

  // Community Curations & Local Knowledge Hub Sub-tab controls
  const [trailSubTab, setTrailSubTab] = useState<'trails' | 'tours'>('trails');
  const [savedTrailIds, setSavedTrailIds] = useState<Set<string>>(new Set());

  // Active Modals & Toast State
  const [selectedTrail, setSelectedTrail] = useState<CommunityTrail | null>(null);
  const [selectedGuardian, setSelectedGuardian] = useState<VibeGuardian | null>(null);
  const [selectedHireGuardian, setSelectedHireGuardian] = useState<VibeGuardian | null>(null);
  const [hireTrail, setHireTrail] = useState<CommunityTrail | null>(null);
  const [selectedHireTrailContext, setSelectedHireTrailContext] = useState<CommunityTrail | null>(null);
  const [adoptingTrail, setAdoptingTrail] = useState<CommunityTrail | null>(null);
  const [reservationTour, setReservationTour] = useState<CommunityTrail | null>(null);
  const [isCurateOpen, setIsCurateOpen] = useState(initialContribution === 'trail');
  const [isSelfieModalOpen, setIsSelfieModalOpen] = useState(false);
  const [guardianRegistrationType, setGuardianRegistrationType] = useState<'local' | 'pro' | undefined>();
  const [exploreToast, setExploreToast] = useState<string | null>(null);

  const categories: (VibeCategory | 'All')[] = ['All', 'Food', 'Art', 'Spots', 'Culture', 'Night Owl'];

  const showToast = (msg: string) => {
    setExploreToast(msg);
    setTimeout(() => {
      setExploreToast(null);
    }, 3500);
  };

  // A saved validation's readback updates visible cards without fetching the map again.
  useEffect(() => subscribeToFreshnessReads((placeId, dates) => {
    setPlaces(current => current.map(place => place.id === placeId ? { ...place, ...dates } : place));
    setMapPlaces(current => current.map(place => place.id === placeId ? { ...place, ...dates } : place));
  }), []);

  // Nearby list: nearest first, for the chosen category.
  const area = areaKey(locationState.coords);
  useEffect(() => {
    let cancelled = false;
    void fetchNearbyPlaces(locationState.coords, selectedCategory).then(result => {
      if (!cancelled) setPlaces(result);
    });
    return () => { cancelled = true; };
  }, [area, selectedCategory]);

  // Trails and Guardians do not depend on position, so they load once per account.
  // Each directory is queried independently: a failing gallery must not hide Guardians.
  useEffect(() => {
    let cancelled = false;
    void Promise.allSettled([
      fetchCulturalTrails(),
      fetchVibeGuardians(),
      supabase.auth.getUser()
    ]).then(([trailsResult, guardiansResult, authResult]) => {
      if (cancelled) return;
      if (trailsResult.status === 'fulfilled') {
        const trailsData = trailsResult.value;
        setTrails(trailsData);
        const authId = authResult.status === 'fulfilled' ? authResult.value.data.user?.id : undefined;
        const aliases = [user?.id, authId, authId ? 'usr_' + authId : null];
        setSavedTrailIds(new Set(trailsData.filter(t => t.savedBy?.some(id => aliases.includes(id))).map(t => t.id)));
      }
      if (guardiansResult.status === 'fulfilled') setGuardians(guardiansResult.value);

      const failures = [trailsResult, guardiansResult, authResult]
        .filter((result): result is PromiseRejectedResult => result.status === 'rejected');
      if (failures.length > 0) {
        const first = failures[0].reason;
        showToast(first instanceof Error ? first.message : 'Some Explore data could not be loaded.');
      }
    });
    return () => { cancelled = true; };
  }, [user?.id]);

  // 3. The map shows the places in its visible area; an older request is cancelled when it moves again.
  useEffect(() => {
    if (!viewport) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      fetchPlacesInView(locationState.coords, selectedCategory, viewport, controller.signal)
        .then(result => {
          if (controller.signal.aborted) return;
          setMapPlaces(result.places);
          setMapTruncated(result.truncated);
        })
        .catch(() => {
          if (!controller.signal.aborted) showToast('Places for this map area could not be loaded.');
        });
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [viewport, selectedCategory, area]);

  // 4. Center MapLibre ONCE on initial real device coordinates, then preserve user pan/zoom freedom
  useEffect(() => {
    if (
      !cityFocus &&
      !hasInitiallyCenteredRef.current &&
      locationState.status === 'granted' &&
      locationState.coords &&
      mapInstance.current
    ) {
      try {
        hasInitiallyCenteredRef.current = true;
        mapInstance.current.flyTo({
          center: [locationState.coords.lng, locationState.coords.lat],
          zoom: 13.5,
          pitch: 0,
          bearing: 0,
          essential: true
        });
      } catch (err) {
        console.warn('Error initially centering map on user location:', err);
      }
    }
  }, [cityFocus, locationState.status, locationState.coords, mapReady]);

  const handleSaveTrail = async (trailId: string) => {
    if (!user) { askForAccount(); return; }
    try {
      const saved = await toggleSavedTrail(trailId);
      setTrails(prev => prev.map(t => t.id === trailId ? saved : t));
      setSelectedTrail(prev => prev?.id === trailId ? saved : prev);
      setSavedTrailIds(prev => {
        const next = new Set(prev);
        if (saved.savedBy?.includes(user.id)) next.add(trailId);
        else next.delete(trailId);
        return next;
      });
      showToast(saved.savedBy?.includes(user.id) ? 'Trail saved to your account.' : 'Trail removed from bookmarks.');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Could not update Trail save.');
    }
  };
  const openAdoptEditor = (source: CommunityTrail) => {
    if (!user) { askForAccount(); return; }
    setSelectedTrail(null);
    setAdoptingTrail(source);
    setIsCurateOpen(true);
  };

  const handleRecenterUser = () => {
    if (locationState.coords && mapInstance.current) {
      try {
        mapInstance.current.flyTo({
          center: [locationState.coords.lng, locationState.coords.lat],
          zoom: 14,
          pitch: 0,
          bearing: 0,
          essential: true
        });
        hasInitiallyCenteredRef.current=true;
        onClearCityFocus?.();
        showToast('Map centered on your current location.');
      } catch (err) {
        console.warn('Recenter error:', err);
      }
    } else {
      handleManualCalibrate();
    }
  };

  const handleManualCalibrate = () => {
    setLocationState({ status: 'requesting', coords: null });
    getDeviceLocation().then((res) => {
      setLocationState(res);
      if (res.status === 'granted' && res.coords) {
        if (mapInstance.current) {
          try {
            mapInstance.current.flyTo({
              center: [res.coords.lng, res.coords.lat],
              zoom: 14,
              pitch: 0,
              bearing: 0,
              essential: true
            });
          } catch (err) {
            console.warn('Map flyTo error:', err);
          }
        }
        hasInitiallyCenteredRef.current=true;
        onClearCityFocus?.();
        showToast(`GPS Calibrated! Lat: ${res.coords.lat.toFixed(4)}, Lng: ${res.coords.lng.toFixed(4)}`);
      } else if (res.status === 'denied') {
        showToast('Location permission denied. Please allow GPS in browser settings.');
      } else {
        showToast('Unable to acquire GPS signal. Check device location services.');
      }
    });
  };

  const handleLocateGuardian = (g: VibeGuardian) => {
    setSelectedGuardian(null);
    if (g.lng && g.lat && mapInstance.current) {
      try {
        mapInstance.current.flyTo({
          center: [g.lng, g.lat],
          zoom: 15.5,
          pitch: 0,
          bearing: 0,
          essential: true
        });
      } catch (err) {
        console.warn('Map fly error:', err);
      }
    }
    showToast(g.lng !== undefined && g.lat !== undefined ? `Located registered Guardian ${g.name} on the map.` : 'This Guardian has not shared a mapped location.');
  };

  const handleWaypointCheckIn = (wp: TrailWaypoint, trail: CulturalTrail) => {
    showToast(`Opened waypoint "${wp.title || wp.name}" in Trail "${trail.title}". Reward verification is not yet available.`);
  };

  return (
    <div className={`space-y-6 pb-24 text-[#050505] dark:text-white transition-all duration-300 ${isFullScreen ? 'fixed inset-0 z-50 bg-[#F0F2F5] dark:bg-neutral-950 p-4 overflow-y-auto' : ''}`}>
      {/* Toast Notification */}
      {exploreToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-[#050505] dark:bg-neutral-900/95 border border-[#0866FF]/40 dark:border-teal-500/50 text-white dark:text-teal-300 px-4 py-2.5 rounded-2xl shadow-2xl text-xs font-bold flex items-center space-x-2 animate-fadeIn pointer-events-none">
          <Sparkles className="w-4 h-4 text-[#075CE5] dark:text-amber-400 flex-shrink-0" />
          <span>{exploreToast}</span>
        </div>
      )}

      {/* Header & Fullscreen Toggle */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-black tracking-tight flex items-center space-x-2">
            <Compass className="w-6 h-6 text-[#075CE5] dark:text-orange-400 animate-spin-slow" />
            <span className="text-[#050505] dark:bg-clip-text dark:text-transparent dark:bg-gradient-to-r dark:from-white dark:via-neutral-200 dark:to-orange-300">
              Vibe Orbit
            </span>
          </h1>
        </div>
        <div className="flex items-center space-x-2">
          <button
            onClick={handleRecenterUser}
            className="p-2.5 rounded-xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 transition text-[#075CE5] dark:text-cyan-400 flex items-center space-x-1.5 text-xs font-semibold cursor-pointer shadow-xs dark:shadow-none"
            title="Recenter on My Location"
          >
            <Navigation className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">My Location</span>
          </button>
          <button
            onClick={() => setIsFullScreen(!isFullScreen)}
            className="p-2.5 rounded-xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 transition text-[#050505] dark:text-teal-400 flex items-center space-x-1.5 text-xs font-semibold cursor-pointer shadow-xs dark:shadow-none"
          >
            {isFullScreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullScreen ? 'Collapse' : 'Expand Orbit'}</span>
          </button>
        </div>
      </div>

      {/* Geolocation Status / Permission Warning Banner */}
      {locationState.status === 'denied' && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs flex items-center justify-between animate-fadeIn">
          <div className="flex items-center space-x-2.5">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-amber-700 dark:text-amber-400" />
            <span>Location permission was denied. Please allow browser location access to discover places near your device.</span>
          </div>
          <button
            onClick={handleManualCalibrate}
            className="px-3 py-1 rounded-xl bg-amber-100 dark:bg-amber-500/20 hover:bg-amber-200 dark:hover:bg-amber-500/30 text-amber-900 dark:text-amber-200 font-bold text-xs whitespace-nowrap ml-2 cursor-pointer"
          >
            Retry GPS
          </button>
        </div>
      )}

      {locationState.status === 'unavailable' && (
        <div className="p-3.5 rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 text-[#65676B] dark:text-neutral-400 text-xs flex items-center justify-between animate-fadeIn">
          <div className="flex items-center space-x-2.5">
            <Radio className="w-4 h-4 flex-shrink-0 text-[#65676B] dark:text-neutral-400" />
            <span>GPS sensor is unavailable or timed out. Re-calibrating radar...</span>
          </div>
          <button
            onClick={handleManualCalibrate}
            className="px-3 py-1 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 hover:bg-[#E4E6EB] dark:hover:bg-neutral-700 text-[#050505] dark:text-neutral-200 font-bold text-xs whitespace-nowrap ml-2 cursor-pointer"
          >
            Retry GPS
          </button>
        </div>
      )}

      {/* Category Chips */}
      <div role="group" aria-label="Place categories" tabIndex={0} className="flex items-center space-x-2 overflow-x-auto pb-2 scrollbar-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#075CE5] dark:focus-visible:outline-teal-400">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button" aria-pressed={selectedCategory === cat}
            onClick={() => {
              setSelectedCategory(cat);
              recordCategoryClick(cat);
            }}
            className={`px-3.5 py-1.5 min-w-6 min-h-6 shrink-0 rounded-full text-xs font-bold whitespace-nowrap transition-all duration-300 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#075CE5] dark:focus-visible:outline-teal-400 ${
              selectedCategory === cat
                ? 'bg-[#0866FF] dark:bg-gradient-to-r dark:from-orange-500 dark:to-amber-600 text-white dark:text-neutral-950 shadow-sm dark:shadow-lg dark:shadow-orange-500/30 border border-[#0866FF] dark:border-orange-400/50'
                : 'bg-white dark:bg-neutral-900 text-[#65676B] dark:text-neutral-400 border border-[#DBDBDB] dark:border-neutral-800 hover:bg-[#EFEFEF] dark:hover:bg-neutral-800 hover:text-[#050505] dark:hover:text-white'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <ExploreMapPanel
        isFullScreen={isFullScreen}
        cityFocus={cityFocus}
        mapPlaces={mapPlaces}
        locationState={locationState}
        draftCoords={draftCoords}
        isDraftModeActive={isDraftModeActive}
        mapInstance={mapInstance}
        hasInitiallyCenteredRef={hasInitiallyCenteredRef}
        setMapReady={setMapReady}
        setViewport={setViewport}
        onSelectPlace={onSelectPlace}
        setDraftCoords={setDraftCoords}
        mapTruncated={mapTruncated}
      />

      {/* Add a Place Component */}
      <AddPlaceCard
        initiallyOpen={initialContribution === 'place'}
        user={user ?? null}
        onPlaceAdded={(newPlace) => {
          setPlaces(prev => [newPlace, ...prev]);
          setMapPlaces(prev => [newPlace, ...prev]);
          setDraftCoords(null);
          setIsDraftModeActive(false);
        }}
        onToast={showToast}
        draftCoords={draftCoords}
        onUpdateDraftCoords={setDraftCoords}
        onFocusDraftCoords={({ lat, lng }) => {
          // The chosen OSM object is a deliberate focus action; ordinary GPS/draft drags
          // do not recenter the user's map viewport.
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
          const map = mapInstance.current;
          if (!map) return;
          map.flyTo({
            center: [lng, lat],
            zoom: 14,
            pitch: 0,
            bearing: 0,
            essential: true
          });
        }}
        onDraftModeChange={setIsDraftModeActive}
      />

      {/* Vibe Flash Board (below the map) */}
      <VibeFlashBoard user={user} userCoords={locationState.coords ? { lat: locationState.coords.lat, lng: locationState.coords.lng } : undefined} onToast={showToast} />

      <HomeActivitiesPanel key={user?.id||'guest'} user={user} onToast={showToast} onSelectPlace={onSelectPlace}/>
      <EventDirectory key={'events-'+(user?.id||'guest')} user={user} onToast={showToast} onSelectPlace={onSelectPlace}/>

      <NearbyWaypoints
        places={places}
        locationState={locationState}
        visibleWaypointsCount={visibleWaypointsCount}
        user={user}
        onSelectPlace={onSelectPlace}
        setVisibleWaypointsCount={setVisibleWaypointsCount}
      />

      <TrailsSection
        setTrailSubTab={setTrailSubTab}
        trailSubTab={trailSubTab}
        trails={trails}
        setIsCurateOpen={setIsCurateOpen}
        savedTrailIds={savedTrailIds}
        setSelectedTrail={setSelectedTrail}
        handleSaveTrail={handleSaveTrail}
        setHireTrail={setHireTrail}
      />

      <GuardiansSection
        user={user}
        guardians={guardians}
        showToast={showToast}
        setGuardianRegistrationType={setGuardianRegistrationType}
        setIsSelfieModalOpen={setIsSelfieModalOpen}
        setSelectedGuardian={setSelectedGuardian}
        trails={trails}
        setSelectedTrail={setSelectedTrail}
      />

      {/* Trail Detail Modal */}
      {selectedTrail && (
        <TrailDetailModal
          trail={selectedTrail}
          onClose={() => setSelectedTrail(null)}
          onCheckInWaypoint={handleWaypointCheckIn}
          onToast={showToast}
          onAdoptTrail={openAdoptEditor}
          onReserveTour={tour => {setSelectedTrail(null);setReservationTour(tour);}}
          onToggleSave={handleSaveTrail}
          isSaved={savedTrailIds.has(selectedTrail.id)}
        />
      )}

      {/* Guardian Detail Modal */}
      {selectedGuardian && (
        <GuardianDetailModal
          guardian={selectedGuardian}
          currentUser={user}
          trails={trails}
          onClose={() => setSelectedGuardian(null)}
          onSelectTrail={(t) => {
            setSelectedGuardian(null);
            setSelectedTrail(t);
          }}
          onLocateMap={handleLocateGuardian}
          onToast={showToast}
          onReserveTour={(tour) => {
            setSelectedGuardian(null);
            setReservationTour(tour);
          }}
          onOpenMessage={(g) => {
            setSelectedGuardian(null);
            setSelectedHireGuardian(g);
          }}
        />
      )}

      {/* Curate Trail Modal */}
      {isCurateOpen && (
        <CurateTrailModal
          user={user}
          availableTrails={trails}
          initialTrail={adoptingTrail}
          initialIsTour={trailSubTab === 'tours' && !adoptingTrail}
          onClose={() => { setIsCurateOpen(false); setAdoptingTrail(null); }}
          onCreated={(newTrail) => {
            setTrails((prev) => [newTrail, ...prev]);
            setAdoptingTrail(null);
            showToast(`Curated trail "${newTrail.title}" is now active in directory!`);
          }}
          onToast={showToast}
        />
      )}

      {/* Live 7-Day In-App Selfie Verification Modal */}
      {isSelfieModalOpen && (
        <LiveSelfieModal
          key={guardianRegistrationType || 'guardian-default'}
          initialGuardianType={guardianRegistrationType}
          user={user}
          onClose={() => setIsSelfieModalOpen(false)}
          onVerified={() => {
            void fetchVibeGuardians().then(setGuardians).catch(error =>
              showToast(error instanceof Error ? error.message : 'Guardian directory refresh failed.')
            );
          }}
          availableTrails={trails.filter(trail => !trail.isTour).map(trail => ({id:trail.id,title:trail.title}))}
          onGuardianSaved={guardian => {
            setGuardians(prev => [guardian, ...prev.filter(g => g.id !== guardian.id)]);
          }}
          onToast={showToast}
        />
      )}

      {reservationTour && <TourReservationModal
        tour={reservationTour}
        onClose={()=>setReservationTour(null)}
        onToast={showToast}
      />}

      {/* Selected Trail -> real fresh Pro Guardian directory, without arbitrary selection */}
      <HireGuardianForTrailModal
        trail={hireTrail}
        guardians={guardians}
        isOpen={Boolean(hireTrail)}
        onClose={() => setHireTrail(null)}
        onSelectGuardian={(guardian) => {
          setSelectedHireTrailContext(hireTrail);
          setHireTrail(null);
          setSelectedHireGuardian(guardian);
        }}
      />

      {/* Hire & Vibe Handshake Proof Modal */}
      {selectedHireGuardian && (
        <HireHandshakeModal
          guardian={selectedHireGuardian}
          trail={selectedHireTrailContext}
          currentUser={user}
          onClose={() => { setSelectedHireGuardian(null); setSelectedHireTrailContext(null); }}
          onSuccess={(gId, newCount) => {
            setGuardians((prev) =>
              prev.map((g) => (g.id === gId ? { ...g, hiresCount: newCount } : g))
            );
          }}
          onToast={showToast}
        />
      )}
    </div>
  );
};


