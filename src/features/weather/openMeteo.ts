import type { CurrentWeather, DailyPoint, Forecast, HourlyPoint, Place } from './types';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEOCODING_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const REQUEST_TIMEOUT_MS = 15_000;
const HOURLY_LIMIT = 24;
const DAILY_LIMIT = 7;
const SEARCH_LIMIT = 8;

const CURRENT_FIELDS = [
  'temperature_2m',
  'relative_humidity_2m',
  'apparent_temperature',
  'is_day',
  'weather_code',
  'wind_speed_10m',
  'wind_direction_10m',
].join(',');

const HOURLY_FIELDS = [
  'temperature_2m',
  'weather_code',
  'precipitation_probability',
  'is_day',
].join(',');

const DAILY_FIELDS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'sunrise',
  'sunset',
  'precipitation_probability_max',
].join(',');

export type WeatherApiErrorKind = 'network' | 'timeout' | 'http' | 'rate-limit' | 'data';

export class WeatherApiError extends Error {
  readonly kind: WeatherApiErrorKind;

  constructor(kind: WeatherApiErrorKind, message?: string) {
    super(message ?? kind);
    this.name = 'WeatherApiError';
    this.kind = kind;
  }
}

export interface PlaceSearchResult {
  id: string;
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, value));
}

async function requestJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const abortFromCaller = () => controller.abort();

  if (signal) {
    if (signal.aborted) {
      window.clearTimeout(timer);
      throw new DOMException('The request was stopped.', 'AbortError');
    }
    signal.addEventListener('abort', abortFromCaller, { once: true });
  }

  try {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
        cache: 'no-store',
      });
    } catch (caught) {
      if (signal?.aborted) throw caught;
      if (timedOut) throw new WeatherApiError('timeout');
      throw new WeatherApiError('network');
    }

    if (response.status === 429) throw new WeatherApiError('rate-limit');
    if (!response.ok) throw new WeatherApiError('http');

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (caught) {
      if (signal?.aborted) throw caught;
      if (timedOut) throw new WeatherApiError('timeout');
      throw new WeatherApiError('data');
    }

    if (isRecord(payload) && payload.error === true) {
      throw new WeatherApiError(
        'http',
        typeof payload.reason === 'string' ? payload.reason : undefined,
      );
    }
    return payload;
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.length === 0) throw new WeatherApiError('data');
  return value;
}

function readNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (!isFiniteNumber(value)) throw new WeatherApiError('data');
  return value;
}

function readStringArray(record: Record<string, unknown>, key: string): string[] {
  const value = record[key];
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new WeatherApiError('data');
  }
  return value;
}

function readNumberArray(record: Record<string, unknown>, key: string): number[] {
  const value = record[key];
  if (!Array.isArray(value)) throw new WeatherApiError('data');
  return value.map((item) => {
    if (!isFiniteNumber(item)) throw new WeatherApiError('data');
    return item;
  });
}

function readNullableNumberArray(
  record: Record<string, unknown>,
  key: string,
): Array<number | null> {
  const value = record[key];
  if (!Array.isArray(value)) throw new WeatherApiError('data');
  return value.map((item) => (isFiniteNumber(item) ? item : null));
}

function requireLength(length: number, expected: number): void {
  if (length < expected) throw new WeatherApiError('data');
}

function readPlaceText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** Finds places by name with the Open-Meteo geocoding API. */
export async function searchPlaces(
  query: string,
  signal?: AbortSignal,
): Promise<PlaceSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const params = new URLSearchParams({
    name: trimmed,
    count: String(SEARCH_LIMIT),
    language: 'en',
    format: 'json',
  });
  const payload = await requestJson(`${GEOCODING_URL}?${params.toString()}`, signal);
  if (!isRecord(payload)) throw new WeatherApiError('data');

  // Open-Meteo leaves out "results" when nothing matches.
  if (payload.results === undefined) return [];
  if (!Array.isArray(payload.results)) throw new WeatherApiError('data');

  const seen = new Set<string>();
  const places: PlaceSearchResult[] = [];
  for (const item of payload.results) {
    if (!isRecord(item)) continue;
    const rawId = item.id;
    if (
      (typeof rawId !== 'number' && typeof rawId !== 'string') ||
      String(rawId).trim().length === 0
    ) {
      continue;
    }
    const id = `geo-${String(rawId)}`;
    if (seen.has(id)) continue;

    const name = readPlaceText(item, 'name');
    const latitude = item.latitude;
    const longitude = item.longitude;
    if (
      !name ||
      !isFiniteNumber(latitude) ||
      !isFiniteNumber(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      continue;
    }

    seen.add(id);
    const result: PlaceSearchResult = { id, name, latitude, longitude };
    const admin1 = readPlaceText(item, 'admin1');
    const country = readPlaceText(item, 'country');
    const timezone = readPlaceText(item, 'timezone');
    if (admin1) result.admin1 = admin1;
    if (country) result.country = country;
    if (timezone) result.timezone = timezone;
    places.push(result);

    if (places.length >= SEARCH_LIMIT) break;
  }
  return places;
}

