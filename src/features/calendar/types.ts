export type RepeatRule = 'none' | 'daily' | 'weekly' | 'weekdays' | 'monthly' | 'yearly';

/** Where an event first came from. Local events stay editable when Google is offline. */
export type EventSource = 'local' | 'google' | 'external';

/** Local events are `pending` until Google has a copy of the latest change. */
export type EventSyncState = 'pending' | 'synced';

/** Preset colors for other calendars. Each one maps to CSS variables in calendar.css. */
export const CALENDAR_COLORS = [
  { id: 'berry', label: 'Berry' },
  { id: 'amber', label: 'Amber' },
  { id: 'violet', label: 'Violet' },
  { id: 'teal', label: 'Teal' },
  { id: 'indigo', label: 'Indigo' },
  { id: 'coral', label: 'Coral' },
] as const;

export type CalendarColorId = (typeof CALENDAR_COLORS)[number]['id'];

/** The two link types the app can read from other calendars. */
export type ExternalCalendarKind = 'ics' | 'caldav';

/** A saved read-only calendar linked with an ICS or CalDAV address. */
export interface ExternalCalendar {
  id: string;
  name: string;
  /** Normalized http(s) address used to refresh the calendar. */
  url: string;
  kind: ExternalCalendarKind;
  color: CalendarColorId;
  visible: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
}

/** The fields a person can change in the other-calendar form. */
export interface ExternalCalendarInput {
  name: string;
  url: string;
  kind: ExternalCalendarKind;
  color: CalendarColorId;
}

/** Link between a cached event and the other calendar it came from. */
export interface ExternalLink {
  calendarId: string;
  uid: string;
  location?: string;
  /** True when this event comes from a repeating entry in the source calendar. */
  recurring?: boolean;
}

/** Link between an event saved on this device and its copy in Google Calendar. */
export interface GoogleLink {
  calendarId: string;
  eventId: string;
  htmlLink?: string;
  /** Set when this event is one date of a repeating Google event. */
  recurringEventId?: string;
}

/** Link between an alarm, task, or timer and the event that shows it on the calendar. */
export type EventLinkKind = 'alarm' | 'task' | 'timer';

export interface EventLink {
  kind: EventLinkKind;
  id: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  /** Local first date in YYYY-MM-DD form. */
  date: string;
  /** Local last date in YYYY-MM-DD form. Same as date for one-day events. */
  endDate: string;
  /** Local start time in HH:mm form. All-day events use 00:00. */
  startTime: string;
  /** Local end time in HH:mm form. All-day events use 23:59. */
  endTime: string;
  allDay: boolean;
  repeat: RepeatRule;
  /** Minutes before the start; 0 means at the start time. */
  reminders: number[];
  notes: string;
  source: EventSource;
  syncState?: EventSyncState;
  google?: GoogleLink;
  external?: ExternalLink;
  /** Set when an alarm, task, or timer is linked to this event. */
  link?: EventLink;
  /** Weekdays (0 = Sunday) for a weekly event that repeats on chosen days. */
  repeatDays?: number[];
  /** Display-only fields set when external events are merged for the views. */
  externalColor?: CalendarColorId;
  externalCalendarName?: string;
  createdAt: string;
  updatedAt: string;
}

/** The fields a person can change in the event form. */
export type EventDraft = Pick<
  CalendarEvent,
  | 'title'
  | 'date'
  | 'endDate'
  | 'startTime'
  | 'endTime'
  | 'allDay'
  | 'repeat'
  | 'reminders'
  | 'notes'
> & { repeatDays?: number[] };

export type ViewMode = 'day' | 'week' | 'month' | 'list';
