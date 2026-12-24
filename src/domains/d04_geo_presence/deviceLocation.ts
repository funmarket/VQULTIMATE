/** Where this device is. D04 owns location evidence; other domains ask here. */
export type GeolocationStatus =
  | 'not-requested'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable';

export interface UserCoordinates {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface DeviceLocationState {
  status: GeolocationStatus;
  coords: UserCoordinates | null;
  error?: string;
}

/**
 * Calculates great-circle distance between two coordinates in meters (Haversine formula).
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

/**
 * Requests device location once via navigator.geolocation.getCurrentPosition.
 */
export function getDeviceLocation(): Promise<DeviceLocationState> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      resolve({
        status: 'unavailable',
        coords: null,
        error: 'Geolocation is not supported by your browser or environment.'
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          status: 'granted',
          coords: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: position.coords.accuracy
          }
        });
      },
      (error) => {
        let status: DeviceLocationState['status'] = 'unavailable';
        let errorMsg = 'Unable to determine your position.';

        if (error.code === error.PERMISSION_DENIED) {
          status = 'denied';
          errorMsg = 'Location permission was denied. Please allow location access in your browser settings to enable proximity discovery.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          status = 'unavailable';
          errorMsg = 'GPS sensor or location provider is unavailable.';
        } else if (error.code === error.TIMEOUT) {
          status = 'unavailable';
          errorMsg = 'Location acquisition timed out.';
        }

        resolve({
          status,
          coords: null,
          error: errorMsg
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000
      }
    );
  });
}

/**
 * Continuously watches device location changes and informs subscriber.
 */
export function watchDeviceLocation(
  onUpdate: (state: DeviceLocationState) => void
): () => void {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    onUpdate({
      status: 'unavailable',
      coords: null,
      error: 'Geolocation is not supported by this browser.'
    });
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      onUpdate({
        status: 'granted',
        coords: {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy
        }
      });
    },
    (error) => {
      let status: DeviceLocationState['status'] = 'unavailable';
      let errorMsg = 'Location error occurred.';

      if (error.code === error.PERMISSION_DENIED) {
        status = 'denied';
        errorMsg = 'Location access denied by user.';
      } else if (error.code === error.POSITION_UNAVAILABLE) {
        status = 'unavailable';
        errorMsg = 'Location signal currently unavailable.';
      } else if (error.code === error.TIMEOUT) {
        status = 'unavailable';
        errorMsg = 'Location request timed out.';
      }

      onUpdate({
        status,
        coords: null,
        error: errorMsg
      });
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 10000
    }
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

export function acquireHighAccuracyPosition(timeoutMs = 8000): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation API is not supported on this device.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve(pos),
      (err) => reject(err),
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 10000,
      }
    );
  });
}
