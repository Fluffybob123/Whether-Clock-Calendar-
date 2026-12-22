import type { EventDraft, GoogleLink, RepeatRule } from './types';
import { addDays, isDateKey, toLocalDateKey } from './dateUtils';
import { MAX_REMINDERS } from './reminders';

export const PRIMARY_CALENDAR_ID = 'primary';
/** Sync window: 30 days back and 180 days ahead. */
export const PULL_DAYS_PAST = 30;
export const PULL_DAYS_FUTURE = 180;

/** Google Calendar calls go through the app's server part, which adds and renews the sign-in. */
const API_BASE = '/api/google/calendar';
const MAX_RESULTS = 2500;
const MAX_PAGES = 20;

export type GoogleApiErrorKind =
  | 'auth'
  | 'forbidden'
  | 'rate'
  | 'server'
  | 'notFound'
  | 'network'
  | 'bad';

const FRIENDLY_MESSAGES: Record<GoogleApiErrorKind, string> = {
  auth: 'Google sign-in ended. Sign in again to sync.',
  forbidden: 'Google Calendar did not allow this request. Sign in again and allow calendar access.',
  rate: 'Google Calendar is busy right now. Try again in a moment.',
  server: 'Google Calendar has a problem right now. Try again in a moment.',
  notFound: 'This event is no longer in Google Calendar.',
  network: 'Google Calendar could not be reached. Check your connection.',
  bad: 'Google Calendar could not understand this request.',
};

/** A Google Calendar request that failed, with a message that is safe to show to a person. */
export class GoogleApiError extends Error {
  readonly kind: GoogleApiErrorKind;
  readonly status: number;

  constructor(kind: GoogleApiErrorKind, status = 0, message: string = FRIENDLY_MESSAGES[kind]) {
    super(message);
    this.name = 'GoogleApiError';
    this.kind = kind;
    this.status = status;
  }
}

export function friendlyGoogleError(error: unknown): string {
  if (error instanceof GoogleApiError) return error.message;
  return 'Google Calendar could not complete this change. Try again in a moment.';
}

export interface GoogleEventDateTime {
  date?: string;
  dateTime?: string;
  timeZone?: string;
}

export interface GoogleReminderOverride {
  method?: string;
  minutes?: number;
}

/** The parts of a Google Calendar event resource that this app reads. */
export interface GoogleEvent {
  id?: string;
  status?: string;
  etag?: string;
  htmlLink?: string;
  summary?: string;
  description?: string;
  start?: GoogleEventDateTime;
  end?: GoogleEventDateTime;
  recurrence?: string[];
  recurringEventId?: string;
  reminders?: { useDefault?: boolean; overrides?: GoogleReminderOverride[] };
  [key: string]: unknown;
}

export interface GoogleEventInput {
  summary: string;
  description: string;
  start: GoogleEventDateTime;
  end: GoogleEventDateTime;
  recurrence?: string[];
  reminders: { useDefault: boolean; overrides: { method: string; minutes: number }[] };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function googleFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');

  let response: Response;
  try {
    response = await fetch(url, { ...init, headers, credentials: 'same-origin', cache: 'no-store' });
  } catch {
    throw new GoogleApiError('network');
  }
  if (response.ok) return response;

  // Read Google's reason so a busy calendar is not reported as a permission problem.
  let reason = '';
  let errorCode = '';
  try {
    const data: unknown = await response.json();
    if (isRecord(data)) {
      if (typeof data.error === 'string') errorCode = data.error;
      if (isRecord(data.error)) {
        const inner = data.error;
        const errors = Array.isArray(inner.errors) ? inner.errors : [];
        const first = errors[0];
        const firstReason = isRecord(first) && typeof first.reason === 'string' ? first.reason : '';
        const statusText = typeof inner.status === 'string' ? inner.status : '';
        const messageText = typeof inner.message === 'string' ? inner.message : '';
        reason = `${statusText} ${firstReason} ${messageText}`.toLowerCase();
      }
    }
  } catch {
    // The error body was empty or not JSON.
  }

