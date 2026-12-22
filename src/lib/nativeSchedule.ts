/**
 * Pure planning for phone notifications. The phone wrapper turns these plans
 * into local notifications that fire while the app is closed. No browser or
 * Capacitor code lives here, so the rules can be checked on their own.
 */

export type NativeNotificationKind = 'alarm' | 'task' | 'timer';

export interface NativeAlarmInput {
  id: string;
  /** Local time in 24-hour HH:MM form. */
  time: string;
  label: string;
  /** Days of the week, 0 = Sunday to 6 = Saturday. Empty means a one-time alarm. */
  days: number[];
  enabled: boolean;
  /** Local timestamp of the next ring, or null when the alarm is off. */
  nextAt: number | null;
  snoozed: boolean;
}

export interface NativeTaskInput {
  id: string;
  title: string;
  dueTime: string;
  list: string;
  /** Local timestamp of the due date and time, or null if the date or time is not valid. */
  dueAtMs: number | null;
  remind: boolean;
  reminderSentAt: string | null;
  done: boolean;
}

export interface NativeTimerInput {
  id: string;
  label: string;
  /** Local timestamp when the timer ends, or null when the timer is not running. */
  endsAt: number | null;
}

export interface NativeRepeatSchedule {
  /** 1 = Sunday to 7 = Saturday. Leave out to repeat every day. */
  weekday?: number;
  hour: number;
  minute: number;
}

export interface PlannedNotification {
  id: number;
  kind: NativeNotificationKind;
  title: string;
  body: string;
  /** Local timestamp for a one-time alert. */
  at?: number;
  /** Repeat rule for an alarm that repeats. */
  on?: NativeRepeatSchedule;
  /** Local timestamp of the next alert, used to keep the soonest alerts on iPhone. */
  nextAt: number;
  /** Stored with the notification to tell when its details changed. */
  signature: string;
}

export interface NotificationExtra {
  whether: true;
  kind: NativeNotificationKind;
  sig: string;
}

export interface PendingNotification {
  id: number;
  extra?: unknown;
}

export interface NotificationPlanActions {
  cancelIds: number[];
  schedule: PlannedNotification[];
}

/** iPhone keeps the soonest 64 pending notifications and drops the rest. */
export const MAX_PENDING_NOTIFICATIONS = 60;

const MAX_ALARM_DAY = 6;
const MAX_NOTIFICATION_ID = 2_147_483_646;
const DAY_MS = 86_400_000;

interface DraftNotification extends Omit<PlannedNotification, 'id'> {
  key: string;
}

function hashKey(key: string): number {
  let hash = 2_166_136_261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return ((hash >>> 0) % MAX_NOTIFICATION_ID) + 1;
}

function parseTime(time: string): { hour: number; minute: number } | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/** Next local time for a daily (weekday null) or weekly repeat, strictly after nowMs. */
function nextRepeatMs(
  nowMs: number,
  weekday: number | null,
  hour: number,
  minute: number,
): number {
  const now = new Date(nowMs);
  for (let offset = 0; offset <= 8; offset += 1) {
    const candidate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offset,
      hour,
      minute,
      0,
      0,
    );
    if (candidate.getTime() <= nowMs) continue;
    if (weekday === null || candidate.getDay() === weekday) return candidate.getTime();
  }
  return nowMs + DAY_MS;
}

function makeDraft(
  key: string,
  kind: NativeNotificationKind,
  title: string,
  body: string,
  timing: { at?: number; on?: NativeRepeatSchedule },
  nextAt: number,
): DraftNotification {
  const signature = JSON.stringify([key, title, body, timing.at ?? null, timing.on ?? null]);
  return { key, kind, title, body, ...timing, nextAt, signature };
}

function planAlarms(alarms: NativeAlarmInput[], nowMs: number): DraftNotification[] {
  const drafts: DraftNotification[] = [];
  for (const alarm of alarms) {
    if (!alarm.enabled) continue;
    const parsed = parseTime(alarm.time);
    if (!parsed) continue;
    const label = alarm.label || 'Alarm';
    const title = `Alarm · ${alarm.time}`;
    const hasNext =
      alarm.nextAt !== null && Number.isFinite(alarm.nextAt) && alarm.nextAt > nowMs;
    const snoozeBody = `${label} · Snoozed`;

    if (alarm.days.length === 0) {
      if (hasNext) {
        drafts.push(
          makeDraft(
            `alarm:${alarm.id}:once`,
            'alarm',
            title,
            alarm.snoozed ? snoozeBody : label,
            { at: alarm.nextAt as number },
            alarm.nextAt as number,
          ),
        );
      }
      continue;
    }

    const days = [...new Set(alarm.days)]
      .filter((day) => Number.isInteger(day) && day >= 0 && day <= MAX_ALARM_DAY)
      .sort((first, second) => first - second);
    if (days.length === 7) {
      drafts.push(
        makeDraft(
          `alarm:${alarm.id}:daily`,
          'alarm',
          title,
          label,
          { on: { hour: parsed.hour, minute: parsed.minute } },
          nextRepeatMs(nowMs, null, parsed.hour, parsed.minute),
        ),
      );
    } else {
      for (const day of days) {
        drafts.push(
          makeDraft(
            `alarm:${alarm.id}:day:${day}`,
            'alarm',
            title,
            label,
            { on: { weekday: day + 1, hour: parsed.hour, minute: parsed.minute } },
            nextRepeatMs(nowMs, day, parsed.hour, parsed.minute),
          ),
        );
      }
    }

    // A snoozed repeating alarm keeps its weekly schedule and adds one alert at the snooze time.
    if (alarm.snoozed && hasNext) {
      drafts.push(
        makeDraft(
          `alarm:${alarm.id}:snooze`,
          'alarm',
          title,
          snoozeBody,
          { at: alarm.nextAt as number },
          alarm.nextAt as number,
        ),
      );
    }
  }
  return drafts;
}

