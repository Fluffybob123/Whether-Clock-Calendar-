import type { CalendarEvent, EventDraft } from './types';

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
  /** Replaces the list with events merged by Google sync or the calendar link sync. */
  applyEvents: (next: CalendarEvent[]) => string | null;
  /** Always returns the latest list, even inside async sync work. */
  getEvents: () => CalendarEvent[];
  dismissStorageError: () => void;
}
