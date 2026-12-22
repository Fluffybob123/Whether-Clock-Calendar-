/** Shared types and pure helpers for alarms, timers, and the stopwatch. */

export const MAX_ALARMS = 20;
export const MAX_TIMERS = 12;
export const MAX_LAPS = 500;
export const MAX_LABEL_LENGTH = 40;
export const MAX_TIMER_MINUTES = 1440;
export const MAX_TIMER_MS = MAX_TIMER_MINUTES * 60_000;
export const MINUTE_MS = 60_000;
export const SNOOZE_MINUTES = 5;
export const SNOOZE_MS = SNOOZE_MINUTES * MINUTE_MS;
export const ALARM_GRACE_MS = 15 * MINUTE_MS;
export const TIMER_GRACE_MS = 24 * 60 * MINUTE_MS;

export interface Alarm {
  id: string;
  /** Local time in 24-hour "HH:MM" form. */
  time: string;
  label: string;
  /** Days of the week, 0 = Sunday to 6 = Saturday. Empty means a one-time alarm. */
  days: number[];
  enabled: boolean;
  /** Local timestamp of the next ring, or null when the alarm is off. */
  nextAt: number | null;
  /** True while nextAt is a snooze rather than the regular alarm time. */
  snoozed: boolean;
  createdAt: string;
  updatedAt: string;
  /** Set when this alarm is shown on the calendar. */
  calendarEventId?: string | null;
  /** A short note, for example when a linked calendar event was deleted. */
  calendarLinkNote?: string | null;
}

export type TimerStatus = 'running' | 'paused' | 'done';

export interface TimerItem {
  id: string;
  label: string;
  /** The length chosen when the timer was made. Reset returns to this length. */
  durationMs: number;
  /** Time left while paused. Running timers use endsAt. */
  remainingMs: number;
  /** Local timestamp when a running timer finishes. */
  endsAt: number | null;
  status: TimerStatus;
  createdAt: string;
  updatedAt: string;
  /** Set when this timer counts down to a calendar event. */
  eventId?: string | null;
}

export interface StopwatchState {
  running: boolean;
  /** Local timestamp when the current run started. */
  startedAt: number | null;
  /** Time from earlier runs, before startedAt. */
  accumulatedMs: number;
  /** Total elapsed time at each recorded lap, oldest first. */
  laps: number[];
}

export type ToolTab = 'alarms' | 'timers' | 'stopwatch';

export type ClockRing =
  | {
      kind: 'alarm';
      id: string;
      alarmId: string;
      label: string;
      time: string;
      snoozed: boolean;
    }
  | {
      kind: 'timer';
      id: string;
      timerId: string;
      label: string;
      durationMs: number;
    };

export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const DAY_CHIP_LABELS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** Display order for repeat summaries: Monday first, Sunday last. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createEmptyStopwatch(): StopwatchState {
  return { running: false, startedAt: null, accumulatedMs: 0, laps: [] };
}

export function sanitizeLabel(value: string, fallback: string): string {
  return value.trim().slice(0, MAX_LABEL_LENGTH) || fallback;
}

export function isValidTimeValue(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function parseTimeValue(time: string): { hours: number; minutes: number } | null {
  if (!isValidTimeValue(time)) return null;
  return { hours: Number(time.slice(0, 2)), minutes: Number(time.slice(3, 5)) };
}

/** Returns a sorted list of unique weekdays, or null if the input is not valid. */
export function normalizeDays(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const days = new Set<number>();
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item < 0 || item > 6) {
      return null;
    }
    days.add(item);
  }
  return [...days].sort((first, second) => first - second);
}

export function sameDays(first: readonly number[], second: readonly number[]): boolean {
  if (first.length !== second.length) return false;
  const a = [...first].sort((x, y) => x - y);
  const b = [...second].sort((x, y) => x - y);
  return a.every((day, index) => day === b[index]);
}

/**
 * Finds the next local time strictly after fromMs. Days that are empty mean a
 * one-time alarm. Repeating alarms look at the chosen weekdays only.
 */
export function computeNextOccurrence(
  time: string,
  days: readonly number[],
  fromMs: number,
): number | null {
  const parsed = parseTimeValue(time);
  if (!parsed) return null;
  const from = new Date(fromMs);
  for (let offset = 0; offset <= 8; offset += 1) {
    const candidate = new Date(
      from.getFullYear(),
      from.getMonth(),
      from.getDate() + offset,
      parsed.hours,
      parsed.minutes,
      0,
      0,
    );
    if (candidate.getTime() <= fromMs) continue;
    if (days.length === 0 || days.includes(candidate.getDay())) return candidate.getTime();
  }
  return null;
}

