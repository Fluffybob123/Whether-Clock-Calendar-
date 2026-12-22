import { useEffect } from 'react';
import { createLocationPlace } from './openMeteo';
import { useWeatherPlaces } from './WeatherPlacesProvider';
import { claimFirstLaunchLocationPrompt } from './weatherStorage';

/**
 * Asks for the device location one time, on the first launch with no saved
 * place, and saves the position as My location and the default place. If the
 * request is denied or fails, the app stays quiet and keeps Use my location
 * in the Add place dialog.
 */
export function FirstLaunchLocation(): null {
  const { places, addPlace } = useWeatherPlaces();

  // Run once when the app starts. The saved marker makes sure it asks only once.
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
    if (!claimFirstLaunchLocationPrompt(places.length > 0)) return;
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          addPlace(createLocationPlace(position.coords.latitude, position.coords.longitude));
        },
        () => {
          // Denied or not available. The app keeps working without a place.
        },
        { enableHighAccuracy: false, timeout: 12_000, maximumAge: 300_000 },
      );
    } catch {
      // Geolocation is blocked here. Search for a city in Weather instead.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
