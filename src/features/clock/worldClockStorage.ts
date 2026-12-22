import { CITY_BY_ID } from './cities';

export const WORLD_CLOCKS_STORAGE_KEY = 'whether.clock.cities.v1';
export const MAX_WORLD_CLOCKS = 24;

const READ_ERROR = 'Saved cities could not be read from this device. You can add them again.';

export interface LoadCityIdsResult {
  ids: string[];
  error: string | null;
}

export function loadSavedCityIds(): LoadCityIdsResult {
  try {
    const raw = window.localStorage.getItem(WORLD_CLOCKS_STORAGE_KEY);
    if (!raw) return { ids: [], error: null };

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { ids: [], error: READ_ERROR };

    const ids: string[] = [];
    const seen = new Set<string>();
    let skipped = 0;
    for (const item of parsed) {
      if (
        typeof item !== 'string' ||
        !CITY_BY_ID.has(item) ||
        seen.has(item) ||
        ids.length >= MAX_WORLD_CLOCKS
      ) {
        skipped += 1;
        continue;
      }
      seen.add(item);
      ids.push(item);
    }

    return {
      ids,
      error: skipped > 0 ? 'Some saved cities could not be read and were skipped.' : null,
    };
  } catch {
    return { ids: [], error: READ_ERROR };
  }
}

export function saveCityIds(ids: string[]): void {
  window.localStorage.setItem(WORLD_CLOCKS_STORAGE_KEY, JSON.stringify(ids));
}
