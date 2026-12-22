import {
  computeNextOccurrence,
  createEmptyStopwatch,
  isValidTimeValue,
  MAX_ALARMS,
  MAX_LAPS,
  MAX_LABEL_LENGTH,
  MAX_TIMER_MS,
  MAX_TIMERS,
  normalizeDays,
  sortAlarms,
  type Alarm,
  type StopwatchState,
  type TimerItem,
  type TimerStatus,
} from './timeTools';

export const ALARMS_STORAGE_KEY = 'whether.clock.alarms.v1';
export const TIMERS_STORAGE_KEY = 'whether.clock.timers.v1';
export const STOPWATCH_STORAGE_KEY = 'whether.clock.stopwatch.v1';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cleanLabel(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value.trim().slice(0, MAX_LABEL_LENGTH) || fallback : fallback;
}

function readIso(value: unknown, fallback: string): string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

/** Reads an optional link id, for example a calendar event id. */
function readLinkId(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 80 ? value : null;
}

export interface LoadAlarmsResult {
  alarms: Alarm[];
  error: string | null;
}

function parseAlarm(value: unknown, nowMs: number, fallbackIso: string): Alarm | null {
  if (!isRecord(value)) return null;
  const { id, time, label, days, enabled, nextAt, snoozed, createdAt, updatedAt } = value;
  if (typeof id !== 'string' || id.length === 0 || id.length > 80) return null;
  if (!isValidTimeValue(time)) return null;
  const cleanDays = normalizeDays(days);
  if (!cleanDays) return null;
  if (typeof enabled !== 'boolean') return null;

  const created = readIso(createdAt, fallbackIso);
  const updated = readIso(updatedAt, created);
  const calendarEventId = readLinkId(value.calendarEventId);
  const rawNote = value.calendarLinkNote;
  const calendarLinkNote =
    typeof rawNote === 'string' && rawNote.trim() ? rawNote.trim().slice(0, 200) : null;
  const linkFields = {
    ...(calendarEventId ? { calendarEventId } : {}),
    ...(calendarLinkNote ? { calendarLinkNote } : {}),
  };

  if (!enabled) {
    return {
      id,
      time,
      label: cleanLabel(label, 'Alarm'),
      days: cleanDays,
      enabled: false,
      nextAt: null,
      snoozed: false,
      createdAt: created,
      updatedAt: updated,
      ...linkFields,
    };
  }

  const hasNextAt = typeof nextAt === 'number' && Number.isFinite(nextAt) && nextAt > 0;
  const resolvedNextAt = hasNextAt
    ? (nextAt as number)
    : computeNextOccurrence(time, cleanDays, nowMs);
  if (resolvedNextAt === null) return null;

  return {
    id,
    time,
    label: cleanLabel(label, 'Alarm'),
    days: cleanDays,
    enabled: true,
    nextAt: resolvedNextAt,
    snoozed: snoozed === true && hasNextAt,
    createdAt: created,
    updatedAt: updated,
    ...linkFields,
  };
}

export function loadAlarms(nowMs: number): LoadAlarmsResult {
  try {
    const raw = window.localStorage.getItem(ALARMS_STORAGE_KEY);
    if (!raw) return { alarms: [], error: null };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return {
        alarms: [],
        error: 'Saved alarms could not be read from this device. No alarms are shown.',
      };
    }
    const nowIso = new Date(nowMs).toISOString();
    const alarms: Alarm[] = [];
    const seenIds = new Set<string>();
    let skipped = 0;
    for (const item of parsed) {
      const alarm = parseAlarm(item, nowMs, nowIso);
      if (!alarm || seenIds.has(alarm.id)) {
        skipped += 1;
        continue;
      }
      seenIds.add(alarm.id);
      if (alarms.length < MAX_ALARMS) alarms.push(alarm);
    }
    return {
      alarms: sortAlarms(alarms),
      error:
        skipped > 0
          ? 'Some saved alarms could not be read and were skipped.'
          : null,
    };
  } catch {
    return {
      alarms: [],
      error: 'Saved alarms could not be read from this device. No alarms are shown.',
    };
  }
}

export function saveAlarms(alarms: Alarm[]): void {
  window.localStorage.setItem(ALARMS_STORAGE_KEY, JSON.stringify(alarms));
}

export interface LoadTimersResult {
  timers: TimerItem[];
  error: string | null;
}

const TIMER_STATUSES: TimerStatus[] = ['running', 'paused', 'done'];

