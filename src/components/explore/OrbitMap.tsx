import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { FeatureCollection, Point } from 'geojson';
import type { MapBounds, VibePlace } from '../../domains/d05_places';
import { clusterOrb, draftPin, placePin, setPinSelected, userBeacon } from './orbitElements';

setWorkerUrl(workerUrl);

// OpenFreeMap: free vector tiles, no key, no request limit.
const STYLE_URLS = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark'
};
// Where the map opens when the device location is unknown: Tunis, the launch area.
const DEFAULT_CENTER: [number, number] = [10.18, 36.8];
const DEFAULT_ZOOM = 11;
const STYLE_TIMEOUT_MS = 12_000;
const SOURCE = 'places';

// Used when tiles cannot be reached, so places can still be seen and tapped.
const blankStyle = (theme: 'light' | 'dark'): StyleSpecification => ({
  version: 8,
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': theme === 'light' ? '#E4E6EB' : '#171717' } }]
});

interface Coords { lat: number; lng: number }

interface OrbitMapProps {
  theme: 'light' | 'dark';
  places: VibePlace[];
  userCoords: Coords | null;
  draftCoords: Coords | null;
  draftActive: boolean;
  /** The map sits inside a scrolling page: one finger scrolls it, two move the map. */
  pageScrolls: boolean;
  mapRef: React.MutableRefObject<MapLibreMap | null>;
  onReady: (startedAtUser: boolean) => void;
  onViewportChange: (bounds: MapBounds) => void;
  onSelectPlace: (place: VibePlace) => void;
  onDraftChange: (coords: Coords) => void;
}

function toFeatures(places: VibePlace[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: places
      .filter(place => Number.isFinite(place.lng) && Number.isFinite(place.lat))
      .map(place => ({ type: 'Feature', properties: { placeId: place.id }, geometry: { type: 'Point', coordinates: [place.lng, place.lat] } }))
  };
}

function visibleBounds(map: MapLibreMap): MapBounds {
  const bounds = map.getBounds();
  const round = (value: number) => Math.round(value * 1e5) / 1e5;
  const wrap = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180;
  const wholeWorld = bounds.getEast() - bounds.getWest() >= 360;
  return {
    minLng: wholeWorld ? -180 : round(wrap(bounds.getWest())),
    maxLng: wholeWorld ? 180 : round(wrap(bounds.getEast())),
    minLat: round(Math.max(-90, bounds.getSouth())),
    maxLat: round(Math.min(90, bounds.getNorth()))
  };
}

