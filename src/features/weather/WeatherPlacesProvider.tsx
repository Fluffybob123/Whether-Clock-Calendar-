import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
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
  defaultPlaceId: string | null;
  defaultPlace: Place | null;
  storageError: string | null;
  addPlace: (place: Place) => string | null;
  removePlace: (placeId: string) => string | null;
  selectPlace: (placeId: string) => string | null;
  setDefaultPlace: (placeId: string) => string | null;
  dismissStorageError: () => void;
}

const WeatherPlacesContext = createContext<WeatherPlacesApi | null>(null);

/**
 * Owns the saved weather places and the active place for the whole app, so
 * Today, Weather, and the first-launch location request see the same list.
 * A change is kept only after the save succeeds, so the screen and stored
 * data stay together.
 */
export function WeatherPlacesProvider({ children }: { children: ReactNode }) {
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
    // The first saved place becomes the default. Later places keep the current default.
    const defaultPlaceId = current.defaultPlaceId ?? place.id;
    return commit({ places, selectedId: place.id, defaultPlaceId });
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
    const defaultPlaceId =
      current.defaultPlaceId === placeId
        ? (selectedId ?? places[0]?.id ?? null)
        : current.defaultPlaceId;
    return commit({ places, selectedId, defaultPlaceId });
  }

  function selectPlace(placeId: string): string | null {
    const current = stateRef.current;
    if (current.selectedId === placeId) return null;
    if (!current.places.some((item) => item.id === placeId)) return null;
    return commit({ ...current, selectedId: placeId });
  }

  function setDefaultPlace(placeId: string): string | null {
    const current = stateRef.current;
    if (!current.places.some((item) => item.id === placeId)) return null;
    if (current.defaultPlaceId === placeId) return null;
    return commit({ ...current, defaultPlaceId: placeId });
  }

  const selectedPlace =
    state.places.find((item) => item.id === state.selectedId) ?? state.places[0] ?? null;
  const defaultPlace =
    state.places.find((item) => item.id === state.defaultPlaceId) ?? selectedPlace;

  return (
    <WeatherPlacesContext.Provider
      value={{
        places: state.places,
        selectedId: state.selectedId,
        selectedPlace,
        defaultPlaceId: state.defaultPlaceId,
        defaultPlace,
        storageError,
        addPlace,
        removePlace,
        selectPlace,
        setDefaultPlace,
        dismissStorageError: () => setStorageError(null),
      }}
    >
      {children}
    </WeatherPlacesContext.Provider>
  );
}

export function useWeatherPlaces(): WeatherPlacesApi {
  const context = useContext(WeatherPlacesContext);
  if (!context) {
    throw new Error('useWeatherPlaces must be used inside WeatherPlacesProvider.');
  }
  return context;
}
