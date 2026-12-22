/**
 * Pure rules for links between calendar events and alarms, tasks, and timers.
 *
 * - An event can carry one link: `link = { kind, id }`.
 * - The alarm, task, or timer carries `calendarEventId` back to the event.
 * - `reconcileLinks` keeps both sides in step. When both sides changed, the
 *   one with the newer `updatedAt` wins. Linked writes share the same
 *   `updatedAt`, so a stable pair causes no more writes.
 */
import type { CalendarEvent, RepeatRule } from '../calendar/types';
import { addDays, daysBetween, toLocalDateKey } from '../calendar/dateUtils';
import { getOccurrenceForDate } from '../calendar/recurrence';
import { createEventId } from '../calendar/useCalendarEvents';
import type { Alarm, TimerItem } from '../clock/timeTools';
import {
  MAX_ALARMS,
  MAX_TIMERS,
  MAX_TIMER_MS,
  computeNextOccurrence,
  createId,
  parseTimeValue,
  sanitizeLabel,
  wholeSeconds,
} from '../clock/timeTools';
import type { Task, TaskRepeat } from '../tasks/tasks';
import {
  DEFAULT_TASK_LIST,
  MAX_TASKS,
  MAX_TASK_NOTES_LENGTH,
  MAX_TASK_TITLE_LENGTH,
  createTaskId,
} from '../tasks/tasks';

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];
const EVENT_MINUTES = 30;
const SCAN_DAYS = 800;
/** The latest start time that still leaves room for a valid end time on the same day. */
const LATEST_START = '23:58';

export const LINK_MESSAGES = {
  missingEvent: 'This event no longer exists. Close the form and try again.',
  needsLocal: 'Alarms, reminders, and timers can link to events saved on this device. This event comes from another calendar.',
  allDay: 'Set a start time on this event to link an alarm or timer. A reminder works for all-day events.',
  alreadyLinked: 'This event already has a linked item. Remove its link first.',
  lateStart: 'Use a start time of 23:58 or earlier to link an alarm. An event at 23:59 has no room for an end time on the same day.',
  alarmRepeat:
    'Alarms can link only to events that do not repeat, or repeat daily, weekly, or on weekdays. Pick another repeat option.',
  alarmLimit: `You can save up to ${MAX_ALARMS} alarms. Delete one before you link another.`,
  taskLimit: `You can save up to ${MAX_TASKS} tasks. Delete one before you link another.`,
  timerLimit: `You can run up to ${MAX_TIMERS} timers. Delete one before you link another.`,
  alarmOff: 'Turn the alarm on to show it on the calendar.',
  alarmLate: 'Alarms at 23:59 cannot be shown on the calendar. Set the time to 23:58 or earlier.',
  taskDone: 'Done tasks do not show on the calendar.',
  taskLate: 'Tasks due at 23:59 cannot be shown on the calendar. Set the due time to 23:58 or earlier.',
  timerPast: 'This event has already started. Pick an event in the future to set a timer.',
  timerTooFar: 'Timers can run for up to 24 hours. Pick an event within the next 24 hours, or set an alarm instead.',
  eventPast: 'This event is in the past. Pick a future time to link an alarm.',
  missingAlarm: 'This alarm is no longer in the list.',
  missingTask: 'This task is no longer in the list.',
  missingTimer: 'This timer is no longer in the list.',
  alarmDeletedNote: 'The linked calendar event was deleted. The alarm was kept.',
  taskDeletedNote: 'The linked calendar event was deleted. The task was kept.',
} as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function addMinutes(time: string, minutes: number): string {
  const parsed = parseTimeValue(time);
  if (!parsed) return time;
  const total = Math.min(parsed.hours * 60 + parsed.minutes + minutes, 23 * 60 + 59);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

function minutesBetween(start: string, end: string): number {
  const first = parseTimeValue(start);
  const second = parseTimeValue(end);
  if (!first || !second) return EVENT_MINUTES;
  return second.hours * 60 + second.minutes - (first.hours * 60 + first.minutes);
}

/** Local timestamp for a date key and time, in the device time zone. */
export function localDateTimeMs(dateKey: string, time: string): number | null {
  const parts = dateKey.split('-').map(Number);
  const parsed = parseTimeValue(time);
  if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part)) || !parsed) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], parsed.hours, parsed.minutes, 0, 0).getTime();
}

