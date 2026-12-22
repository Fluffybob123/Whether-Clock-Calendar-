import type { CalendarEvent, RepeatRule } from './types';
import {
  addDays,
  daysBetween,
  daysInMonth,
  formatDateKeyLong,
  formatDateRangeLong,
  getDayOfMonth,
  getMonthOfYear,
  getWeekdayIndex,
  getYear,
} from './dateUtils';

export const REPEAT_OPTIONS: { value: RepeatRule; label: string }[] = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'weekdays', label: 'Every weekday (Mon–Fri)' },
  { value: 'monthly', label: 'Every month' },
  { value: 'yearly', label: 'Every year' },
];

const REPEAT_BADGES: Record<RepeatRule, string> = {
  none: '',
  daily: 'Daily',
  weekly: 'Weekly',
  weekdays: 'Weekdays',
  monthly: 'Monthly',
  yearly: 'Yearly',
};

export function repeatLabel(rule: RepeatRule): string {
  return REPEAT_BADGES[rule];
}

/** Details for one event on one date, including which day of a multi-day event it is. */
export interface EventOccurrence {
  startDate: string;
  endDate: string;
  /** 0 on the first day. */
  dayIndex: number;
  totalDays: number;
  isFirstDay: boolean;
  isLastDay: boolean;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function dateKeyFromParts(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

/**
 * Finds the latest date on or before dateKey where a repeat occurrence starts.
 * Returns null when no occurrence has started yet.
 */
function latestOccurrenceStart(event: CalendarEvent, dateKey: string): string | null {
  if (dateKey < event.date) return null;

  switch (event.repeat) {
    case 'none':
      return event.date;
    case 'daily':
      return dateKey;
    case 'weekly': {
      // Alarms that repeat on chosen weekdays set repeatDays (0 = Sunday to 6 = Saturday).
      const weekdays = event.repeatDays;
      if (weekdays && weekdays.length > 0) {
        let candidate = dateKey;
        for (let step = 0; step < 7; step += 1) {
          const jsDay = (getWeekdayIndex(candidate) + 1) % 7;
          if (weekdays.includes(jsDay)) {
            return candidate >= event.date ? candidate : null;
          }
          candidate = addDays(candidate, -1);
        }
        return null;
      }
      const weekdayDelta = (getWeekdayIndex(dateKey) - getWeekdayIndex(event.date) + 7) % 7;
      const candidate = addDays(dateKey, -weekdayDelta);
      return candidate >= event.date ? candidate : null;
    }
    case 'weekdays': {
      let candidate = dateKey;
      while (getWeekdayIndex(candidate) > 4) candidate = addDays(candidate, -1);
      return candidate >= event.date ? candidate : null;
    }
    case 'monthly': {
      const targetDay = getDayOfMonth(event.date);
      const startYear = getYear(event.date);
      const startMonth = getMonthOfYear(event.date);
      let year = getYear(dateKey);
      let month = getMonthOfYear(dateKey);

      for (;;) {
        if (targetDay <= daysInMonth(year, month)) {
          const candidate = dateKeyFromParts(year, month, targetDay);
          if (candidate <= dateKey) return candidate >= event.date ? candidate : null;
        }
        if (year === startYear && month === startMonth) return null;
        month -= 1;
        if (month < 0) {
          month = 11;
          year -= 1;
        }
        if (year < startYear || (year === startYear && month < startMonth)) return null;
      }
    }
    case 'yearly': {
      const targetDay = getDayOfMonth(event.date);
      const targetMonth = getMonthOfYear(event.date);
      const startYear = getYear(event.date);
      for (let year = getYear(dateKey); year >= startYear; year -= 1) {
        if (targetDay > daysInMonth(year, targetMonth)) continue;
        const candidate = dateKeyFromParts(year, targetMonth, targetDay);
        if (candidate <= dateKey) return candidate >= event.date ? candidate : null;
      }
      return null;
    }
  }
}

export function isMultiDayEvent(event: CalendarEvent): boolean {
  return event.endDate > event.date;
}

/** Returns the occurrence that covers dateKey, or null when the event does not land there. */
export function getOccurrenceForDate(
  event: CalendarEvent,
  dateKey: string,
): EventOccurrence | null {
  const startDate = latestOccurrenceStart(event, dateKey);
  if (!startDate) return null;

  const spanDays = Math.max(0, daysBetween(event.date, event.endDate));
  const dayIndex = daysBetween(startDate, dateKey);
  if (dayIndex < 0 || dayIndex > spanDays) return null;

  return {
    startDate,
    endDate: addDays(startDate, spanDays),
    dayIndex,
    totalDays: spanDays + 1,
    isFirstDay: dayIndex === 0,
    isLastDay: dayIndex === spanDays,
  };
}

/** True when the event or its repeat rule lands on the given date. */
export function eventOccursOn(event: CalendarEvent, dateKey: string): boolean {
  return getOccurrenceForDate(event, dateKey) !== null;
}

function eventSortGroup(event: CalendarEvent): number {
  if (event.allDay) return 0;
  if (isMultiDayEvent(event)) return 1;
  return 2;
}

function sortEventsForDay(first: CalendarEvent, second: CalendarEvent): number {
  return (
    eventSortGroup(first) - eventSortGroup(second) ||
    first.startTime.localeCompare(second.startTime) ||
    first.endTime.localeCompare(second.endTime) ||
    first.title.localeCompare(second.title)
  );
}

export function eventsOnDate(events: CalendarEvent[], dateKey: string): CalendarEvent[] {
  return events.filter((event) => eventOccursOn(event, dateKey)).sort(sortEventsForDay);
}

/** Map of date key to its sorted events. Days without events are left out. */
export function mapOccurrences(
  events: CalendarEvent[],
  days: string[],
): Map<string, CalendarEvent[]> {
  const result = new Map<string, CalendarEvent[]>();
  for (const day of days) {
    const dayEvents = eventsOnDate(events, day);
    if (dayEvents.length > 0) result.set(day, dayEvents);
  }
  return result;
}

/** Text for a screen reader that explains when one occurrence starts and ends. */
export function describeOccurrenceTime(event: CalendarEvent, occurrence: EventOccurrence): string {
  if (occurrence.totalDays === 1) {
    const day = formatDateKeyLong(occurrence.startDate);
    return event.allDay ? `${day}, all day` : `${day}, ${event.startTime} to ${event.endTime}`;
  }
  if (event.allDay) {
    return `${formatDateRangeLong(occurrence.startDate, occurrence.endDate)}, all day`;
  }
  return `${formatDateKeyLong(occurrence.startDate)} at ${event.startTime} to ${formatDateKeyLong(
    occurrence.endDate,
  )} at ${event.endTime}`;
}
