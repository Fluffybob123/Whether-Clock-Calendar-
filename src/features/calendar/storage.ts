import type {
  CalendarEvent,
  EventSource,
  EventSyncState,
  ExternalLink,
  GoogleLink,
  RepeatRule,
} from './types';
import { isDateKey, isTimeValue } from './dateUtils';

export const EVENTS_STORAGE_KEY = 'whether.calendar.events.v1';

const REPEAT_RULES: RepeatRule[] = ['none', 'daily', 'weekly', 'weekdays', 'monthly', 'yearly'];
const READ_ERROR = 'Saved events could not be read from this device. You can still add new events.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isRepeatRule(value: unknown): value is RepeatRule {
  return typeof value === 'string' && (REPEAT_RULES as string[]).includes(value);
}

function parseSource(value: unknown): EventSource {
  if (value === 'google') return 'google';
  if (value === 'external') return 'external';
  return 'local';
}

function parseSyncState(value: unknown): EventSyncState | undefined {
  return value === 'pending' || value === 'synced' ? value : undefined;
}

function parseGoogleLink(value: unknown): GoogleLink | undefined {
  if (!isRecord(value)) return undefined;
  const { calendarId, eventId, htmlLink, recurringEventId } = value;
  if (typeof calendarId !== 'string' || calendarId.length === 0) return undefined;
  if (typeof eventId !== 'string' || eventId.length === 0) return undefined;

  const link: GoogleLink = { calendarId, eventId };
  if (typeof htmlLink === 'string' && htmlLink.length > 0) link.htmlLink = htmlLink;
  if (typeof recurringEventId === 'string' && recurringEventId.length > 0) {
    link.recurringEventId = recurringEventId;
  }
  return link;
}

function parseExternalLink(value: unknown): ExternalLink | undefined {
  if (!isRecord(value)) return undefined;
  const { calendarId, uid, location, recurring } = value;
  if (typeof calendarId !== 'string' || calendarId.length === 0) return undefined;
  if (typeof uid !== 'string' || uid.length === 0) return undefined;

  const link: ExternalLink = { calendarId, uid };
  if (typeof location === 'string' && location.length > 0) link.location = location;
  if (recurring === true) link.recurring = true;
  return link;
}

export function parseStoredEvent(value: unknown): CalendarEvent | null {
  if (!isRecord(value)) return null;

  const { id, title, date, startTime, endTime, repeat, reminders, notes, createdAt, updatedAt } =
    value;

  if (typeof id !== 'string' || id.length === 0) return null;
  if (typeof title !== 'string' || title.trim().length === 0) return null;
  if (typeof date !== 'string' || !isDateKey(date)) return null;

  // Events saved before multi-day support have no `endDate` field, so they end on their start date.
  let endDate: string;
  if (value.endDate === undefined) {
    endDate = date;
  } else if (
    typeof value.endDate === 'string' &&
    isDateKey(value.endDate) &&
    value.endDate >= date
  ) {
    endDate = value.endDate;
  } else {
    return null;
  }

  // Events saved before Google sync have no `allDay` field, so they load as timed events.
  const allDay = value.allDay === true;
  let normalizedStart: string;
  let normalizedEnd: string;
  if (allDay) {
    normalizedStart = '00:00';
    normalizedEnd = '23:59';
  } else {
    if (
      typeof startTime !== 'string' ||
      !isTimeValue(startTime) ||
      typeof endTime !== 'string' ||
      !isTimeValue(endTime) ||
      (endDate === date && endTime <= startTime)
    ) {
      return null;
    }
    normalizedStart = startTime;
    normalizedEnd = endTime;
  }

  if (!isRepeatRule(repeat)) return null;
  if (
    !Array.isArray(reminders) ||
    !reminders.every(
      (minutes) => typeof minutes === 'number' && Number.isFinite(minutes) && minutes >= 0,
    )
  ) {
    return null;
  }
  if (typeof notes !== 'string') return null;
  if (typeof createdAt !== 'string' || typeof updatedAt !== 'string') return null;

  const source = parseSource(value.source);
  const syncState = parseSyncState(value.syncState);
  const google = parseGoogleLink(value.google);
  const external = parseExternalLink(value.external);
  // A Google or external event must keep its link, or the app could not refresh it.
  if (source === 'google' && !google) return null;
  if (source === 'external' && !external) return null;

  return {
    id,
    title: title.trim(),
    date,
    endDate,
    startTime: normalizedStart,
    endTime: normalizedEnd,
    allDay,
    repeat,
    reminders: [...new Set(reminders as number[])].sort((first, second) => first - second),
    notes,
    source,
    ...(syncState && source !== 'external' ? { syncState } : {}),
    ...(google && source !== 'external' ? { google } : {}),
    ...(external ? { external } : {}),
    createdAt,
    updatedAt,
  };
}

export function sortEvents(events: CalendarEvent[]): CalendarEvent[] {
  return [...events].sort(
    (first, second) =>
      first.date.localeCompare(second.date) ||
      first.startTime.localeCompare(second.startTime) ||
      first.title.localeCompare(second.title),
  );
}

export interface LoadEventsResult {
  events: CalendarEvent[];
  error: string | null;
}

export function loadEvents(): LoadEventsResult {
  try {
    const raw = window.localStorage.getItem(EVENTS_STORAGE_KEY);
    if (!raw) return { events: [], error: null };

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { events: [], error: READ_ERROR };

    const events: CalendarEvent[] = [];
    let skipped = 0;
    for (const item of parsed) {
      const event = parseStoredEvent(item);
      if (event) events.push(event);
      else skipped += 1;
    }

    return {
      events: sortEvents(events),
      error: skipped > 0 ? 'Some saved events could not be read and were skipped.' : null,
    };
  } catch {
    return { events: [], error: READ_ERROR };
  }
}

export function saveEvents(events: CalendarEvent[]): void {
  window.localStorage.setItem(EVENTS_STORAGE_KEY, JSON.stringify(events));
}
