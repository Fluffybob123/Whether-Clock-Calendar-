import { useRef, useState } from 'react';
import type { Place } from './types';
import {
  loadWeatherPlaces,
  MAX_WEATHER_PLACES,
  saveWeatherPlaces,
  type WeatherPlacesState,
} from './weatherStorage';

const SAVE_ERROR =
  'Your places could not be saved on this device. Check that site storage is not full or blocked, then try again.';

export interface WeatherPlacesApi {
  places: Place[];
  selectedId: string | null;
  selectedPlace: Place | null;
  storageError: string | null;
  addPlace: (place: Place) => string | null;
  removePlace: (placeId: string) => string | null;
  selectPlace: (placeId: string) => string | null;
  dismissStorageError: () => void;
}

/**
 * Owns the saved weather places and the active place. A change is kept only
 * after the save succeeds, so the screen and stored data stay together.
 */
export function useWeatherPlaces(): WeatherPlacesApi {
  const [loaded] = useState(() => loadWeatherPlaces());
  const [state, setState] = useState<WeatherPlacesState>(loaded.state);
  const [storageError, setStorageError] = useState<string | null>(loaded.error);
  const stateRef = useRef<WeatherPlacesState>(loaded.state);

  function commit(next: WeatherPlacesState): string | null {
    try {
      saveWeatherPlaces(next);
      stateRef.current = next;
      setState(next);
      setStorageError(null);
      return null;
    } catch {
      setStorageError(SAVE_ERROR);
      return SAVE_ERROR;
    }
  }

  function addPlace(place: Place): string | null {
    const current = stateRef.current;
    const exists = current.places.some((item) => item.id === place.id);
    if (!exists && current.places.length >= MAX_WEATHER_PLACES) {
      return `You can save up to ${MAX_WEATHER_PLACES} places. Remove one before you add another.`;
    }
    const places = exists
      ? current.places.map((item) => (item.id === place.id ? place : item))
      : [...current.places, place];
    return commit({ places, selectedId: place.id });
  }

  function removePlace(placeId: string): string | null {
    const current = stateRef.current;
    const index = current.places.findIndex((item) => item.id === placeId);
    if (index < 0) return null;
    const places = current.places.filter((item) => item.id !== placeId);
    const selectedId =
      current.selectedId === placeId
        ? (places[Math.min(index, places.length - 1)]?.id ?? null)
        : current.selectedId;
    return commit({ places, selectedId });
  }

  function selectPlace(placeId: string): string | null {
    const current = stateRef.current;
    if (current.selectedId === placeId) return null;
    if (!current.places.some((item) => item.id === placeId)) return null;
    return commit({ places: current.places, selectedId: placeId });
  }

  const selectedPlace =
    state.places.find((item) => item.id === state.selectedId) ?? state.places[0] ?? null;

  return {
    places: state.places,
    selectedId: state.selectedId,
    selectedPlace,
    storageError,
    addPlace,
    removePlace,
    selectPlace,
    dismissStorageError: () => setStorageError(null),
  };
}
