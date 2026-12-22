import type { Forecast, Place } from './types';

export const WEATHER_PLACES_KEY = 'whether.weather.places.v1';
export const WEATHER_FORECAST_CACHE_KEY = 'whether.weather.forecast.v1';
export const WEATHER_LOCATION_PROMPT_KEY = 'whether.weather.locationPrompt.v1';
export const MAX_WEATHER_PLACES = 8;
const CACHE_LIMIT = 12;

const READ_ERROR = 'Saved places could not be read from this device. You can add them again.';

export interface WeatherPlacesState {
  places: Place[];
  selectedId: string | null;
  /** The place shown on Today and opened first on Weather. */
  defaultPlaceId: string | null;
}

export interface LoadWeatherPlacesResult {
  state: WeatherPlacesState;
  error: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function cleanText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : undefined;
}

function parsePlace(value: unknown): Place | null {
  if (!isRecord(value)) return null;
  const id = cleanText(value.id, 120);
  const name = cleanText(value.name, 120);
  const latitude = value.latitude;
  const longitude = value.longitude;
  if (
    !id ||
    !name ||
    !isFiniteNumber(latitude) ||
    !isFiniteNumber(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }

  const place: Place = {
    id,
    name,
    latitude,
    longitude,
    source: value.source === 'location' ? 'location' : 'search',
  };
  const admin1 = cleanText(value.admin1, 120);
  const country = cleanText(value.country, 120);
  const timezone = cleanText(value.timezone, 80);
  if (admin1) place.admin1 = admin1;
  if (country) place.country = country;
  if (timezone) place.timezone = timezone;
  return place;
}

export function loadWeatherPlaces(): LoadWeatherPlacesResult {
  const empty: WeatherPlacesState = { places: [], selectedId: null, defaultPlaceId: null };
  try {
    const raw = window.localStorage.getItem(WEATHER_PLACES_KEY);
    if (!raw) return { state: empty, error: null };

    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.places)) {
      return { state: empty, error: READ_ERROR };
    }

    const places: Place[] = [];
    const seen = new Set<string>();
    let skipped = 0;
    for (const item of parsed.places) {
      const place = parsePlace(item);
      if (!place || seen.has(place.id) || places.length >= MAX_WEATHER_PLACES) {
        skipped += 1;
        continue;
      }
      seen.add(place.id);
      places.push(place);
    }

    const requestedId = typeof parsed.selectedId === 'string' ? parsed.selectedId : null;
    const selectedId =
      requestedId && seen.has(requestedId) ? requestedId : (places[0]?.id ?? null);
    const requestedDefault =
      typeof parsed.defaultPlaceId === 'string' ? parsed.defaultPlaceId : null;
    const defaultPlaceId =
      requestedDefault && seen.has(requestedDefault)
        ? requestedDefault
        : (selectedId ?? places[0]?.id ?? null);

    return {
      state: { places, selectedId, defaultPlaceId },
      error:
        skipped > 0 ? 'Some saved places could not be read and were skipped.' : null,
    };
  } catch {
    return { state: empty, error: READ_ERROR };
  }
}

/**
 * Tells whether the app should ask for the device location now. It records the
 * ask at once, so the app asks only one time. A saved place, a past ask, or
 * blocked storage all skip the ask.
 */
export function claimFirstLaunchLocationPrompt(hasSavedPlaces: boolean): boolean {
  try {
    if (window.localStorage.getItem(WEATHER_LOCATION_PROMPT_KEY) !== null) return false;
    window.localStorage.setItem(WEATHER_LOCATION_PROMPT_KEY, 'asked');
    return !hasSavedPlaces;
  } catch {
    return false;
  }
}

export function saveWeatherPlaces(state: WeatherPlacesState): void {
  window.localStorage.setItem(
    WEATHER_PLACES_KEY,
    JSON.stringify({
      version: 1,
      places: state.places,
      selectedId: state.selectedId,
      defaultPlaceId: state.defaultPlaceId,
    }),
  );
}

function isStoredHourlyPoint(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.time === 'string' &&
    isFiniteNumber(value.temperature) &&
    isFiniteNumber(value.weatherCode) &&
    isFiniteNumber(value.precipitationProbability) &&
    typeof value.isDay === 'boolean'
  );
}

function isStoredDailyPoint(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.date === 'string' &&
    isFiniteNumber(value.weatherCode) &&
    isFiniteNumber(value.tempMax) &&
    isFiniteNumber(value.tempMin) &&
    isFiniteNumber(value.precipitationProbability) &&
    typeof value.sunrise === 'string' &&
    typeof value.sunset === 'string'
  );
}

function isStoredForecast(value: unknown): value is Forecast {
  if (!isRecord(value) || !isRecord(value.current)) return false;
  const current = value.current;
  if (
    !isFiniteNumber(value.latitude) ||
    !isFiniteNumber(value.longitude) ||
    typeof value.timezone !== 'string' ||
    typeof value.timezoneAbbreviation !== 'string' ||
    !isFiniteNumber(value.utcOffsetSeconds) ||
    !isFiniteNumber(value.fetchedAt) ||
    typeof current.time !== 'string' ||
    !isFiniteNumber(current.temperature) ||
    !isFiniteNumber(current.apparentTemperature) ||
    !isFiniteNumber(current.humidity) ||
    typeof current.isDay !== 'boolean' ||
    !isFiniteNumber(current.weatherCode) ||
    !isFiniteNumber(current.windSpeed) ||
    !isFiniteNumber(current.windDirection)
  ) {
    return false;
  }
  if (
    !Array.isArray(value.hourly) ||
    value.hourly.length === 0 ||
    !value.hourly.every(isStoredHourlyPoint)
  ) {
    return false;
  }
  if (
    !Array.isArray(value.daily) ||
    value.daily.length === 0 ||
    !value.daily.every(isStoredDailyPoint)
  ) {
    return false;
  }
  return true;
}

function readCacheMap(): Record<string, unknown> | null {
  try {
    const raw = window.localStorage.getItem(WEATHER_FORECAST_CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/** Returns the last good forecast for a place, or null if none is stored. */
export function loadCachedForecast(placeId: string): Forecast | null {
  const cache = readCacheMap();
  if (!cache) return null;
  const entry = cache[placeId];
  return isStoredForecast(entry) ? entry : null;
}

/** Stores a forecast for offline viewing. Cache problems never block the live view. */
export function saveCachedForecast(placeId: string, forecast: Forecast): void {
  try {
    const cache = readCacheMap() ?? {};
    const entries = Object.entries(cache).filter(([, value]) => isStoredForecast(value));
    const next = new Map<string, Forecast>(entries as Array<[string, Forecast]>);
    next.set(placeId, forecast);

    if (next.size > CACHE_LIMIT) {
      const newest = [...next.entries()]
        .sort((first, second) => second[1].fetchedAt - first[1].fetchedAt)
        .slice(0, CACHE_LIMIT);
      next.clear();
      for (const [id, value] of newest) next.set(id, value);
    }

    window.localStorage.setItem(
      WEATHER_FORECAST_CACHE_KEY,
      JSON.stringify(Object.fromEntries(next)),
    );
  } catch {
    // The forecast cache is a convenience. The live forecast stays on screen.
  }
}
