import type { TemperatureUnit } from '../../lib/preferences';
import type { Place } from './types';

const weekdayLong = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const shortUpdatedDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
});

function uniqueParts(parts: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of parts) {
    const trimmed = part?.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function formatCoordinates(latitude: number, longitude: number): string {
  const lat = `${Math.abs(latitude).toFixed(2)}° ${latitude >= 0 ? 'N' : 'S'}`;
  const lon = `${Math.abs(longitude).toFixed(2)}° ${longitude >= 0 ? 'E' : 'W'}`;
  return `${lat}, ${lon}`;
}

/** A short line under a place name, for example "England, United Kingdom". */
export function formatPlaceRegion(place: Place): string {
  if (place.source === 'location') return formatCoordinates(place.latitude, place.longitude);
  const parts = uniqueParts([place.admin1, place.country]);
  return parts.length > 0 ? parts.join(', ') : formatCoordinates(place.latitude, place.longitude);
}

/** A full label for buttons, for example "Paris, Île-de-France Region, France". */
export function formatPlaceLabel(place: Place): string {
  if (place.source === 'location') return place.name;
  return uniqueParts([place.name, place.admin1, place.country]).join(', ');
}

/** Open-Meteo returns Celsius. Convert only for display; stored data stays in Celsius. */
export function convertTemperature(celsius: number, unit: TemperatureUnit = 'celsius'): number {
  return unit === 'fahrenheit' ? (celsius * 9) / 5 + 32 : celsius;
}

export function temperatureUnitSymbol(unit: TemperatureUnit): '°C' | '°F' {
  return unit === 'fahrenheit' ? '°F' : '°C';
}

export function temperatureUnitName(unit: TemperatureUnit): 'Celsius' | 'Fahrenheit' {
  return unit === 'fahrenheit' ? 'Fahrenheit' : 'Celsius';
}

export function roundTemperature(
  value: number,
  unit: TemperatureUnit = 'celsius',
): number {
  return Math.round(convertTemperature(value, unit));
}

export function formatDegrees(value: number, unit: TemperatureUnit = 'celsius'): string {
  return `${roundTemperature(value, unit)}°`;
}

export function formatTemperature(value: number, unit: TemperatureUnit = 'celsius'): string {
  return `${roundTemperature(value, unit)}${temperatureUnitSymbol(unit)}`;
}

export function formatHour(isoTime: string): string {
  return isoTime.slice(11, 16);
}

export function formatHourLabel(isoTime: string, index: number): string {
  return index === 0 ? 'Now' : formatHour(isoTime);
}

function parseDateOnly(dateIso: string): Date {
  return new Date(`${dateIso}T12:00:00Z`);
}

/** "Today" for the first entry, then the weekday name for later dates. */
export function formatForecastDay(dateIso: string, index: number): string {
  return index === 0 ? 'Today' : weekdayLong.format(parseDateOnly(dateIso));
}

export function formatForecastDate(dateIso: string): string {
  return shortDate.format(parseDateOnly(dateIso));
}

export function formatSunTime(isoTime: string): string {
  return isoTime.slice(11, 16);
}

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export function getWindDirection(degrees: number): string {
  const normalized = ((degrees % 360) + 360) % 360;
  return COMPASS_POINTS[Math.round(normalized / 45) % 8];
}

/** A relative time since the forecast arrived, so cached data is never shown as new. */
export function formatUpdatedLabel(fetchedAt: number, now: number = Date.now()): string {
  const elapsed = Math.max(0, now - fetchedAt);
  if (elapsed < 60_000) return 'Updated just now';
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return `Updated ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Updated ${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  return `Updated ${shortUpdatedDate.format(new Date(fetchedAt))}`;
}