function parseTimer(value: unknown, fallbackIso: string): TimerItem | null {
  if (!isRecord(value)) return null;
  const { id, label, durationMs, remainingMs, endsAt, status, createdAt, updatedAt } = value;
  if (typeof id !== 'string' || id.length === 0 || id.length > 80) return null;
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs)) return null;
  if (durationMs < 1000 || durationMs > MAX_TIMER_MS) return null;
  if (typeof status !== 'string' || !(TIMER_STATUSES as string[]).includes(status)) return null;
  const timerStatus = status as TimerStatus;

  const created = readIso(createdAt, fallbackIso);
  const updated = readIso(updatedAt, created);
  const cleanLabelValue = cleanLabel(label, 'Timer');
  const eventId = readLinkId(value.eventId);
  const linkedFields = eventId ? { eventId } : {};

  if (timerStatus === 'running') {
    if (typeof endsAt !== 'number' || !Number.isFinite(endsAt) || endsAt <= 0) return null;
    return {
      id,
      label: cleanLabelValue,
      durationMs,
      remainingMs: 0,
      endsAt,
      status: 'running',
      createdAt: created,
      updatedAt: updated,
      ...linkedFields,
    };
  }

  if (timerStatus === 'paused') {
    if (typeof remainingMs !== 'number' || !Number.isFinite(remainingMs)) return null;
    const remaining = Math.min(Math.max(0, Math.round(remainingMs)), MAX_TIMER_MS);
    if (remaining <= 0) {
      return {
        id,
        label: cleanLabelValue,
        durationMs,
        remainingMs: 0,
        endsAt: null,
        status: 'done',
        createdAt: created,
        updatedAt: updated,
        ...linkedFields,
      };
    }
    return {
      id,
      label: cleanLabelValue,
      durationMs,
      remainingMs: remaining,
      endsAt: null,
      status: 'paused',
      createdAt: created,
      updatedAt: updated,
      ...linkedFields,
    };
  }

  return {
    id,
    label: cleanLabelValue,
    durationMs,
    remainingMs: 0,
    endsAt: null,
    status: 'done',
    createdAt: created,
    updatedAt: updated,
    ...linkedFields,
  };
}

export function loadTimers(nowMs: number): LoadTimersResult {
  try {
    const raw = window.localStorage.getItem(TIMERS_STORAGE_KEY);
    if (!raw) return { timers: [], error: null };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return {
        timers: [],
        error: 'Saved timers could not be read from this device. No timers are shown.',
      };
    }
    const nowIso = new Date(nowMs).toISOString();
    const timers: TimerItem[] = [];
    const seenIds = new Set<string>();
    let skipped = 0;
    for (const item of parsed) {
      const timer = parseTimer(item, nowIso);
      if (!timer || seenIds.has(timer.id)) {
        skipped += 1;
        continue;
      }
      seenIds.add(timer.id);
      if (timers.length < MAX_TIMERS) timers.push(timer);
    }
    return {
      timers,
      error:
        skipped > 0
          ? 'Some saved timers could not be read and were skipped.'
          : null,
    };
  } catch {
    return {
      timers: [],
      error: 'Saved timers could not be read from this device. No timers are shown.',
    };
  }
}

export function saveTimers(timers: TimerItem[]): void {
  window.localStorage.setItem(TIMERS_STORAGE_KEY, JSON.stringify(timers));
}

export interface LoadStopwatchResult {
  stopwatch: StopwatchState;
  error: string | null;
}

function parseStopwatch(value: unknown): StopwatchState | null {
  if (!isRecord(value)) return null;
  const { running, startedAt, accumulatedMs, laps } = value;
  if (typeof running !== 'boolean') return null;
  if (typeof accumulatedMs !== 'number' || !Number.isFinite(accumulatedMs) || accumulatedMs < 0) {
    return null;
  }
  if (running) {
    if (typeof startedAt !== 'number' || !Number.isFinite(startedAt) || startedAt <= 0) {
      return null;
    }
  } else if (startedAt !== null && typeof startedAt !== 'number') {
    return null;
  }
  if (!Array.isArray(laps) || laps.length > MAX_LAPS) return null;

  const cleanLaps: number[] = [];
  let previous = 0;
  for (const lap of laps) {
    if (typeof lap !== 'number' || !Number.isFinite(lap) || lap < previous) return null;
    cleanLaps.push(lap);
    previous = lap;
  }

  return {
    running,
    startedAt: running ? (startedAt as number) : null,
    accumulatedMs: Math.round(accumulatedMs),
    laps: cleanLaps.map((lap) => Math.round(lap)),
  };
}

export function loadStopwatch(): LoadStopwatchResult {
  try {
    const raw = window.localStorage.getItem(STOPWATCH_STORAGE_KEY);
    if (!raw) return { stopwatch: createEmptyStopwatch(), error: null };
    const parsed: unknown = JSON.parse(raw);
    const stopwatch = parseStopwatch(parsed);
    if (stopwatch) return { stopwatch, error: null };
    return {
      stopwatch: createEmptyStopwatch(),
      error: 'Saved stopwatch data could not be read. The stopwatch started fresh.',
    };
  } catch {
    return {
      stopwatch: createEmptyStopwatch(),
      error: 'Saved stopwatch data could not be read. The stopwatch started fresh.',
    };
  }
}

export function saveStopwatch(stopwatch: StopwatchState): void {
  window.localStorage.setItem(STOPWATCH_STORAGE_KEY, JSON.stringify(stopwatch));
}