export default function OrbitMap(props: OrbitMapProps) {
  const { theme, places, userCoords, draftCoords, mapRef, pageScrolls } = props;
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const markers = useRef(new globalThis.Map<string, { marker: Marker; place?: VibePlace }>());
  const selectedId = useRef<string | null>(null);
  const userMarker = useRef<Marker | null>(null);
  const draftMarker = useRef<Marker | null>(null);
  const appliedTheme = useRef(theme);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<'none' | 'tiles' | 'unsupported'>('none');
  const retryRef = useRef<() => void>(() => {});

  const clearMarkers = () => {
    markers.current.forEach(entry => entry.marker.remove());
    markers.current.clear();
  };

  useEffect(() => {
    if (!container.current) return;
    const start = latest.current.userCoords;
    let map: MapLibreMap;
    try {
      map = new MapLibreMap({
        container: container.current,
        style: STYLE_URLS[appliedTheme.current],
        // Device coordinates if known; the user beacon is only drawn for a real position.
        center: start ? [start.lng, start.lat] : DEFAULT_CENTER,
        zoom: start ? 13.5 : DEFAULT_ZOOM,
        pitch: start ? 45 : 0,
        bearing: -17,
        cooperativeGestures: latest.current.pageScrolls,
        locale: {
          'CooperativeGesturesHandler.MobileHelpText': t('exploreMap.twoFingers'),
          'CooperativeGesturesHandler.WindowsHelpText': t('exploreMap.ctrlZoom'),
          'CooperativeGesturesHandler.MacHelpText': t('exploreMap.cmdZoom')
        },
        // Map credits are rendered below the map, away from the GPS readout.
        attributionControl: false
      });
    } catch (error) {
      console.warn('MapLibre init error:', error);
      setProblem('unsupported');
      return;
    }
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    mapRef.current = map;

    let styleReady = false;
    let fallback = false;
    let tilesLoaded = 0;
    let tileErrors = 0;
    let timer: number | undefined;

    const useBlankStyle = () => {
      if (fallback) return;
      fallback = true;
      window.clearTimeout(timer);
      setProblem('tiles');
      map.setStyle(blankStyle(appliedTheme.current), { diff: false });
    };
    const watchStyle = () => {
      styleReady = false;
      tilesLoaded = 0;
      tileErrors = 0;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { if (!styleReady) useBlankStyle(); }, STYLE_TIMEOUT_MS);
    };
    retryRef.current = () => {
      fallback = false;
      setProblem('none');
      watchStyle();
      map.setStyle(STYLE_URLS[appliedTheme.current], { diff: false });
    };
    watchStyle();

    const showName = (marker: Marker, selected: boolean) =>
      setPinSelected(marker.getElement(), selected, map.project(marker.getLngLat()).x, map.getContainer().clientWidth);
    // One name is shown at a time.
    const select = (placeId: string | null) => {
      selectedId.current = placeId;
      markers.current.forEach(entry => {
        if (entry.place) showName(entry.marker, entry.place.id === placeId);
      });
    };

    const syncMarkers = () => {
      if (!map.getSource(SOURCE) || !map.isSourceLoaded(SOURCE)) return;
      const byId = new globalThis.Map(latest.current.places.map(place => [place.id, place]));
      const seen = new Set<string>();
      for (const feature of map.querySourceFeatures(SOURCE)) {
        const properties = feature.properties ?? {};
        const coordinates = (feature.geometry as Point).coordinates as [number, number];
        const isCluster = Boolean(properties.cluster);
        const key = isCluster ? `c:${properties.cluster_id}:${properties.point_count}` : `p:${properties.placeId}`;
        if (seen.has(key)) continue;
        const place = isCluster ? undefined : byId.get(properties.placeId);
        if (!isCluster && !place) continue;
        seen.add(key);
        const existing = markers.current.get(key);
        if (existing && existing.place === place) continue;
        existing?.marker.remove();

        const node = place ? placePin(place) : clusterOrb(properties.point_count);
        node.addEventListener('click', event => {
          event.stopPropagation();
          if (place) {
            // First tap shows the name; tapping the pin or its name again opens the place.
            if (selectedId.current === place.id) latest.current.onSelectPlace(place);
            else select(place.id);
            return;
          }
          void (map.getSource(SOURCE) as GeoJSONSource)
            .getClusterExpansionZoom(properties.cluster_id)
            .then(zoom => map.easeTo({ center: coordinates, zoom }))
            .catch(() => undefined);
        });
        const marker = new Marker({ element: node, anchor: 'center' }).setLngLat(coordinates).addTo(map);
        node.setAttribute('role', 'button');
        node.setAttribute('tabindex', '0');
        node.setAttribute('aria-label', place ? place.title : `${properties.point_count} places, zoom in`);
        node.addEventListener('keydown', event => { if (event.key === 'Enter') node.click(); });
        if (place && selectedId.current === place.id) showName(marker, true);
        markers.current.set(key, { marker, place });
      }
      markers.current.forEach((entry, key) => {
        if (seen.has(key)) return;
        entry.marker.remove();
        markers.current.delete(key);
      });
    };

    map.on('style.load', () => {
      styleReady = true;
      window.clearTimeout(timer);
      map.addSource(SOURCE, { type: 'geojson', data: toFeatures(latest.current.places), cluster: true, clusterRadius: 44, clusterMaxZoom: 15 });
      // Invisible layer: MapLibre only tiles a source that a layer uses. Orbs are drawn as markers.
      map.addLayer({ id: SOURCE, type: 'circle', source: SOURCE, paint: { 'circle-opacity': 0, 'circle-radius': 1 } });
    });
    map.on('render', syncMarkers);
    map.on('data', event => {
      const data = event as unknown as { sourceId?: string; tile?: unknown };
      if (data.tile && data.sourceId && data.sourceId !== SOURCE) tilesLoaded += 1;
    });
    map.on('error', event => {
      if (fallback) return;
      if (!styleReady) { useBlankStyle(); return; }
      const { sourceId } = event as unknown as { sourceId?: string };
      if (sourceId && sourceId !== SOURCE && tilesLoaded === 0 && ++tileErrors >= 3) useBlankStyle();
    });
    map.on('moveend', () => latest.current.onViewportChange(visibleBounds(map)));
    map.on('click', event => {
      select(null);
      if (latest.current.draftActive) latest.current.onDraftChange({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    });

    setReady(true);
    latest.current.onReady(Boolean(start));
    latest.current.onViewportChange(visibleBounds(map));

    return () => {
      window.clearTimeout(timer);
      clearMarkers();
      userMarker.current = null;
      draftMarker.current = null;
      mapRef.current = null;
      try {
        map.remove();
      } catch {
        // Tile requests cancelled on unmount.
      }
    };
  }, []);

  useEffect(() => {
    const gestures = mapRef.current?.cooperativeGestures;
    if (!gestures) return;
    if (pageScrolls) gestures.enable();
    else gestures.disable();
  }, [ready, pageScrolls]);

  useEffect(() => {
    if (appliedTheme.current === theme) return;
    appliedTheme.current = theme;
    retryRef.current();
  }, [theme]);

  useEffect(() => {
    const source = mapRef.current?.getSource(SOURCE) as GeoJSONSource | undefined;
    if (!source) return;
    clearMarkers(); // cluster ids are only valid for the data they came from
    source.setData(toFeatures(places));
  }, [places]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userCoords) return;
    if (!userMarker.current) {
      userMarker.current = new Marker({ element: userBeacon() }).setLngLat([userCoords.lng, userCoords.lat]).addTo(map);
    } else {
      userMarker.current.setLngLat([userCoords.lng, userCoords.lat]);
    }
  }, [ready, userCoords?.lat, userCoords?.lng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    draftMarker.current?.remove();
    draftMarker.current = null;
    if (!draftCoords) return;
    const marker = new Marker({ element: draftPin(), draggable: true }).setLngLat([draftCoords.lng, draftCoords.lat]).addTo(map);
    marker.on('dragend', () => {
      const { lat, lng } = marker.getLngLat();
      latest.current.onDraftChange({ lat, lng });
    });
    draftMarker.current = marker;
  }, [ready, draftCoords]);

  return (
    <>
      <div ref={container} className="absolute inset-0 w-full h-full" />
      {problem !== 'none' && (
        <div role="status" className="absolute top-12 left-3 right-14 z-10 flex items-center justify-between gap-2 rounded-xl bg-white/95 dark:bg-neutral-950/90 border border-[#DBDBDB] dark:border-neutral-800 px-3 py-2 text-xs text-[#050505] dark:text-neutral-200">
          <span>{problem === 'tiles' ? 'Map tiles are unavailable. Places are listed below.' : 'This device cannot show the map. Places are listed below.'}</span>
          {problem === 'tiles' && (
            <button type="button" onClick={() => retryRef.current()} className="min-h-11 -my-2 px-2 font-bold text-[#075CE5] dark:text-cyan-400 underline underline-offset-4 cursor-pointer">Retry</button>
          )}
        </div>
      )}
    </>
  );
}
