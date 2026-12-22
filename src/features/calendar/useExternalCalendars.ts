import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CALENDAR_COLORS,
  type CalendarEvent,
  type ExternalCalendar,
  type ExternalCalendarInput,
} from './types';
import { fetchExternalCalendarData, normalizeCalendarUrl } from './externalFetch';
import type { ParsedIcsEvent } from './ics';
import {
  loadExternalCalendars,
  loadExternalEvents,
  saveExternalCalendars,
  saveExternalEvents,
} from './externalCalendarStorage';

const MAX_EVENTS_PER_CALENDAR = 1500;
const MAX_CACHED_EVENTS = 6000;
const AUTO_REFRESH_MS = 15 * 60 * 1000;
const SAVE_ERROR =
  'Other calendars changed, but the device could not save them. Check that site storage is not full or blocked.';

export interface ExternalCalendarsApi {
  calendars: ExternalCalendar[];
  /** Events from calendars that are marked visible, with display color and name added. */
  visibleEvents: CalendarEvent[];
  /** Cached event count for each calendar id. */
  eventCounts: Record<string, number>;
  refreshingIds: string[];
  storageError: string | null;
  addCalendar: (input: ExternalCalendarInput) => Promise<string | null>;
  updateCalendar: (id: string, input: ExternalCalendarInput) => Promise<string | null>;
  removeCalendar: (id: string) => Promise<string | null>;
  setCalendarVisible: (id: string, visible: boolean) => void;
  refreshCalendar: (id: string) => Promise<string | null>;
  refreshAllCalendars: () => Promise<void>;
  dismissStorageError: () => void;
}