function planTasks(tasks: NativeTaskInput[], nowMs: number): DraftNotification[] {
  const drafts: DraftNotification[] = [];
  for (const task of tasks) {
    if (task.done || !task.remind || task.reminderSentAt !== null) continue;
    if (task.dueAtMs === null || !Number.isFinite(task.dueAtMs) || task.dueAtMs <= nowMs) continue;
    drafts.push(
      makeDraft(
        `task:${task.id}:${task.dueAtMs}`,
        'task',
        'Task reminder',
        `${task.title} · Due ${task.dueTime} · ${task.list}`,
        { at: task.dueAtMs },
        task.dueAtMs,
      ),
    );
  }
  return drafts;
}

function planTimers(timers: NativeTimerInput[], nowMs: number): DraftNotification[] {
  const drafts: DraftNotification[] = [];
  for (const timer of timers) {
    if (timer.endsAt === null || !Number.isFinite(timer.endsAt) || timer.endsAt <= nowMs) continue;
    drafts.push(
      makeDraft(
        `timer:${timer.id}:${timer.endsAt}`,
        'timer',
        'Timer finished',
        timer.label || 'Timer',
        { at: timer.endsAt },
        timer.endsAt,
      ),
    );
  }
  return drafts;
}

function assignIds(drafts: DraftNotification[]): PlannedNotification[] {
  const used = new Set<number>();
  return drafts.map((draft) => {
    const { key, ...rest } = draft;
    let id = hashKey(key);
    let attempt = 1;
    while (used.has(id)) {
      id = hashKey(`${key}#${attempt}`);
      attempt += 1;
    }
    used.add(id);
    return { id, ...rest };
  });
}

/**
 * Builds the phone alerts for all enabled alarms, running timers, and open task
 * reminders. On iPhone, only the soonest MAX_PENDING_NOTIFICATIONS alerts are kept.
 */
export function planNativeNotifications(
  platform: string,
  alarms: NativeAlarmInput[],
  tasks: NativeTaskInput[],
  timers: NativeTimerInput[],
  nowMs: number,
): PlannedNotification[] {
  const planned = assignIds([
    ...planAlarms(alarms, nowMs),
    ...planTasks(tasks, nowMs),
    ...planTimers(timers, nowMs),
  ]);
  if (platform !== 'ios' || planned.length <= MAX_PENDING_NOTIFICATIONS) return planned;
  return planned
    .map((item, index) => ({ item, index }))
    .sort((first, second) => first.item.nextAt - second.item.nextAt || first.index - second.index)
    .slice(0, MAX_PENDING_NOTIFICATIONS)
    .sort((first, second) => first.index - second.index)
    .map(({ item }) => item);
}

export function buildNotificationExtra(
  kind: NativeNotificationKind,
  signature: string,
): NotificationExtra {
  return { whether: true, kind, sig: signature };
}

function readExtra(value: unknown): NotificationExtra | null {
  let candidate = value;
  if (typeof candidate === 'string') {
    try {
      candidate = JSON.parse(candidate);
    } catch {
      return null;
    }
  }
  if (typeof candidate !== 'object' || candidate === null) return null;
  const record = candidate as Record<string, unknown>;
  if (record.whether !== true || typeof record.sig !== 'string') return null;
  if (record.kind !== 'alarm' && record.kind !== 'task' && record.kind !== 'timer') return null;
  return { whether: true, kind: record.kind, sig: record.sig };
}

/**
 * Compares the wanted alerts for one kind with what the phone has pending.
 * Unchanged pending alerts are kept, stale ones are cancelled, and new or
 * changed ones are scheduled.
 */
export function reconcileNotifications(
  kind: NativeNotificationKind,
  desired: PlannedNotification[],
  pending: PendingNotification[],
): NotificationPlanActions {
  const desiredById = new Map(desired.map((item) => [item.id, item]));
  const kept = new Set<number>();
  const cancelIds: number[] = [];
  for (const item of pending) {
    const extra = readExtra(item.extra);
    if (!extra || extra.kind !== kind) continue;
    const wanted = desiredById.get(item.id);
    if (wanted && wanted.signature === extra.sig) kept.add(item.id);
    else cancelIds.push(item.id);
  }
  return {
    cancelIds,
    schedule: desired.filter((item) => !kept.has(item.id)),
  };
}