export function placeFromSearchResult(result: PlaceSearchResult): Place {
  return {
    id: result.id,
    name: result.name,
    latitude: result.latitude,
    longitude: result.longitude,
    source: 'search',
    ...(result.admin1 ? { admin1: result.admin1 } : {}),
    ...(result.country ? { country: result.country } : {}),
    ...(result.timezone ? { timezone: result.timezone } : {}),
  };
}

export function createLocationPlace(latitude: number, longitude: number): Place {
  return {
    id: 'my-location',
    name: 'My location',
    latitude: Math.round(Math.max(-90, Math.min(90, latitude)) * 10_000) / 10_000,
    longitude: Math.round(Math.max(-180, Math.min(180, longitude)) * 10_000) / 10_000,
    source: 'location',
  };
}

/** Loads current conditions, the next 24 hours, and 7 daily forecasts for one place. */
export async function fetchForecast(place: Place, signal?: AbortSignal): Promise<Forecast> {
  const params = new URLSearchParams({
    latitude: place.latitude.toFixed(4),
    longitude: place.longitude.toFixed(4),
    current: CURRENT_FIELDS,
    hourly: HOURLY_FIELDS,
    daily: DAILY_FIELDS,
    timezone: 'auto',
    forecast_days: String(DAILY_LIMIT),
  });
  const payload = await requestJson(`${FORECAST_URL}?${params.toString()}`, signal);
  if (!isRecord(payload)) throw new WeatherApiError('data');

  const currentRaw = payload.current;
  const hourlyRaw = payload.hourly;
  const dailyRaw = payload.daily;
  if (!isRecord(currentRaw) || !isRecord(hourlyRaw) || !isRecord(dailyRaw)) {
    throw new WeatherApiError('data');
  }

  const currentTime = readString(currentRaw, 'time');
  const current: CurrentWeather = {
    time: currentTime,
    temperature: readNumber(currentRaw, 'temperature_2m'),
    apparentTemperature: readNumber(currentRaw, 'apparent_temperature'),
    humidity: readNumber(currentRaw, 'relative_humidity_2m'),
    isDay: readNumber(currentRaw, 'is_day') !== 0,
    weatherCode: readNumber(currentRaw, 'weather_code'),
    windSpeed: readNumber(currentRaw, 'wind_speed_10m'),
    windDirection: readNumber(currentRaw, 'wind_direction_10m'),
  };

  const hourlyTimes = readStringArray(hourlyRaw, 'time');
  const hourlyTemperatures = readNumberArray(hourlyRaw, 'temperature_2m');
  const hourlyCodes = readNumberArray(hourlyRaw, 'weather_code');
  const hourlyPrecipitation = readNullableNumberArray(hourlyRaw, 'precipitation_probability');
  const hourlyIsDay = readNumberArray(hourlyRaw, 'is_day');
  requireLength(hourlyTemperatures.length, hourlyTimes.length);
  requireLength(hourlyCodes.length, hourlyTimes.length);
  requireLength(hourlyPrecipitation.length, hourlyTimes.length);
  requireLength(hourlyIsDay.length, hourlyTimes.length);

  const currentHour = currentTime.slice(0, 13);
  let startIndex = hourlyTimes.findIndex((time) => time.slice(0, 13) === currentHour);
  if (startIndex < 0) startIndex = hourlyTimes.findIndex((time) => time >= `${currentHour}:00`);
  if (startIndex < 0) startIndex = 0;

  const hourly: HourlyPoint[] = [];
  for (
    let index = startIndex;
    index < hourlyTimes.length && hourly.length < HOURLY_LIMIT;
    index += 1
  ) {
    hourly.push({
      time: hourlyTimes[index],
      temperature: hourlyTemperatures[index],
      weatherCode: hourlyCodes[index],
      precipitationProbability: clampPercent(hourlyPrecipitation[index] ?? 0),
      isDay: hourlyIsDay[index] !== 0,
    });
  }
  if (hourly.length === 0) throw new WeatherApiError('data');

  const dailyTimes = readStringArray(dailyRaw, 'time');
  const dailyCodes = readNumberArray(dailyRaw, 'weather_code');
  const dailyMax = readNumberArray(dailyRaw, 'temperature_2m_max');
  const dailyMin = readNumberArray(dailyRaw, 'temperature_2m_min');
  const dailySunrise = readStringArray(dailyRaw, 'sunrise');
  const dailySunset = readStringArray(dailyRaw, 'sunset');
  const dailyPrecipitation = readNullableNumberArray(dailyRaw, 'precipitation_probability_max');
  const dayCount = Math.min(dailyTimes.length, DAILY_LIMIT);
  if (dayCount === 0) throw new WeatherApiError('data');
  requireLength(dailyCodes.length, dayCount);
  requireLength(dailyMax.length, dayCount);
  requireLength(dailyMin.length, dayCount);
  requireLength(dailySunrise.length, dayCount);
  requireLength(dailySunset.length, dayCount);
  requireLength(dailyPrecipitation.length, dayCount);

  const daily: DailyPoint[] = [];
  for (let index = 0; index < dayCount; index += 1) {
    daily.push({
      date: dailyTimes[index],
      weatherCode: dailyCodes[index],
      tempMax: dailyMax[index],
      tempMin: dailyMin[index],
      precipitationProbability: clampPercent(dailyPrecipitation[index] ?? 0),
      sunrise: dailySunrise[index],
      sunset: dailySunset[index],
    });
  }

  const timezone =
    typeof payload.timezone === 'string' && payload.timezone
      ? payload.timezone
      : place.timezone ?? 'UTC';

  return {
    latitude: isFiniteNumber(payload.latitude) ? payload.latitude : place.latitude,
    longitude: isFiniteNumber(payload.longitude) ? payload.longitude : place.longitude,
    timezone,
    timezoneAbbreviation:
      typeof payload.timezone_abbreviation === 'string' ? payload.timezone_abbreviation : '',
    utcOffsetSeconds: isFiniteNumber(payload.utc_offset_seconds)
      ? payload.utc_offset_seconds
      : 0,
    fetchedAt: Date.now(),
    current,
    hourly,
    daily,
  };
}

