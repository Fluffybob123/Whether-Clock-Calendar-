import { useRef, useState } from 'react';
import type { CalendarEvent, EventDraft } from './types';
import { loadEvents, saveEvents, sortEvents, type LoadEventsResult } from './storage';

const SAVE_ERROR =
  'Your change could not be saved on this device. Check that site storage is not full or blocked, then try again.';

export function createEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `event-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface CalendarEventsApi {
  events: CalendarEvent[];
  storageError: string | null;
  addEvent: (draft: EventDraft) => string | null;
  updateEvent: (id: string, draft: EventDraft) => string | null;
  deleteEvent: (id: string) => string | null;
  /** Replaces the list with events merged by Google sync. */
  applyEvents: (next: CalendarEvent[]) => string | null;
  /** Always returns the latest list, even inside async sync work. */
  getEvents: () => CalendarEvent[];
  dismissStorageError: () => void;
}

/**
 * Owns the on-device event list. A change is kept only after the save succeeds,
 * so the screen and the stored data do not drift apart.
 */
export function useCalendarEvents(): CalendarEventsApi {
  const [loaded] = useState<LoadEventsResult>(() => loadEvents());
  const [events, setEvents] = useState<CalendarEvent[]>(loaded.events);
  const eventsRef = useRef<CalendarEvent[]>(loaded.events);
  const [storageError, setStorageError] = useState<string | null>(loaded.error);

  function commit(next: CalendarEvent[], failureMessage: string): string | null {
    const sorted = sortEvents(next);
    try {
      saveEvents(sorted);
      eventsRef.current = sorted;
      setEvents(sorted);
      setStorageError(null);
      return null;
    } catch {
      setStorageError(failureMessage);
      return failureMessage;
    }
  }

  function getEvents(): CalendarEvent[] {
    return eventsRef.current;
  }

  function applyEvents(next: CalendarEvent[]): string | null {
    return commit(next, SAVE_ERROR);
  }

  function addEvent(draft: EventDraft): string | null {
    const timestamp = new Date().toISOString();
    const event: CalendarEvent = {
      ...draft,
      id: createEventId(),
      source: 'local',
      syncState: 'pending',
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    return commit([...eventsRef.current, event], SAVE_ERROR);
  }

  function updateEvent(id: string, draft: EventDraft): string | null {
    const current = eventsRef.current;
    const existing = current.find((event) => event.id === id);
    if (!existing) {
      return 'This event no longer exists. Close the form and try again.';
    }
    const timestamp = new Date().toISOString();
    const next = current.map((event) =>
      event.id === id
        ? {
            ...event,
            ...draft,
            syncState: event.source === 'local' ? 'pending' : event.syncState,
            updatedAt: timestamp,
          }
        : event,
    );
    return commit(next, SAVE_ERROR);
  }

  function deleteEvent(id: string): string | null {
    const current = eventsRef.current;
    if (!current.some((event) => event.id === id)) {
      return 'This event no longer exists. Close the form and try again.';
    }
    return commit(
      current.filter((event) => event.id !== id),
      SAVE_ERROR,
    );
  }

  function dismissStorageError(): void {
    setStorageError(null);
  }

  return {
    events,
    storageError,
    addEvent,
    updateEvent,
    deleteEvent,
    applyEvents,
    getEvents,
    dismissStorageError,
  };
}
