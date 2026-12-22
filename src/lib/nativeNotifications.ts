import { Capacitor } from '@capacitor/core';
import {
  LocalNotifications,
  type LocalNotificationSchema,
  type Schedule,
  type Weekday,
} from '@capacitor/local-notifications';
import {
  buildNotificationExtra,
  planNativeNotifications,
  reconcileNotifications,
  type NativeAlarmInput,
  type NativeNotificationKind,
  type NativeTaskInput,
  type NativeTimerInput,
  type PlannedNotification,
} from './nativeSchedule';

export type { NativeAlarmInput, NativeTaskInput, NativeTimerInput } from './nativeSchedule';

export type NativePermissionState = 'granted' | 'denied' | 'default';

let latestAlarms: NativeAlarmInput[] | null = null;
let latestTasks: NativeTaskInput[] | null = null;
let latestTimers: NativeTimerInput[] | null = null;
let syncQueue: Promise<void> = Promise.resolve();

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

function toPermissionState(display: string | undefined): NativePermissionState {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'default';
}

export async function getNativeNotificationState(): Promise<NativePermissionState> {
  try {
    const status = await LocalNotifications.checkPermissions();
    return toPermissionState(status.display);
  } catch {
    return 'default';
  }
}

export async function requestNativeNotifications(): Promise<NativePermissionState> {
  try {
    const status = await LocalNotifications.requestPermissions();
    return toPermissionState(status.display);
  } catch {
    return getNativeNotificationState();
  }
}

function toPluginNotification(item: PlannedNotification): LocalNotificationSchema {
  let schedule: Schedule;
  if (item.on) {
    schedule = {
      on:
        item.on.weekday === undefined
          ? { hour: item.on.hour, minute: item.on.minute }
          : { weekday: item.on.weekday as Weekday, hour: item.on.hour, minute: item.on.minute },
      allowWhileIdle: true,
    };
  } else {
    schedule = { at: new Date(item.at ?? item.nextAt), allowWhileIdle: true };
  }
  return {
    id: item.id,
    title: item.title,
    body: item.body,
    schedule,
    extra: buildNotificationExtra(item.kind, item.signature),
    autoCancel: true,
    // Whether shows its own ring or reminder while open. iOS hides the phone
    // alert then; Android shows it as a normal-priority notification.
    foreground: false,
  };
}

/**
 * Saves the wanted alarm and timer alerts and syncs the phone's pending
 * notifications. Syncs run in order, so an older change cannot overwrite a
 * newer one.
 */
export function syncNativeClockNotifications(
  alarms: NativeAlarmInput[],
  timers: NativeTimerInput[],
): void {
  if (!isNativeApp()) return;
  latestAlarms = alarms;
  latestTimers = timers;
  enqueueSync();
}

export function syncNativeTaskNotifications(tasks: NativeTaskInput[]): void {
  if (!isNativeApp()) return;
  latestTasks = tasks;
  enqueueSync();
}

function enqueueSync(): void {
  syncQueue = syncQueue.then(runSync).catch(() => {
    // Phone alerts are extra. In-app alerts still work if the phone refuses a change.
  });
}

async function runSync(): Promise<void> {
  if (!isNativeApp()) return;
  const alarms = latestAlarms;
  const tasks = latestTasks;
  const timers = latestTimers;
  if (alarms === null && tasks === null && timers === null) return;

  const planned = planNativeNotifications(
    Capacitor.getPlatform(),
    alarms ?? [],
    tasks ?? [],
    timers ?? [],
    Date.now(),
  );
  const pending = (await LocalNotifications.getPending()).notifications;
  const kinds: NativeNotificationKind[] = [];
  if (alarms !== null) kinds.push('alarm');
  if (tasks !== null) kinds.push('task');
  if (timers !== null) kinds.push('timer');

  const cancelIds: number[] = [];
  const toSchedule: LocalNotificationSchema[] = [];
  for (const kind of kinds) {
    const actions = reconcileNotifications(
      kind,
      planned.filter((item) => item.kind === kind),
      pending,
    );
    cancelIds.push(...actions.cancelIds);
    toSchedule.push(...actions.schedule.map(toPluginNotification));
  }

  if (cancelIds.length > 0) {
    await LocalNotifications.cancel({ notifications: cancelIds.map((id) => ({ id })) });
  }
  if (toSchedule.length > 0) {
    await LocalNotifications.schedule({ notifications: toSchedule });
  }
}
