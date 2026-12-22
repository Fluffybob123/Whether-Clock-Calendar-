import {
  CALENDAR_COLORS,
  type CalendarColorId,
  type CalendarEvent,
  type ExternalCalendar,
  type ExternalCalendarKind,
} from './types';
import { parseStoredEvent } from './storage';

export const EXTERNAL_CALENDARS_KEY = 'whether.calendar.sources.v1';
export const EXTERNAL_EVENTS_KEY = 'whether.calendar.externalEvents.v1';

const MAX_SAVED_CALENDARS = 50;
const CALENDAR_READ_ERROR =
  'Saved calendar links could not be read from this device. You can add them again.';
const EVENT_READ_ERROR =
  'Saved events from other calendars could not be read from this device. Refresh the calendars to load them again.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCalendarColor(value: unknown): value is CalendarColorId {
  return CALENDAR_COLORS.some((color) => color.id === value);
}

function isExternalKind(value: unknown): value is ExternalCalendarKind {
  return value === 'ics' || value === 'caldav';
}

function isStoredHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return false;
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      !parsed.username &&
      !parsed.password &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

function parseCalendar(value: unknown): ExternalCalendar | null {
  if (!isRecord(value)) return null;
  const { id, name, url, kind, color, visible, lastSyncedAt, lastError } = value;

  if (typeof id !== 'string' || id.length === 0 || id.length > 80) return null;
  if (!isStoredHttpUrl(url)) return null;
  if (!isExternalKind(kind)) return null;

  const cleanName = typeof name === 'string' ? name.trim().slice(0, 60) : '';
  const cleanColor: CalendarColorId = isCalendarColor(color) ? color : 'berry';
  const synced =
    typeof lastSyncedAt === 'string' && !Number.isNaN(Date.parse(lastSyncedAt))
      ? lastSyncedAt
      : null;
  const error =
    typeof lastError === 'string' && lastError.trim().length > 0
      ? lastError.trim().slice(0, 300)
      : null;

  return {
    id,
    name: cleanName || 'Other calendar',
    url,
    kind,
    color: cleanColor,
    visible: visible !== false,
    lastSyncedAt: synced,
    lastError: error,
  };
}

export interface LoadExternalCalendarsResult {
  calendars: ExternalCalendar[];
  error: string | null;
}

export function loadExternalCalendars(): LoadExternalCalendarsResult {
  try {
    const raw = window.localStorage.getItem(EXTERNAL_CALENDARS_KEY);
    if (!raw) return { calendars: [], error: null };

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { calendars: [], error: CALENDAR_READ_ERROR };

    const calendars: ExternalCalendar[] = [];
    const seenIds = new Set<string>();
    let skipped = 0;
    for (const item of parsed) {
      const calendar = parseCalendar(item);
      if (!calendar || seenIds.has(calendar.id) || calendars.length >= MAX_SAVED_CALENDARS) {
        skipped += 1;
        continue;
      }
      seenIds.add(calendar.id);
      calendars.push(calendar);
    }

    return {
      calendars,
      error:
        skipped > 0 ? 'Some saved calendar links could not be read and were skipped.' : null,
    };
  } catch {
    return { calendars: [], error: CALENDAR_READ_ERROR };
  }
}

export function saveExternalCalendars(calendars: ExternalCalendar[]): void {
  window.localStorage.setItem(EXTERNAL_CALENDARS_KEY, JSON.stringify(calendars));
}

export interface LoadExternalEventsResult {
  events: CalendarEvent[];
  error: string | null;
}

export function loadExternalEvents(): LoadExternalEventsResult {
  try {
    const raw = window.localStorage.getItem(EXTERNAL_EVENTS_KEY);
    if (!raw) return { events: [], error: null };

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { events: [], error: EVENT_READ_ERROR };

    const events: CalendarEvent[] = [];
    let skipped = 0;
    for (const item of parsed) {
      const event = parseStoredEvent(item);
      if (event && event.source === 'external' && event.external) events.push(event);
      else skipped += 1;
    }

    return {
      events,
      error:
        skipped > 0
          ? 'Some saved events from other calendars could not be read and were skipped.'
          : null,
    };
  } catch {
    return { events: [], error: EVENT_READ_ERROR };
  }
}

export function saveExternalEvents(events: CalendarEvent[]): void {
  const externalOnly = events.filter((event) => event.source === 'external' && event.external);
  window.localStorage.setItem(EXTERNAL_EVENTS_KEY, JSON.stringify(externalOnly));
}