function createCalendarId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `calendar-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function defaultCalendarName(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./i, '');
    return host || 'Other calendar';
  } catch {
    return 'Other calendar';
  }
}

function cleanColor(value: string): (typeof CALENDAR_COLORS)[number]['id'] {
  return CALENDAR_COLORS.some((color) => color.id === value)
    ? (value as (typeof CALENDAR_COLORS)[number]['id'])
    : 'berry';
}

function buildExternalEvent(
  calendar: ExternalCalendar,
  parsed: ParsedIcsEvent,
  timestamp: string,
): CalendarEvent {
  return {
    id: `external:${calendar.id}:${parsed.sourceKey}`,
    title: parsed.title,
    date: parsed.date,
    endDate: parsed.endDate,
    startTime: parsed.startTime,
    endTime: parsed.endTime,
    allDay: parsed.allDay,
    repeat: 'none',
    reminders: [],
    notes: parsed.notes,
    source: 'external',
    external: {
      calendarId: calendar.id,
      uid: parsed.uid,
      ...(parsed.location ? { location: parsed.location } : {}),
      ...(parsed.recurring ? { recurring: true } : {}),
    },
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function isStale(calendar: ExternalCalendar, maxAgeMs: number): boolean {
  if (calendar.lastError) return true;
  if (!calendar.lastSyncedAt) return true;
  const syncedMs = Date.parse(calendar.lastSyncedAt);
  return Number.isNaN(syncedMs) || Date.now() - syncedMs >= maxAgeMs;
}

/**
 * Owns saved links for other calendars and their cached events.
 * External events live apart from app and Google events, so Google sync never sends them.
 */
export function useExternalCalendars(): ExternalCalendarsApi {
  const [loaded] = useState(() => ({
    calendars: loadExternalCalendars(),
    events: loadExternalEvents(),
  }));
  const [calendars, setCalendars] = useState<ExternalCalendar[]>(loaded.calendars.calendars);
  const [externalEvents, setExternalEvents] = useState<CalendarEvent[]>(loaded.events.events);
  const [refreshingIds, setRefreshingIds] = useState<string[]>([]);
  const [storageError, setStorageError] = useState<string | null>(
    [loaded.calendars.error, loaded.events.error].filter(Boolean).join(' ') || null,
  );

  const calendarsRef = useRef(loaded.calendars.calendars);
  const eventsRef = useRef(loaded.events.events);
  const inFlightRef = useRef(new Map<string, Promise<string | null>>());
  const didAutoRefreshRef = useRef(false);

  function commit(
    nextCalendars: ExternalCalendar[],
    nextEvents: CalendarEvent[],
  ): string | null {
    try {
      saveExternalCalendars(nextCalendars);
      saveExternalEvents(nextEvents);
      calendarsRef.current = nextCalendars;
      eventsRef.current = nextEvents;
      setCalendars(nextCalendars);
      setExternalEvents(nextEvents);
      setStorageError(null);
      return null;
    } catch {
      setStorageError(SAVE_ERROR);
      return SAVE_ERROR;
    }
  }

  async function runRefresh(id: string): Promise<string | null> {
    const calendar = calendarsRef.current.find((item) => item.id === id);
    if (!calendar) return null;

    let fetchedEvents: ParsedIcsEvent[] | null = null;
    let failureMessage: string | null = null;
    try {
      const data = await fetchExternalCalendarData(calendar, {
        maxEvents: MAX_EVENTS_PER_CALENDAR,
      });
      fetchedEvents = data.events;
    } catch (error) {
      failureMessage =
        error instanceof Error ? error.message : 'This calendar could not be loaded. Try again later.';
    }

    const current = calendarsRef.current.find((item) => item.id === id);
    // The calendar was removed, or its link changed and a newer refresh started.
    if (!current || current.url !== calendar.url || current.kind !== calendar.kind) {
      return failureMessage;
    }

    const nowIso = new Date().toISOString();
    if (fetchedEvents !== null) {
      const freshEvents = fetchedEvents.map((parsed) => buildExternalEvent(current, parsed, nowIso));
      const otherEvents = eventsRef.current.filter(
        (event) => event.external?.calendarId !== id,
      );
      let nextEvents = [...otherEvents, ...freshEvents];
      if (nextEvents.length > MAX_CACHED_EVENTS) {
        nextEvents = nextEvents.slice(nextEvents.length - MAX_CACHED_EVENTS);
      }
      const nextCalendars = calendarsRef.current.map((item) =>
        item.id === id ? { ...item, lastSyncedAt: nowIso, lastError: null } : item,
      );
      const saveError = commit(nextCalendars, nextEvents);
      return saveError
        ? 'The calendar loaded, but its events could not be saved on this device.'
        : null;
    }

    const message = failureMessage ?? 'This calendar could not be loaded. Try again later.';
    // Keep cached events on screen when a refresh fails.
    const nextCalendars = calendarsRef.current.map((item) =>
      item.id === id ? { ...item, lastError: message } : item,
    );
    const saveError = commit(nextCalendars, eventsRef.current);
    return saveError ?? message;
  }

  function refreshCalendar(id: string): Promise<string | null> {
    const existing = inFlightRef.current.get(id);
    if (existing) return existing;

    const task = runRefresh(id).finally(() => {
      inFlightRef.current.delete(id);
      setRefreshingIds((current) => current.filter((item) => item !== id));
    });
    inFlightRef.current.set(id, task);
    setRefreshingIds((current) => (current.includes(id) ? current : [...current, id]));
    return task;
  }

  /** Refreshes now, or right after an older refresh for the same calendar finishes. */
  function startRefresh(id: string): void {
    const previous = inFlightRef.current.get(id);
    if (!previous) {
      void refreshCalendar(id);
      return;
    }
    void previous.finally(() => {
      if (calendarsRef.current.some((item) => item.id === id)) {
        void refreshCalendar(id);
      }
    });
  }

  async function refreshAllCalendars(): Promise<void> {
    const ids = calendarsRef.current.map((calendar) => calendar.id);
    await Promise.all(ids.map((id) => refreshCalendar(id)));
  }

  async function refreshStaleCalendars(): Promise<void> {
    const ids = calendarsRef.current
      .filter((calendar) => isStale(calendar, AUTO_REFRESH_MS))
      .map((calendar) => calendar.id);
    await Promise.all(ids.map((id) => refreshCalendar(id)));
  }

  async function addCalendar(input: ExternalCalendarInput): Promise<string | null> {
    const normalized = normalizeCalendarUrl(input.url, input.kind);
    if ('error' in normalized) return normalized.error;
    if (calendarsRef.current.some((calendar) => calendar.url === normalized.url)) {
      return 'This calendar link is already added.';
    }

    const id = createCalendarId();
    const calendar: ExternalCalendar = {
      id,
      name: input.name.trim().slice(0, 60) || defaultCalendarName(normalized.url),
      url: normalized.url,
      kind: input.kind,
      color: cleanColor(input.color),
      visible: true,
      lastSyncedAt: null,
      lastError: null,
    };

    const saveError = commit([...calendarsRef.current, calendar], eventsRef.current);
    if (saveError) return saveError;

    void refreshCalendar(id);
    return null;
  }

  async function updateCalendar(
    id: string,
    input: ExternalCalendarInput,
  ): Promise<string | null> {
    const existing = calendarsRef.current.find((calendar) => calendar.id === id);
    if (!existing) return 'This calendar is no longer in your list.';

    const normalized = normalizeCalendarUrl(input.url, input.kind);
    if ('error' in normalized) return normalized.error;
    if (
      calendarsRef.current.some(
        (calendar) => calendar.id !== id && calendar.url === normalized.url,
      )
    ) {
      return 'This calendar link is already added.';
    }

    const sourceChanged = existing.url !== normalized.url || existing.kind !== input.kind;
    const updated: ExternalCalendar = {
      ...existing,
      name: input.name.trim().slice(0, 60) || defaultCalendarName(normalized.url),
      url: normalized.url,
      kind: input.kind,
      color: cleanColor(input.color),
      ...(sourceChanged ? { lastSyncedAt: null, lastError: null } : {}),
    };

    const nextEvents = sourceChanged
      ? eventsRef.current.filter((event) => event.external?.calendarId !== id)
      : eventsRef.current;
    const saveError = commit(
      calendarsRef.current.map((calendar) => (calendar.id === id ? updated : calendar)),
      nextEvents,
    );
    if (saveError) return saveError;

    if (sourceChanged) startRefresh(id);
    return null;
  }

  async function removeCalendar(id: string): Promise<string | null> {
    if (!calendarsRef.current.some((calendar) => calendar.id === id)) {
      return 'This calendar is no longer in your list.';
    }
    const nextEvents = eventsRef.current.filter((event) => event.external?.calendarId !== id);
    return commit(
      calendarsRef.current.filter((calendar) => calendar.id !== id),
      nextEvents,
    );
  }

  function setCalendarVisible(id: string, visible: boolean): void {
    if (!calendarsRef.current.some((calendar) => calendar.id === id)) return;
    commit(
      calendarsRef.current.map((calendar) =>
        calendar.id === id ? { ...calendar, visible } : calendar,
      ),
      eventsRef.current,
    );
  }

  useEffect(() => {
    if (!didAutoRefreshRef.current) {
      didAutoRefreshRef.current = true;
      if (calendarsRef.current.length > 0) void refreshStaleCalendars();
    }

    const timer = window.setInterval(() => {
      void refreshStaleCalendars();
    }, AUTO_REFRESH_MS);

    const handleOnline = (): void => {
      void refreshStaleCalendars();
    };
    const handleVisibility = (): void => {
      if (document.visibilityState === 'visible') void refreshStaleCalendars();
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const visibleEvents = useMemo(() => {
    const byId = new Map(calendars.map((calendar) => [calendar.id, calendar]));
    const result: CalendarEvent[] = [];
    for (const event of externalEvents) {
      const link = event.external;
      if (!link) continue;
      const calendar = byId.get(link.calendarId);
      if (!calendar || !calendar.visible) continue;
      result.push({
        ...event,
        externalColor: calendar.color,
        externalCalendarName: calendar.name,
      });
    }
    return result;
  }, [externalEvents, calendars]);

  const eventCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const event of externalEvents) {
      const calendarId = event.external?.calendarId;
      if (!calendarId) continue;
      counts[calendarId] = (counts[calendarId] ?? 0) + 1;
    }
    return counts;
  }, [externalEvents]);

  return {
    calendars,
    visibleEvents,
    eventCounts,
    refreshingIds,
    storageError,
    addCalendar,
    updateCalendar,
    removeCalendar,
    setCalendarVisible,
    refreshCalendar,
    refreshAllCalendars,
    dismissStorageError: () => setStorageError(null),
  };
}