function dateKeyOf(ms: number): string {
  return toLocalDateKey(new Date(ms));
}

/** Weekday of a date key with 0 = Sunday to 6 = Saturday, as alarm days use. */
function alarmWeekday(dateKey: string): number {
  const parts = dateKey.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2]).getDay();
}

function sameNumbers(first?: readonly number[], second?: readonly number[]): boolean {
  const a = [...(first ?? [])].sort((x, y) => x - y);
  const b = [...(second ?? [])].sort((x, y) => x - y);
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function withoutLink(event: CalendarEvent): CalendarEvent {
  const next = { ...event };
  delete next.link;
  return next;
}

/* ---------- Schedule mapping ---------- */

export function alarmRepeat(days: readonly number[]): { repeat: RepeatRule; repeatDays?: number[] } {
  const set = [...days].sort((x, y) => x - y);
  if (set.length === 0) return { repeat: 'none' };
  if (set.length === 7) return { repeat: 'daily' };
  if (set.length === 5 && WEEKDAYS.every((day) => set.includes(day))) return { repeat: 'weekdays' };
  return { repeat: 'weekly', repeatDays: set };
}

export function eventAlarmDays(event: CalendarEvent): number[] {
  switch (event.repeat) {
    case 'daily':
      return [...ALL_DAYS];
    case 'weekdays':
      return [...WEEKDAYS];
    case 'weekly':
      return event.repeatDays && event.repeatDays.length > 0
        ? [...event.repeatDays].sort((x, y) => x - y)
        : [alarmWeekday(event.date)];
    case 'none':
    case 'monthly':
    case 'yearly':
      return [];
  }
}

function eventRepeatToTask(repeat: RepeatRule): TaskRepeat {
  return repeat === 'yearly' ? 'none' : repeat;
}

export interface EventStart {
  dateKey: string;
  time: string;
  ms: number;
}

/** The next time this event starts after nowMs, or null when none is found. */
export function nextEventStart(event: CalendarEvent, nowMs: number): EventStart | null {
  const time = event.allDay ? '09:00' : event.startTime;
  const todayKey = dateKeyOf(nowMs);
  for (let offset = 0; offset <= SCAN_DAYS; offset += 1) {
    const key = addDays(todayKey, offset);
    const occurrence = getOccurrenceForDate(event, key);
    if (!occurrence || !occurrence.isFirstDay) continue;
    const ms = localDateTimeMs(key, time);
    if (ms === null) return null;
    if (ms > nowMs) return { dateKey: key, time, ms };
  }
  return null;
}

/** What the calendar should show for an alarm. dateKey is null while snoozed or off. */
export function scheduleFromAlarm(alarm: Alarm): {
  time: string;
  repeat: RepeatRule;
  repeatDays?: number[];
  dateKey: string | null;
} {
  const { repeat, repeatDays } = alarmRepeat(alarm.days);
  const dateKey =
    alarm.enabled && alarm.nextAt !== null && !alarm.snoozed ? dateKeyOf(alarm.nextAt) : null;
  return { time: alarm.time, repeat, ...(repeatDays ? { repeatDays } : {}), dateKey };
}

/* ---------- Builders for new links ---------- */

export function buildAlarmForEvent(
  event: CalendarEvent,
  nowMs: number,
): { value: Alarm | null; error: string | null } {
  if (event.allDay) return { value: null, error: LINK_MESSAGES.allDay };
  if (event.repeat === 'monthly' || event.repeat === 'yearly') {
    return { value: null, error: LINK_MESSAGES.alarmRepeat };
  }
  if (event.startTime > LATEST_START) return { value: null, error: LINK_MESSAGES.lateStart };
  const days = eventAlarmDays(event);
  const nextAt =
    days.length > 0
      ? computeNextOccurrence(event.startTime, days, nowMs)
      : (nextEventStart(event, nowMs)?.ms ?? null);
  if (nextAt === null) return { value: null, error: LINK_MESSAGES.eventPast };
  const alarm: Alarm = {
    id: createId('alarm'),
    time: event.startTime,
    label: sanitizeLabel(event.title, 'Alarm'),
    days,
    enabled: true,
    nextAt,
    snoozed: false,
    calendarEventId: event.id,
    createdAt: event.updatedAt,
    updatedAt: event.updatedAt,
  };
  return { value: alarm, error: null };
}

export function buildTaskForEvent(event: CalendarEvent): { value: Task | null; error: string | null } {
  const timestamp = event.updatedAt;
  const task: Task = {
    id: createTaskId(),
    title: event.title.trim().slice(0, MAX_TASK_TITLE_LENGTH) || 'Event reminder',
    notes: event.notes.slice(0, MAX_TASK_NOTES_LENGTH),
    dueDate: event.date,
    dueTime: event.allDay ? '09:00' : event.startTime,
    priority: 'medium',
    list: DEFAULT_TASK_LIST,
    repeat: eventRepeatToTask(event.repeat),
    remind: true,
    reminderSentAt: null,
    done: false,
    completedAt: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    calendarEventId: event.id,
  };
  return { value: task, error: null };
}

export function buildTimerForEvent(
  event: CalendarEvent,
  nowMs: number,
): { value: TimerItem | null; error: string | null } {
  if (event.allDay) return { value: null, error: LINK_MESSAGES.allDay };
  // A repeating event counts down to its next start, not to its first date.
  const next = nextEventStart(event, nowMs);
  const durationMs = next ? next.ms - nowMs : -1;
  if (!next || durationMs < 1000) {
    return { value: null, error: LINK_MESSAGES.timerPast };
  }
  if (durationMs > MAX_TIMER_MS) return { value: null, error: LINK_MESSAGES.timerTooFar };
  const timer: TimerItem = {
    id: createId('timer'),
    label: sanitizeLabel(event.title, 'Event timer'),
    durationMs: wholeSeconds(durationMs),
    remainingMs: 0,
    endsAt: next.ms,
    status: 'running',
    createdAt: event.updatedAt,
    updatedAt: event.updatedAt,
    eventId: event.id,
  };
  return { value: timer, error: null };
}

/** The calendar event for an enabled alarm, or null when the alarm is off or too late. */
export function buildEventForAlarm(alarm: Alarm): CalendarEvent | null {
  if (!alarm.enabled || alarm.nextAt === null) return null;
  if (alarm.time > LATEST_START) return null;
  const { repeat, repeatDays } = alarmRepeat(alarm.days);
  const date = dateKeyOf(alarm.nextAt);
  const event: CalendarEvent = {
    id: createEventId(),
    title: alarm.label,
    date,
    endDate: date,
    startTime: alarm.time,
    endTime: addMinutes(alarm.time, EVENT_MINUTES),
    allDay: false,
    repeat,
    ...(repeat === 'weekly' && repeatDays ? { repeatDays } : {}),
    reminders: [],
    notes: '',
    source: 'local',
    syncState: 'pending',
    link: { kind: 'alarm', id: alarm.id },
    createdAt: alarm.updatedAt,
    updatedAt: alarm.updatedAt,
  };
  return event;
}

/** The calendar event for a tasks "Show on calendar", or null when the due time is too late. */
export function buildEventForTask(task: Task): CalendarEvent | null {
  if (task.dueTime > LATEST_START) return null;
  const event: CalendarEvent = {
    id: createEventId(),
    title: task.title.slice(0, MAX_TASK_TITLE_LENGTH),
    date: task.dueDate,
    endDate: task.dueDate,
    startTime: task.dueTime,
    endTime: addMinutes(task.dueTime, EVENT_MINUTES),
    allDay: false,
    repeat: task.repeat,
    reminders: task.remind ? [0] : [],
    notes: task.notes,
    source: 'local',
    syncState: 'pending',
    link: { kind: 'task', id: task.id },
    createdAt: task.updatedAt,
    updatedAt: task.updatedAt,
  };
  return event;
}

/* ---------- Field mapping, alarm <-> event ---------- */

type AlarmFields = Pick<Alarm, 'time' | 'label' | 'days' | 'enabled' | 'nextAt' | 'snoozed'>;

function alarmFieldsFromEvent(event: CalendarEvent, existing: Alarm, nowMs: number): AlarmFields {
  const time = event.allDay || event.startTime > LATEST_START ? existing.time : event.startTime;
  const label = sanitizeLabel(event.title, 'Alarm');
  const days = eventAlarmDays(event);
  if (!existing.enabled) {
    // Editing the event never turns an alarm the user switched off back on.
    return { time, label, days, enabled: false, nextAt: null, snoozed: false };
  }
  if (days.length > 0) {
    return {
      time,
      label,
      days,
      enabled: true,
      nextAt: computeNextOccurrence(time, days, nowMs),
      snoozed: false,
    };
  }
  const next = nextEventStart(event, nowMs);
  if (next) return { time, label, days: [], enabled: true, nextAt: next.ms, snoozed: false };
  // A one-time event in the past keeps its alarm, but the alarm is off.
  return { time, label, days: [], enabled: false, nextAt: null, snoozed: false };
}

function sameAlarmFields(first: Alarm, second: Alarm): boolean {
  return (
    first.time === second.time &&
    first.label === second.label &&
    sameNumbers(first.days, second.days) &&
    first.enabled === second.enabled &&
    first.nextAt === second.nextAt &&
    first.snoozed === second.snoozed
  );
}

function alarmEventMismatch(alarm: Alarm, event: CalendarEvent): boolean {
  if (event.title !== alarm.label) return true;
  if (!event.allDay && alarm.time <= LATEST_START && event.startTime !== alarm.time) return true;
  const schedule = scheduleFromAlarm(alarm);
  if (event.repeat !== schedule.repeat) return true;
  if (schedule.repeat === 'weekly' && !sameNumbers(event.repeatDays, schedule.repeatDays)) {
    return true;
  }
  if (schedule.dateKey !== null && event.date !== schedule.dateKey) return true;
  return false;
}

function eventFromAlarm(alarm: Alarm, event: CalendarEvent): CalendarEvent {
  const schedule = scheduleFromAlarm(alarm);
  let date = event.date;
  let endDate = event.endDate;
  if (schedule.dateKey !== null && schedule.dateKey !== event.date) {
    const span = Math.max(0, daysBetween(event.date, event.endDate));
    date = schedule.dateKey;
    endDate = addDays(date, span);
  }
  let startTime = event.startTime;
  let endTime = event.endTime;
  if (
    !event.allDay &&
    alarm.time <= LATEST_START &&
    (startTime !== alarm.time || endTime <= alarm.time)
  ) {
    const keep = Math.max(15, minutesBetween(startTime, endTime));
    startTime = alarm.time;
    endTime = addMinutes(alarm.time, keep);
  }
  const { repeat, repeatDays } = schedule;
  return {
    ...event,
    title: alarm.label,
    date,
    endDate,
    startTime,
    endTime,
    repeat,
    repeatDays: repeat === 'weekly' ? repeatDays : undefined,
    updatedAt: alarm.updatedAt,
  };
}

/* ---------- Field mapping, task <-> event ---------- */

function taskEventReminders(task: Task, event: CalendarEvent): number[] {
  if ((event.reminders.length > 0) === task.remind) return event.reminders;
  return task.remind ? [0] : [];
}

function taskEventRepeat(task: Task, event: CalendarEvent): RepeatRule {
  // Tasks have no yearly repeat. Keep a linked event's yearly rule while it has no task repeat.
  if (task.repeat === 'none' && event.repeat === 'yearly') return 'yearly';
  return task.repeat;
}

function eventFromTask(task: Task, event: CalendarEvent): CalendarEvent {
  const next: CalendarEvent = {
    ...event,
    title: task.title.slice(0, MAX_TASK_TITLE_LENGTH),
    notes: task.notes.slice(0, MAX_TASK_NOTES_LENGTH),
    date: task.dueDate,
    endDate: task.dueDate,
    repeat: taskEventRepeat(task, event),
    repeatDays: undefined,
    reminders: taskEventReminders(task, event),
    updatedAt: task.updatedAt,
  };
  if (event.allDay || task.dueTime > LATEST_START) return next;
  const timeChanged = event.startTime !== task.dueTime;
  const keep = timeChanged || event.endTime <= task.dueTime ? EVENT_MINUTES : minutesBetween(event.startTime, event.endTime);
  return {
    ...next,
    startTime: task.dueTime,
    endTime: addMinutes(task.dueTime, keep),
  };
}

function taskFromEvent(event: CalendarEvent, task: Task): Task {
  const dueTime = event.allDay ? '09:00' : event.startTime;
  const timingChanged = task.dueDate !== event.date || task.dueTime !== dueTime;
  return {
    ...task,
    title: event.title.trim().slice(0, MAX_TASK_TITLE_LENGTH) || task.title,
    notes: event.notes.slice(0, MAX_TASK_NOTES_LENGTH),
    dueDate: event.date,
    dueTime,
    repeat: eventRepeatToTask(event.repeat),
    remind: event.reminders.length > 0,
    reminderSentAt: timingChanged ? null : task.reminderSentAt,
    updatedAt: event.updatedAt,
  };
}

function taskEventMismatch(task: Task, event: CalendarEvent): boolean {
  if (event.title.slice(0, MAX_TASK_TITLE_LENGTH) !== task.title.slice(0, MAX_TASK_TITLE_LENGTH)) {
    return true;
  }
  if (event.notes.slice(0, MAX_TASK_NOTES_LENGTH) !== task.notes.slice(0, MAX_TASK_NOTES_LENGTH)) {
    return true;
  }
  if (event.date !== task.dueDate) return true;
  if (!event.allDay && task.dueTime <= LATEST_START && event.startTime !== task.dueTime) return true;
  const yearlyWithNone = event.repeat === 'yearly' && task.repeat === 'none';
  if (!yearlyWithNone && event.repeat !== task.repeat) return true;
  if ((event.reminders.length > 0) !== task.remind) return true;
  return false;
}

function sameTaskFields(first: Task, second: Task): boolean {
  return (
    first.title === second.title &&
    first.notes === second.notes &&
    first.dueDate === second.dueDate &&
    first.dueTime === second.dueTime &&
    first.repeat === second.repeat &&
    first.remind === second.remind &&
    first.reminderSentAt === second.reminderSentAt &&
    first.done === second.done
  );
}

function sameEvent(first: CalendarEvent, second: CalendarEvent): boolean {
  return (
    first.title === second.title &&
    first.date === second.date &&
    first.endDate === second.endDate &&
    first.startTime === second.startTime &&
    first.endTime === second.endTime &&
    first.allDay === second.allDay &&
    first.repeat === second.repeat &&
    sameNumbers(first.repeatDays, second.repeatDays) &&
    sameNumbers(first.reminders, second.reminders) &&
    first.notes === second.notes &&
    first.updatedAt === second.updatedAt &&
    first.link?.kind === second.link?.kind &&
    first.link?.id === second.link?.id
  );
}

/* ---------- Reconcile ---------- */

export interface LinkState {
  events: CalendarEvent[];
  alarms: Alarm[];
  tasks: Task[];
  timers: TimerItem[];
  nowMs: number;
}

export interface LinkResult {
  events: CalendarEvent[];
  alarms: Alarm[];
  tasks: Task[];
  timers: TimerItem[];
  eventsChanged: boolean;
  alarmsChanged: boolean;
  tasksChanged: boolean;
  timersChanged: boolean;
}

/** Brings linked events, alarms, tasks, and timers into step. Safe to call on every change. */
export function reconcileLinks(state: LinkState): LinkResult {
  const { nowMs } = state;
  const nowIso = new Date(nowMs).toISOString();
  const events = new Map(state.events.map((event) => [event.id, event]));
  const alarms = new Map(state.alarms.map((alarm) => [alarm.id, alarm]));
  const tasks = new Map(state.tasks.map((task) => [task.id, task]));
  const timers = new Map(state.timers.map((timer) => [timer.id, timer]));
  let eventsChanged = false;
  let alarmsChanged = false;
  let tasksChanged = false;
  let timersChanged = false;

  // 1. An event whose alarm or task is gone is removed. A repeating task hands
  //    its link to the next task, and the event follows the new task.
  const removeEvents = new Set<string>();
  for (const event of [...events.values()]) {
    const link = event.link;
    if (!link) continue;
    if (link.kind === 'alarm') {
      const alarm = alarms.get(link.id);
      if (!alarm) {
        removeEvents.add(event.id);
      } else if (alarm.calendarEventId !== event.id) {
        events.set(event.id, withoutLink(event));
        eventsChanged = true;
      }
    } else if (link.kind === 'task') {
      const task = tasks.get(link.id);
      if (!task) {
        removeEvents.add(event.id);
        continue;
      }
      if (task.calendarEventId !== event.id) {
        const nextTask = [...tasks.values()].find(
          (item) => item.calendarEventId === event.id && !item.done,
        );
        if (nextTask) {
          events.set(event.id, { ...event, link: { kind: 'task', id: nextTask.id } });
          eventsChanged = true;
        } else if (task.done) {
          removeEvents.add(event.id);
        } else {
          events.set(event.id, withoutLink(event));
          eventsChanged = true;
        }
      }
    } else {
      const timer = timers.get(link.id);
      if (!timer || timer.status === 'done' || timer.eventId !== event.id) {
        events.set(event.id, withoutLink(event));
        eventsChanged = true;
      }
    }
  }

  for (const eventId of removeEvents) {
    if (events.delete(eventId)) eventsChanged = true;
  }

  // 2. If the linked event was deleted, keep the alarm or task and remove the link, with a note.
  for (const alarm of [...alarms.values()]) {
    const eventId = alarm.calendarEventId;
    if (!eventId) continue;
    const event = events.get(eventId);
    if (!event) {
      alarms.set(alarm.id, {
        ...alarm,
        calendarEventId: null,
        calendarLinkNote: LINK_MESSAGES.alarmDeletedNote,
        updatedAt: nowIso,
      });
      alarmsChanged = true;
    } else if (event.link?.kind === 'alarm' && event.link.id === alarm.id) {
      // Still linked; step 3 keeps the fields in step.
    } else {
      alarms.set(alarm.id, { ...alarm, calendarEventId: null });
      alarmsChanged = true;
    }
  }

  for (const task of [...tasks.values()]) {
    const eventId = task.calendarEventId;
    if (!eventId) continue;
    const event = events.get(eventId);
    if (!event) {
      tasks.set(task.id, {
        ...task,
        calendarEventId: null,
        ...(task.done ? {} : { calendarLinkNote: LINK_MESSAGES.taskDeletedNote }),
        updatedAt: nowIso,
      });
      tasksChanged = true;
    } else if (event.link?.kind === 'task' && event.link.id === task.id) {
      // Still linked; step 3 keeps the fields in step.
    } else {
      tasks.set(task.id, { ...task, calendarEventId: null });
      tasksChanged = true;
    }
  }

  for (const timer of [...timers.values()]) {
    const eventId = timer.eventId;
    if (!eventId) continue;
    const event = events.get(eventId);
    if (!event || !(event.link?.kind === 'timer' && event.link.id === timer.id)) {
      timers.set(timer.id, { ...timer, eventId: null });
      timersChanged = true;
    }
  }

  // 3. Keep linked pairs in step. The newer side wins; ties follow the alarm or task.
  for (const event of [...events.values()]) {
    if (removeEvents.has(event.id)) continue;
    const link = event.link;
    if (!link) continue;

    if (link.kind === 'alarm') {
      const alarm = alarms.get(link.id);
      if (!alarm || alarm.calendarEventId !== event.id) continue;
      if (alarm.updatedAt > event.updatedAt) {
        const nextEvent = eventFromAlarm(alarm, event);
        if (!sameEvent(event, nextEvent)) {
          events.set(event.id, nextEvent);
          eventsChanged = true;
        }
      } else if (event.updatedAt > alarm.updatedAt) {
        const fields = alarmFieldsFromEvent(event, alarm, nowMs);
        const nextAlarm: Alarm = { ...alarm, ...fields, updatedAt: event.updatedAt };
        if (nextAlarm.updatedAt !== alarm.updatedAt || !sameAlarmFields(alarm, nextAlarm)) {
          alarms.set(alarm.id, nextAlarm);
          alarmsChanged = true;
        }
      } else if (alarmEventMismatch(alarm, event)) {
        const nextEvent = eventFromAlarm(alarm, event);
        if (!sameEvent(event, nextEvent)) {
          events.set(event.id, nextEvent);
          eventsChanged = true;
        }
      }
    } else if (link.kind === 'task') {
      const task = tasks.get(link.id);
      if (!task || task.calendarEventId !== event.id) continue;
      if (task.updatedAt > event.updatedAt) {
        const nextEvent = eventFromTask(task, event);
        if (!sameEvent(event, nextEvent)) {
          events.set(event.id, nextEvent);
          eventsChanged = true;
        }
      } else if (event.updatedAt > task.updatedAt) {
        const nextTask = taskFromEvent(event, task);
        if (nextTask.updatedAt !== task.updatedAt || !sameTaskFields(task, nextTask)) {
          tasks.set(task.id, nextTask);
          tasksChanged = true;
        }
      } else if (taskEventMismatch(task, event)) {
        const nextEvent = eventFromTask(task, event);
        if (!sameEvent(event, nextEvent)) {
          events.set(event.id, nextEvent);
          eventsChanged = true;
        }
      }
    } else {
      const timer = timers.get(link.id);
      if (!timer || timer.eventId !== event.id || timer.status !== 'running') continue;
      if (event.updatedAt > timer.updatedAt) {
        const next = nextEventStart(event, nowMs);
        const durationMs = next ? next.ms - nowMs : -1;
        if (next && durationMs >= 1000 && durationMs <= MAX_TIMER_MS) {
          const rounded = wholeSeconds(durationMs);
          const nextTimer: TimerItem = {
            ...timer,
            label: sanitizeLabel(event.title, timer.label),
            durationMs: rounded,
            endsAt: next.ms,
            updatedAt: event.updatedAt,
          };
          if (
            timer.endsAt !== nextTimer.endsAt ||
            timer.durationMs !== nextTimer.durationMs ||
            timer.label !== nextTimer.label ||
            timer.updatedAt !== nextTimer.updatedAt
          ) {
            timers.set(timer.id, nextTimer);
            timersChanged = true;
          }
        } else {
          // The new time cannot be a timer target. Keep the timer and remove the link.
          events.set(event.id, withoutLink(event));
          timers.set(timer.id, { ...timer, eventId: null });
          eventsChanged = true;
          timersChanged = true;
        }
      }
    }
  }

  return {
    events: eventsChanged ? [...events.values()] : state.events,
    alarms: alarmsChanged ? [...alarms.values()] : state.alarms,
    tasks: tasksChanged ? [...tasks.values()] : state.tasks,
    timers: timersChanged ? [...timers.values()] : state.timers,
    eventsChanged,
    alarmsChanged,
    tasksChanged,
    timersChanged,
  };
}