/** A sensible starting time for a new alarm: about one hour ahead, on a 5-minute mark. */
export function getDefaultAlarmTime(nowMs: number): string {
  const date = new Date(nowMs + 60 * MINUTE_MS);
  const rounded = Math.ceil(date.getMinutes() / 5) * 5;
  if (rounded >= 60) {
    date.setHours(date.getHours() + 1, 0, 0, 0);
  } else {
    date.setMinutes(rounded, 0, 0);
  }
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatAlarmRepeat(days: readonly number[]): string {
  const set = new Set(days);
  if (set.size === 0) return 'Once';
  if (set.size === 7) return 'Every day';
  if (set.size === 5 && [1, 2, 3, 4, 5].every((day) => set.has(day))) return 'Weekdays';
  if (set.size === 2 && set.has(0) && set.has(6)) return 'Weekends';
  return WEEK_ORDER.filter((day) => set.has(day))
    .map((day) => DAY_SHORT[day])
    .join(', ');
}

function startOfLocalDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** Formats the next ring as "Today, 07:00", "Tomorrow, 07:00", or "Thu, 24 Dec, 07:00". */
export function formatAlarmNext(nextAt: number, nowMs: number): string {
  const next = new Date(nextAt);
  const now = new Date(nowMs);
  const time = `${pad2(next.getHours())}:${pad2(next.getMinutes())}`;
  const dayDiff = Math.round((startOfLocalDay(next) - startOfLocalDay(now)) / 86_400_000);
  if (dayDiff === 0) return `Today, ${time}`;
  if (dayDiff === 1) return `Tomorrow, ${time}`;
  return `${DAY_SHORT[next.getDay()]}, ${next.getDate()} ${MONTH_SHORT[next.getMonth()]}, ${time}`;
}

/** Text for an alarm card: off, snoozed, or the next ring. */
export function describeAlarmNext(alarm: Alarm, nowMs: number): string {
  if (!alarm.enabled || alarm.nextAt === null) return 'Off';
  const when = formatAlarmNext(alarm.nextAt, nowMs);
  if (alarm.snoozed) return `Snoozed · rings ${when}`;
  return `Next ring: ${when}`;
}

/** Rounds a chosen length to whole seconds, with a one-second minimum. */
export function wholeSeconds(ms: number): number {
  return Math.max(1000, Math.round(ms / 1000) * 1000);
}

export function getTimerRemaining(timer: TimerItem, nowMs: number): number {
  if (timer.status === 'running' && timer.endsAt !== null) {
    return Math.max(0, timer.endsAt - nowMs);
  }
  return Math.max(0, timer.remainingMs);
}

/** 0 at the start of a run, 1 when the time is up. */
export function getTimerProgress(timer: TimerItem, nowMs: number): number {
  if (timer.status === 'done') return 1;
  const remaining = getTimerRemaining(timer, nowMs);
  const base = Math.max(timer.durationMs, remaining);
  if (base <= 0) return 1;
  return Math.min(1, Math.max(0, 1 - remaining / base));
}

/** Timer readout: MM:SS, or H:MM:SS from one hour up. Rounds up so 05:00 shows until it ends. */
export function formatTimerRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}:${pad2(minutes)}:${pad2(seconds)}`;
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

/** Stopwatch readout: MM:SS.cc, or H:MM:SS.cc from one hour up. */
export function formatStopwatch(ms: number): string {
  const totalCentis = Math.floor(Math.max(0, ms) / 10);
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const core =
    hours > 0 ? `${hours}:${pad2(minutes)}:${pad2(seconds)}` : `${pad2(minutes)}:${pad2(seconds)}`;
  return `${core}.${pad2(centis)}`;
}

export function getStopwatchElapsed(state: StopwatchState, nowMs: number): number {
  if (!state.running || state.startedAt === null) return Math.max(0, state.accumulatedMs);
  return Math.max(0, state.accumulatedMs + Math.max(0, nowMs - state.startedAt));
}

/** Words for a timer length, for example "5 min" or "1 min 30 sec". */
export function describeDuration(ms: number): string {
  const totalSeconds = Math.max(1, Math.round(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} hr`);
  if (minutes > 0) parts.push(`${minutes} min`);
  if (seconds > 0) parts.push(`${seconds} sec`);
  return parts.join(' ');
}

export function sortAlarms(alarms: Alarm[]): Alarm[] {
  return [...alarms].sort(
    (first, second) =>
      first.time.localeCompare(second.time) || first.createdAt.localeCompare(second.createdAt),
  );
}

const TIMER_ORDER: Record<TimerStatus, number> = { running: 0, paused: 1, done: 2 };

export function sortTimers(timers: TimerItem[]): TimerItem[] {
  return [...timers].sort(
    (first, second) =>
      TIMER_ORDER[first.status] - TIMER_ORDER[second.status] ||
      first.createdAt.localeCompare(second.createdAt),
  );
}