  if (errorCode === 'network' || errorCode === 'timeout') throw new GoogleApiError('network');
  if (errorCode === 'not_configured') {
    throw new GoogleApiError('server', 503, 'Google sign-in is not set up for this app yet.');
  }
  if (response.status === 401) throw new GoogleApiError('auth', 401);
  if (response.status === 403) {
    if (
      reason.includes('ratelimit') ||
      reason.includes('quota') ||
      reason.includes('resource_exhausted')
    ) {
      throw new GoogleApiError('rate', 403);
    }
    throw new GoogleApiError('forbidden', 403);
  }
  if (response.status === 404 || response.status === 410) {
    throw new GoogleApiError('notFound', response.status);
  }
  if (response.status === 429) throw new GoogleApiError('rate', 429);
  if (response.status >= 500) throw new GoogleApiError('server', response.status);
  throw new GoogleApiError('bad', response.status);
}

async function readJson<T>(response: Response): Promise<T> {
  try {
    return (await response.json()) as T;
  } catch {
    throw new GoogleApiError(
      'server',
      response.status,
      'Google Calendar sent an answer the app could not read. Try again in a moment.',
    );
  }
}

function calendarEventsUrl(calendarId: string): string {
  return `${API_BASE}/calendars/${encodeURIComponent(calendarId)}/events`;
}

export interface GoogleEventList {
  items: GoogleEvent[];
  /** False when the list was cut short, so callers must not treat missing events as deleted. */
  complete: boolean;
}

export async function listGoogleEvents(
  calendarId: string,
  timeMin: string,
  timeMax: string,
): Promise<GoogleEventList> {
  const items: GoogleEvent[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({
      timeMin,
      timeMax,
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: String(MAX_RESULTS),
    });
    if (pageToken) params.set('pageToken', pageToken);

    const response = await googleFetch(`${calendarEventsUrl(calendarId)}?${params.toString()}`);
    const data = await readJson<{ items?: unknown; nextPageToken?: unknown }>(response);
    if (Array.isArray(data.items)) {
      for (const item of data.items) {
        if (isRecord(item)) items.push(item as GoogleEvent);
      }
    }
    if (typeof data.nextPageToken !== 'string' || data.nextPageToken.length === 0) {
      return { items, complete: true };
    }
    pageToken = data.nextPageToken;
  }

  return { items, complete: false };
}

