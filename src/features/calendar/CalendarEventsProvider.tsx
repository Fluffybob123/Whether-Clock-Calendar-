import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { CalendarEvent, EventDraft } from './types';
import { loadEvents, saveEvents, sortEvents, type LoadEventsResult } from './storage';
import { createEventId, type CalendarEventsApi } from './useCalendarEvents';

const SAVE_ERROR =
  'Your change could not be saved on this device. Check that site storage is not full or blocked, then try again.';

const CalendarEventsContext = createContext<CalendarEventsApi | null>(null);

/**
 * Owns the on-device event list for the whole app, so the calendar page, the
 * Today page, and the alarm and task link sync all use the same saved events.
 * A change is kept only after the save succeeds.
 */
export function CalendarEventsProvider({ children }: { children: ReactNode }) {
  const [loaded] = useState<LoadEventsResult>(() => loadEvents());
  const [events, setEvents] = useState<CalendarEvent[]>(loaded.events);
  const eventsRef = useRef<CalendarEvent[]>(loaded.events);
  const [storageError, setStorageError] = useState<string | null>(loaded.error);

  const commit = useCallback((next: CalendarEvent[], failureMessage: string): string | null => {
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
  }, []);

  const getEvents = useCallback((): CalendarEvent[] => eventsRef.current, []);

  const applyEvents = useCallback(
    (next: CalendarEvent[]): string | null => commit(next, SAVE_ERROR),
    [commit],
  );

  const addEvent = useCallback(
    (draft: EventDraft): string | null => {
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
    },
    [commit],
  );

  const updateEvent = useCallback(
    (id: string, draft: EventDraft): string | null => {
      const current = eventsRef.current;
      const existing = current.find((event) => event.id === id);
      if (!existing) {
        return 'This event no longer exists. Close the form and try again.';
      }
      const timestamp = new Date().toISOString();
      const repeatDays =
        draft.repeat === 'weekly' ? (draft.repeatDays ?? existing.repeatDays) : undefined;
      const next = current.map((event) =>
        event.id === id
          ? {
              ...event,
              ...draft,
              repeatDays,
              syncState: event.source === 'local' ? 'pending' : event.syncState,
              updatedAt: timestamp,
            }
          : event,
      );
      return commit(next, SAVE_ERROR);
    },
    [commit],
  );

  const deleteEvent = useCallback(
    (id: string): string | null => {
      const current = eventsRef.current;
      if (!current.some((event) => event.id === id)) {
        return 'This event no longer exists. Close the form and try again.';
      }
      return commit(
        current.filter((event) => event.id !== id),
        SAVE_ERROR,
      );
    },
    [commit],
  );

  const dismissStorageError = useCallback((): void => setStorageError(null), []);

  const value = useMemo<CalendarEventsApi>(
    () => ({
      events,
      storageError,
      addEvent,
      updateEvent,
      deleteEvent,
      applyEvents,
      getEvents,
      dismissStorageError,
    }),
    [events, storageError, addEvent, updateEvent, deleteEvent, applyEvents, getEvents, dismissStorageError],
  );

  return <CalendarEventsContext.Provider value={value}>{children}</CalendarEventsContext.Provider>;
}

export function useCalendarEvents(): CalendarEventsApi {
  const context = useContext(CalendarEventsContext);
  if (!context) throw new Error('useCalendarEvents must be used inside CalendarEventsProvider.');
  return context;
}
