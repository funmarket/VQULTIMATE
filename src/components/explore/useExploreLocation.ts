import { useEffect, useRef, useState } from 'react';
import { getDeviceLocation, watchDeviceLocation, type DeviceLocationState } from '../../domains/d03_vibe_orbit';
import { calculateDistanceMeters } from '../../domains/d03_vibe_orbit/presenceVerifier';

/** The device position, updated only after moving 20 m or more. */
export function useExploreLocation() {
  const [locationState, setLocationState] = useState<DeviceLocationState>({ status: 'requesting', coords: null });
  const previous = useRef<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    let stopped = false;
    let unwatch: (() => void) | null = null;

    void getDeviceLocation().then(initial => {
      // Leaving Explore before the first fix must not leave GPS running.
      if (stopped) return;
      setLocationState(initial);
      if (initial.coords) previous.current = { lat: initial.coords.lat, lng: initial.coords.lng };
      unwatch = watchDeviceLocation(updated => {
        if (!updated.coords) return;
        const { lat, lng } = updated.coords;
        const last = previous.current;
        if (last && calculateDistanceMeters(last.lat, last.lng, lat, lng) < 20) return;
        previous.current = { lat, lng };
        setLocationState(updated);
      });
    });

    return () => {
      stopped = true;
      unwatch?.();
    };
  }, []);

  return [locationState, setLocationState] as const;
}

/** About 100 m: close enough for "nearest first" without a new query for every few steps. */
export function areaKey(coords: { lat: number; lng: number } | null): string {
  return coords ? `${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}` : '';
}