export async function insertGoogleEvent(
  calendarId: string,
  body: GoogleEventInput,
): Promise<GoogleEvent> {
  const response = await googleFetch(calendarEventsUrl(calendarId), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return readJson<GoogleEvent>(response);
}

export async function patchGoogleEvent(
  calendarId: string,
  eventId: string,
  body: Partial<GoogleEventInput>,
): Promise<GoogleEvent> {
  const response = await googleFetch(
    `${calendarEventsUrl(calendarId)}/${encodeURIComponent(eventId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  return readJson<GoogleEvent>(response);
}

export async function getGoogleEvent(
  calendarId: string,
  eventId: string,
): Promise<GoogleEvent> {
  const response = await googleFetch(
    `${calendarEventsUrl(calendarId)}/${encodeURIComponent(eventId)}`,
  );
  return readJson<GoogleEvent>(response);
}

export async function putGoogleEvent(
  calendarId: string,
  eventId: string,
  body: GoogleEvent,
): Promise<GoogleEvent> {
  const response = await googleFetch(
    `${calendarEventsUrl(calendarId)}/${encodeURIComponent(eventId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  return readJson<GoogleEvent>(response);
}

/** Deletes an event. An event that is already gone counts as deleted. */
export async function deleteGoogleEvent(
  calendarId: string,
  eventId: string,
): Promise<void> {
  try {
    await googleFetch(`${calendarEventsUrl(calendarId)}/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
    });
  } catch (error) {
    if (error instanceof GoogleApiError && error.kind === 'notFound') return;
    throw error;
  }
}

/* ---------- App event <-> Google event conversion ---------- */

const REPEAT_TO_RRULE: Record<Exclude<RepeatRule, 'none'>, string> = {
  daily: 'RRULE:FREQ=DAILY',
  weekly: 'RRULE:FREQ=WEEKLY',
  weekdays: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
  monthly: 'RRULE:FREQ=MONTHLY',
  yearly: 'RRULE:FREQ=YEARLY',
};

const RRULE_WEEKDAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'] as const;

/** A weekly event with chosen days becomes BYDAY; all other rules use the fixed map. */
function repeatToRrule(repeat: RepeatRule, repeatDays?: number[]): string | null {
  if (repeat === 'none') return null;
  if (repeat === 'weekly' && repeatDays && repeatDays.length > 0) {
    const days = [...new Set(repeatDays)]
      .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
      .sort((first, second) => first - second)
      .map((day) => RRULE_WEEKDAYS[day]);
    if (days.length > 0 && days.length < 7) return `RRULE:FREQ=WEEKLY;BYDAY=${days.join(',')}`;
  }
  return REPEAT_TO_RRULE[repeat];
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatTimeFromMinutes(totalMinutes: number): string {
  return `${pad2(Math.floor(totalMinutes / 60))}:${pad2(totalMinutes % 60)}`;
}

function minutesSinceMidnight(date: Date): number {
  return date.getHours() * 60 + date.getMinutes();
}

/** Local date + time as an RFC 3339 string with the device's UTC offset, for example 2026-12-22T09:00:00+01:00. */
function toLocalDateTimeWithOffset(dateKey: string, time: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  const [hours, minutes] = time.split(':').map(Number);
  const date = new Date(year, month - 1, day, hours, minutes, 0, 0);
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(
    date.getHours(),
  )}:${pad2(date.getMinutes())}:00${sign}${pad2(Math.floor(absolute / 60))}:${pad2(
    absolute % 60,
  )}`;
}

function toGoogleTiming(
  dateKey: string,
  startTime: string,
  endDateKey: string,
  endTime: string,
  allDay: boolean,
): { start: GoogleEventDateTime; end: GoogleEventDateTime } {
  if (allDay) {
    // Google treats the end date of an all-day event as exclusive.
    return { start: { date: dateKey }, end: { date: addDays(endDateKey, 1) } };
  }
  return {
    start: { dateTime: toLocalDateTimeWithOffset(dateKey, startTime) },
    end: { dateTime: toLocalDateTimeWithOffset(endDateKey, endTime) },
  };
}

export function toGoogleReminders(reminders: number[]): {
  useDefault: boolean;
  overrides: { method: string; minutes: number }[];
} {
  const unique = [...new Set(reminders)]
    .filter((minutes) => Number.isFinite(minutes) && minutes >= 0)
    .sort((first, second) => first - second)
    .slice(0, MAX_REMINDERS);
  return {
    useDefault: false,
    overrides: unique.map((minutes) => ({ method: 'popup', minutes: Math.round(minutes) })),
  };
}

/**
 * Builds the Google event body for a new event or a full update.
 * Pass `includeRecurrence: false` when patching an event that Google owns as a single date.
 */
export function toGoogleEventBody(
  event: EventDraft & { repeatDays?: number[] },
  options: { includeRecurrence?: boolean } = {},
): GoogleEventInput {
  const { start, end } = toGoogleTiming(
    event.date,
    event.startTime,
    event.endDate,
    event.endTime,
    event.allDay,
  );
  const body: GoogleEventInput = {
    summary: event.title,
    description: event.notes,
    start,
    end,
    reminders: toGoogleReminders(event.reminders),
  };
  if (options.includeRecurrence !== false) {
    const rule = repeatToRrule(event.repeat, event.repeatDays);
    body.recurrence = rule ? [rule] : [];
  }
  return body;
}

/**
 * Applies form changes to a full Google instance that was just read.
 * Google asks clients to send the whole instance back with PUT when one date of a
 * repeating event changes, so other fields (guests, location) are kept as they are.
 */
export function applyDraftToGoogleInstance(instance: GoogleEvent, draft: EventDraft): GoogleEvent {
  const { start, end } = toGoogleTiming(
    draft.date,
    draft.startTime,
    draft.endDate,
    draft.endTime,
    draft.allDay,
  );
  return {
    ...instance,
    summary: draft.title,
    description: draft.notes,
    start,
    end,
    reminders: toGoogleReminders(draft.reminders),
  };
}

export interface GoogleEventFields {
  title: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  reminders: number[];
  notes: string;
}

export interface ParsedGoogleEvent {
  fields: GoogleEventFields;
  link: GoogleLink;
}

/**
 * Turns a Google event into the fields this app stores, in the device's time zone.
 * Multi-day events keep their start date and end date.
 */
export function fromGoogleEvent(item: GoogleEvent, calendarId: string): ParsedGoogleEvent | null {
  if (typeof item.id !== 'string' || item.id.length === 0) return null;
  if (!item.start) return null;

  const title = (typeof item.summary === 'string' ? item.summary.trim() : '') || 'Untitled event';
  const notes = typeof item.description === 'string' ? item.description : '';

  let date: string;
  let endDate: string;
  let startTime: string;
  let endTime: string;
  let allDay: boolean;

  if (typeof item.start.date === 'string' && isDateKey(item.start.date)) {
    date = item.start.date;
    // Google treats the end date of an all-day event as exclusive.
    endDate = date;
    if (typeof item.end?.date === 'string' && isDateKey(item.end.date)) {
      const lastDay = addDays(item.end.date, -1);
      if (lastDay >= date) endDate = lastDay;
    }
    startTime = '00:00';
    endTime = '23:59';
    allDay = true;
  } else if (typeof item.start.dateTime === 'string') {
    const start = new Date(item.start.dateTime);
    if (Number.isNaN(start.getTime())) return null;
    date = toLocalDateKey(start);
    allDay = false;
    const startMinutes = minutesSinceMidnight(start);

    let resolvedEndDate: string | null = null;
    let resolvedEndTime: string | null = null;
    if (typeof item.end?.dateTime === 'string') {
      const end = new Date(item.end.dateTime);
      if (!Number.isNaN(end.getTime()) && end.getTime() > start.getTime()) {
        const endKey = toLocalDateKey(end);
        const endMinutes = minutesSinceMidnight(end);
        if (endKey > date || (endKey === date && endMinutes > startMinutes)) {
          resolvedEndDate = endKey;
          resolvedEndTime = formatTimeFromMinutes(endMinutes);
        }
      }
    }

    if (resolvedEndDate !== null && resolvedEndTime !== null) {
      startTime = formatTimeFromMinutes(startMinutes);
      endDate = resolvedEndDate;
      endTime = resolvedEndTime;
    } else {
      // The form needs at least one minute between start and end. Keep a 23:59 start valid.
      let fallbackStart = startMinutes;
      if (fallbackStart >= 23 * 60 + 59) fallbackStart = 23 * 60 + 58;
      endDate = date;
      startTime = formatTimeFromMinutes(fallbackStart);
      endTime = formatTimeFromMinutes(Math.min(fallbackStart + 60, 23 * 60 + 59));
    }
  } else {
    return null;
  }

  const overrides = Array.isArray(item.reminders?.overrides) ? item.reminders.overrides : [];
  const reminders = [
    ...new Set(
      overrides.flatMap((override) =>
        override &&
        override.method === 'popup' &&
        typeof override.minutes === 'number' &&
        Number.isFinite(override.minutes) &&
        override.minutes >= 0
          ? [Math.round(override.minutes)]
          : [],
      ),
    ),
  ]
    .sort((first, second) => first - second)
    .slice(0, MAX_REMINDERS);

  const link: GoogleLink = { calendarId, eventId: item.id };
  if (typeof item.htmlLink === 'string' && item.htmlLink.length > 0) link.htmlLink = item.htmlLink;
  if (typeof item.recurringEventId === 'string' && item.recurringEventId.length > 0) {
    link.recurringEventId = item.recurringEventId;
  }

  return {
    fields: { title, date, endDate, startTime, endTime, allDay, reminders, notes },
    link,
  };
}
