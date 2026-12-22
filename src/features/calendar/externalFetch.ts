import type { ExternalCalendar, ExternalCalendarKind } from './types';
import { parseIcsCalendar, type ParsedIcsEvent } from './ics';

export const CALENDAR_PROXY_PATH = '/api/calendar-proxy';

const CALDAV_QUERY = `<?xml version="1.0" encoding="utf-8" ?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
  <d:prop>
    <d:getetag />
    <c:calendar-data />
  </d:prop>
  <c:filter>
    <c:comp-filter name="VCALENDAR">
      <c:comp-filter name="VEVENT" />
    </c:comp-filter>
  </c:filter>
</c:calendar-query>`;

const REQUEST_TIMEOUT_MS = 25_000;
const CALDAV_NAMESPACE = 'urn:ietf:params:xml:ns:caldav';

export class CalendarFetchError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'CalendarFetchError';
  }
}

export type NormalizedUrlResult = { url: string } | { error: string };

/** Cleans a link a person typed, then checks that the app can try to load it. */
export function normalizeCalendarUrl(
  raw: string,
  kind: ExternalCalendarKind,
): NormalizedUrlResult {
  let value = raw.trim();
  if (!value) {
    return { error: kind === 'caldav' ? 'Add the CalDAV calendar address.' : 'Add the calendar link.' };
  }
  if (value.length > 2048) return { error: 'This calendar link is too long.' };

  if (/^webcals?:\/\//i.test(value)) {
    value = value.replace(/^webcals?:\/\//i, 'https://');
  }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    value = `https://${value}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return { error: 'This calendar link is not a valid web address.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'Use an http or https calendar link.' };
  }
  if (parsed.username || parsed.password) {
    return {
      error:
        'Remove the user name and password from the link. The app cannot sign in to a calendar server.',
    };
  }
  if (!parsed.hostname) {
    return { error: 'This calendar link is not a valid web address.' };
  }

  parsed.hash = '';
  return { url: parsed.toString() };
}

function isProxyUnavailable(response: Response): boolean {
  if (response.headers.get('x-calendar-proxy') === '1') return false;
  if (response.status === 404 || response.status === 405 || response.status === 501) return true;
  return (response.headers.get('content-type') ?? '').toLowerCase().includes('text/html');
}

async function readProxyResponse(response: Response): Promise<string> {
  if (!response.ok) {
    let message = '';
    if ((response.headers.get('content-type') ?? '').includes('application/json')) {
      try {
        const data: unknown = await response.json();
        if (
          typeof data === 'object' &&
          data !== null &&
          'error' in data &&
          typeof (data as { error?: unknown }).error === 'string'
        ) {
          message = (data as { error: string }).error;
        }
      } catch {
        // Use the status message below.
      }
    }
    throw new CalendarFetchError(
      message || `The calendar server answered with an error (status ${response.status}).`,
    );
  }
  return response.text();
}

async function fetchDirect(
  url: string,
  kind: ExternalCalendarKind,
  signal: AbortSignal,
): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: kind === 'caldav' ? 'REPORT' : 'GET',
      headers:
        kind === 'caldav'
          ? { 'Content-Type': 'application/xml; charset=utf-8' }
          : { Accept: 'text/calendar, */*;q=0.5' },
      body: kind === 'caldav' ? CALDAV_QUERY : undefined,
      signal,
      credentials: 'omit',
      cache: 'no-store',
    });
  } catch (error) {
    if (signal.aborted) {
      throw new CalendarFetchError('The calendar server took too long to answer. Try again.');
    }
    throw new CalendarFetchError(
      kind === 'caldav'
        ? 'The CalDAV server did not answer the request. Check the address, or try a public CalDAV calendar link.'
        : 'The calendar link could not be loaded. The server may not allow browser access, or the link may be offline.',
      { cause: error },
    );
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new CalendarFetchError(
        `The calendar server refused access (status ${response.status}). Use a public link or a share link.`,
      );
    }
    if (response.status === 404 || response.status === 410) {
      throw new CalendarFetchError('The calendar link was not found. Check the address and try again.');
    }
    throw new CalendarFetchError(
      `The calendar server could not load this link (status ${response.status}).`,
    );
  }

  return response.text();
}

async function fetchCalendarText(
  url: string,
  kind: ExternalCalendarKind,
): Promise<string> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let response: Response;
    try {
      response = await fetch(`${CALENDAR_PROXY_PATH}?url=${encodeURIComponent(url)}`, {
        method: kind === 'caldav' ? 'REPORT' : 'GET',
        headers:
          kind === 'caldav'
            ? { 'X-Whether-Proxy': '1', 'Content-Type': 'application/xml; charset=utf-8' }
            : { 'X-Whether-Proxy': '1', Accept: 'text/calendar, */*;q=0.5' },
        body: kind === 'caldav' ? CALDAV_QUERY : undefined,
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new CalendarFetchError('The calendar server took too long to answer. Try again.');
      }
      throw new CalendarFetchError(
        'The calendar service could not be reached. Check your connection and try again.',
        { cause: error },
      );
    }

    if (isProxyUnavailable(response)) {
      try {
        await response.body?.cancel();
      } catch {
        // The response body is already closed.
      }
      return await fetchDirect(url, kind, controller.signal);
    }

    return await readProxyResponse(response);
  } catch (error) {
    if (error instanceof CalendarFetchError) throw error;
    if (controller.signal.aborted) {
      throw new CalendarFetchError('The calendar server took too long to answer. Try again.');
    }
    throw new CalendarFetchError('The calendar service could not be reached. Check your connection and try again.');
  } finally {
    window.clearTimeout(timer);
  }
}

/** Reads CalDAV XML and returns the calendar data text inside, plus any calendar display name. */
export function extractCalendarText(text: string): { icsText: string; calendarName: string | null } {
  const trimmed = text.trim();
  if (!trimmed.startsWith('<') && /BEGIN:VCALENDAR/i.test(trimmed)) {
    return { icsText: trimmed, calendarName: null };
  }

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(text, 'application/xml');
  } catch {
    throw new CalendarFetchError('The calendar server sent a response the app could not read.');
  }
  if (doc.getElementsByTagName('parsererror').length > 0) {
    if (/BEGIN:VCALENDAR/i.test(text)) return { icsText: text, calendarName: null };
    throw new CalendarFetchError(
      'The calendar server sent a response the app could not read. Check that the link is a calendar address.',
    );
  }

  let dataNodes = Array.from(doc.getElementsByTagNameNS(CALDAV_NAMESPACE, 'calendar-data'));
  if (dataNodes.length === 0) {
    dataNodes = Array.from(doc.getElementsByTagName('calendar-data'));
  }
  const parts = dataNodes
    .map((node) => node.textContent ?? '')
    .filter((part) => /BEGIN:VCALENDAR/i.test(part));

  if (parts.length === 0) {
    if (/BEGIN:VCALENDAR/i.test(text)) return { icsText: text, calendarName: null };
    throw new CalendarFetchError(
      'This CalDAV address did not return calendar events. Check that it is a calendar address, not a folder or sign-in page.',
    );
  }

  let nameNodes = Array.from(doc.getElementsByTagNameNS('DAV:', 'displayname'));
  if (nameNodes.length === 0) nameNodes = Array.from(doc.getElementsByTagName('displayname'));
  const calendarName =
    nameNodes.map((node) => (node.textContent ?? '').trim()).find((name) => name.length > 0) ?? null;

  return { icsText: parts.join('\r\n'), calendarName };
}

export interface FetchedCalendarData {
  name: string | null;
  events: ParsedIcsEvent[];
}

export interface FetchCalendarOptions {
  now?: Date;
  maxEvents?: number;
}

/** Loads one ICS or CalDAV calendar and turns it into app events. */
export async function fetchExternalCalendarData(
  calendar: Pick<ExternalCalendar, 'url' | 'kind'>,
  options: FetchCalendarOptions = {},
): Promise<FetchedCalendarData> {
  const text = await fetchCalendarText(calendar.url, calendar.kind);

  let icsText = text;
  let remoteName: string | null = null;
  if (calendar.kind === 'caldav' || text.trim().startsWith('<')) {
    try {
      const extracted = extractCalendarText(text);
      icsText = extracted.icsText;
      remoteName = extracted.calendarName;
    } catch (error) {
      if (calendar.kind === 'ics') {
        throw new CalendarFetchError(
          'This link did not return a calendar file. It may be a sign-in or error page.',
          { cause: error },
        );
      }
      throw error;
    }
  }

  try {
    const parsed = parseIcsCalendar(icsText, {
      now: options.now,
      maxEvents: options.maxEvents,
    });
    return {
      name: parsed.calendarName ?? remoteName,
      events: parsed.events,
    };
  } catch (error) {
    if (error instanceof CalendarFetchError) throw error;
    throw new CalendarFetchError(
      error instanceof Error ? error.message : 'The calendar file could not be read.',
    );
  }
}