function errorSuffix(error: WeatherApiError): string {
  switch (error.kind) {
    case 'timeout':
      return 'took too long to answer. Try again.';
    case 'rate-limit':
      return 'is busy right now. Wait a moment, then try again.';
    case 'data':
      return 'sent an answer the app could not read. Try again.';
    default:
      return 'could not be reached. Check your connection, then try again.';
  }
}

export function getForecastErrorMessage(error: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You appear to be offline. Check your connection, then try again.';
  }
  if (error instanceof WeatherApiError) {
    if (error.kind === 'http') {
      return 'Open-Meteo could not provide weather for this place right now. Try again.';
    }
    return `Open-Meteo ${errorSuffix(error)}`;
  }
  return 'Weather is not available right now. Try again.';
}

export function getSearchErrorMessage(error: unknown): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'You appear to be offline. Check your connection, then search again.';
  }
  if (error instanceof WeatherApiError) {
    switch (error.kind) {
      case 'timeout':
        return 'The city search took too long to answer. Try again.';
      case 'rate-limit':
        return 'The city search is busy right now. Wait a moment, then try again.';
      case 'data':
        return 'The city search sent an answer the app could not read. Try again.';
      case 'http':
        return 'Open-Meteo could not search for cities right now. Try again in a moment.';
      default:
        return 'Could not reach Open-Meteo for the city search. Check your connection, then try again.';
    }
  }
  return 'Could not search for cities. Try again.';
}
