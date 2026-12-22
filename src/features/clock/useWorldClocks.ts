import { useMemo, useRef, useState } from 'react';
import { CITY_BY_ID, type City } from './cities';
import {
  loadSavedCityIds,
  MAX_WORLD_CLOCKS,
  saveCityIds,
} from './worldClockStorage';

const SAVE_ERROR =
  'Your cities could not be saved on this device. Check that site storage is not full or blocked, then try again.';

export interface WorldClocksApi {
  cities: City[];
  savedIds: string[];
  storageError: string | null;
  addCity: (cityId: string) => string | null;
  removeCity: (cityId: string) => string | null;
  /** Moves a saved city one place earlier (-1) or later (1) in the saved order. */
  moveCity: (cityId: string, direction: -1 | 1) => string | null;
  dismissStorageError: () => void;
}

/**
 * Owns the saved world clock city ids. A change is kept only after the save
 * succeeds, so the screen and stored data stay together.
 */
export function useWorldClocks(): WorldClocksApi {
  const [loaded] = useState(() => loadSavedCityIds());
  const [savedIds, setSavedIds] = useState<string[]>(loaded.ids);
  const [storageError, setStorageError] = useState<string | null>(loaded.error);
  const idsRef = useRef<string[]>(loaded.ids);

  function commit(nextIds: string[]): string | null {
    try {
      saveCityIds(nextIds);
      idsRef.current = nextIds;
      setSavedIds(nextIds);
      setStorageError(null);
      return null;
    } catch {
      setStorageError(SAVE_ERROR);
      return SAVE_ERROR;
    }
  }

  function addCity(cityId: string): string | null {
    const city = CITY_BY_ID.get(cityId);
    if (!city) return 'This city is not in the list. Pick a city from the list.';
    if (idsRef.current.includes(cityId)) return null;
    if (idsRef.current.length >= MAX_WORLD_CLOCKS) {
      return `You can save up to ${MAX_WORLD_CLOCKS} cities. Remove one before you add another.`;
    }
    return commit([...idsRef.current, cityId]);
  }

  function removeCity(cityId: string): string | null {
    if (!idsRef.current.includes(cityId)) return null;
    return commit(idsRef.current.filter((id) => id !== cityId));
  }

  function moveCity(cityId: string, direction: -1 | 1): string | null {
    const current = idsRef.current;
    const index = current.indexOf(cityId);
    if (index < 0) return null;
    const target = index + direction;
    if (target < 0 || target >= current.length) return null;
    const next = [...current];
    next[index] = current[target];
    next[target] = cityId;
    return commit(next);
  }

  const cities = useMemo(
    () =>
      savedIds
        .map((id) => CITY_BY_ID.get(id))
        .filter((city): city is City => city !== undefined),
    [savedIds],
  );

  return {
    cities,
    savedIds,
    storageError,
    addCity,
    removeCity,
    moveCity,
    dismissStorageError: () => setStorageError(null),
  };
}
