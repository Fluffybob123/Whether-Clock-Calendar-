import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ALARM_GRACE_MS,
  MAX_ALARMS,
  MAX_LAPS,
  MAX_TIMERS,
  MAX_TIMER_MS,
  MINUTE_MS,
  SNOOZE_MS,
  TIMER_GRACE_MS,
  computeNextOccurrence,
  createEmptyStopwatch,
  createId,
  describeDuration,
  isValidTimeValue,
  normalizeDays,
  sanitizeLabel,
  getStopwatchElapsed,
  sortAlarms,
  wholeSeconds,
  type Alarm,
  type ClockRing,
  type StopwatchState,
  type TimerItem,
} from './timeTools';
import {
  loadAlarms,
  loadStopwatch,
  loadTimers,
  saveAlarms,
  saveStopwatch,
  saveTimers,
} from './timeToolsStorage';
import {
  syncNativeClockNotifications,
  type NativeTimerInput,
} from '../../lib/nativeNotifications';
import {
  askForNotifications,
  getNotificationState,
  notifyRing,
  refreshNotificationState,
  startRingTone,
  unlockRingAudio,
  type NotificationState,
} from './ringtone';
import { ClockRingOverlay } from './ClockRingOverlay';

const SAVE_ERROR =
  'Your clock tools could not be saved on this device. Check that site storage is not full or blocked, then try again.';

function toNativeTimer(timer: TimerItem): NativeTimerInput {
  return {
    id: timer.id,
    label: timer.label,
    endsAt: timer.status === 'running' ? timer.endsAt : null,
  };
}

export interface AlarmInput {
  time: string;
  label: string;
  days: number[];
}

export interface TimerInput {
  label: string;
  durationMs: number;
}

export interface ClockToolsContextValue {
  alarms: Alarm[];
  timers: TimerItem[];
  stopwatch: StopwatchState;
  storageError: string | null;
  dismissStorageError: () => void;
  addAlarm: (input: AlarmInput) => string | null;
  updateAlarm: (id: string, input: AlarmInput) => string | null;
  deleteAlarm: (id: string) => string | null;
  toggleAlarm: (id: string, enabled: boolean) => string | null;
  addTimer: (input: TimerInput) => string | null;
  toggleTimer: (id: string) => string | null;
  resetTimer: (id: string) => string | null;
  extendTimer: (id: string, ms?: number) => string | null;
  deleteTimer: (id: string) => string | null;
  stopwatchStart: () => string | null;
  stopwatchPause: () => string | null;
  stopwatchLap: () => string | null;
  stopwatchReset: () => string | null;
  notificationState: NotificationState;
  requestNotifications: () => void;
  /** Used by the calendar link sync to keep linked alarms and timers in step. */
  replaceAlarms: (next: Alarm[]) => string | null;
  replaceTimers: (next: TimerItem[]) => string | null;
}

const ClockToolsContext = createContext<ClockToolsContextValue | null>(null);

export function useClockTools(): ClockToolsContextValue {
  const value = useContext(ClockToolsContext);
  if (!value) throw new Error('useClockTools must be used inside ClockToolsProvider.');
  return value;
}

/**
 * Owns alarms, timers, and the stopwatch for the whole app. It runs above the
 * routes so an alarm or timer can ring from any page while Whether is open.
 */
export function ClockToolsProvider({ children }: { children: ReactNode }) {
  const [loaded] = useState(() => {
    const nowMs = Date.now();
    const alarmsResult = loadAlarms(nowMs);
    const timersResult = loadTimers(nowMs);
    const stopwatchResult = loadStopwatch();
    const errors = [alarmsResult.error, timersResult.error, stopwatchResult.error].filter(
      (message): message is string => message !== null,
    );
    return {
      alarms: alarmsResult.alarms,
      timers: timersResult.timers,
      stopwatch: stopwatchResult.stopwatch,
      error: errors.length > 0 ? errors.join(' ') : null,
    };
  });

  const [alarms, setAlarms] = useState<Alarm[]>(loaded.alarms);
  const [timers, setTimers] = useState<TimerItem[]>(loaded.timers);
  const [stopwatch, setStopwatch] = useState<StopwatchState>(loaded.stopwatch);
  const [storageError, setStorageError] = useState<string | null>(loaded.error);
  const [ringQueue, setRingQueue] = useState<ClockRing[]>([]);
  const [notificationState, setNotificationState] = useState<NotificationState>(() =>
    getNotificationState(),
  );

  const alarmsRef = useRef(alarms);
  const timersRef = useRef(timers);
  const stopwatchRef = useRef(stopwatch);
  const ringQueueRef = useRef(ringQueue);
  alarmsRef.current = alarms;
  timersRef.current = timers;
  stopwatchRef.current = stopwatch;
  ringQueueRef.current = ringQueue;

  function replaceQueue(next: ClockRing[]): void {
    ringQueueRef.current = next;
    setRingQueue(next);
  }

  function enqueueRing(item: ClockRing): void {
    const current = ringQueueRef.current;
    if (current.some((ring) => ring.id === item.id)) return;
    replaceQueue([...current, item]);
  }

  /** Saves a user change first. The screen changes only when the save works. */
  function commitAlarms(next: Alarm[]): string | null {
    try {
      saveAlarms(next);
    } catch {
      setStorageError(SAVE_ERROR);
      return SAVE_ERROR;
    }
    alarmsRef.current = next;
    setAlarms(next);
    setStorageError(null);
    return null;
  }

  function commitTimers(next: TimerItem[]): string | null {
    try {
      saveTimers(next);
    } catch {
      setStorageError(SAVE_ERROR);
      return SAVE_ERROR;
    }
    timersRef.current = next;
    setTimers(next);
    setStorageError(null);
    return null;
  }

  function commitStopwatch(next: StopwatchState): string | null {
    try {
      saveStopwatch(next);
    } catch {
      setStorageError(SAVE_ERROR);
      return SAVE_ERROR;
    }
    stopwatchRef.current = next;
    setStopwatch(next);
    setStorageError(null);
    return null;
  }

  /** Applies a change that came from time passing, even if storage fails. */
  function applyAlarms(next: Alarm[]): void {
    try {
      saveAlarms(next);
    } catch {
      setStorageError(SAVE_ERROR);
    }
    alarmsRef.current = next;
    setAlarms(next);
  }

  function applyTimers(next: TimerItem[]): void {
    try {
      saveTimers(next);
    } catch {
      setStorageError(SAVE_ERROR);
    }
    timersRef.current = next;
    setTimers(next);
  }

  function syncPhoneClockAlerts(): void {
    syncNativeClockNotifications(alarmsRef.current, timersRef.current.map(toNativeTimer));
  }

  const checkDueRef = useRef<() => void>(() => {});

  checkDueRef.current = () => {
    const nowMs = Date.now();
    const iso = new Date(nowMs).toISOString();

    let nextAlarms = alarmsRef.current;
    let alarmsChanged = false;
    for (const alarm of alarmsRef.current) {
      if (!alarm.enabled || alarm.nextAt === null || alarm.nextAt > nowMs) continue;
      const overdue = nowMs - alarm.nextAt;
      const shouldRing = overdue <= ALARM_GRACE_MS;
      let updated: Alarm;
      if (alarm.days.length > 0) {
        updated = {
          ...alarm,
          nextAt: computeNextOccurrence(alarm.time, alarm.days, nowMs),
          snoozed: false,
          updatedAt: iso,
        };
      } else {
        updated = {
          ...alarm,
          enabled: false,
          nextAt: null,
          snoozed: false,
          updatedAt: iso,
        };
      }
      nextAlarms = nextAlarms.map((item) => (item.id === alarm.id ? updated : item));
      alarmsChanged = true;
      if (shouldRing) {
        enqueueRing({
          kind: 'alarm',
          id: `${alarm.id}:${alarm.nextAt}`,
          alarmId: alarm.id,
          label: alarm.label,
          time: alarm.time,
          snoozed: alarm.snoozed,
        });
      }
    }
    if (alarmsChanged) applyAlarms(nextAlarms);

    let nextTimers = timersRef.current;
    let timersChanged = false;
    for (const timer of timersRef.current) {
      if (timer.status !== 'running' || timer.endsAt === null || timer.endsAt > nowMs) continue;
      const overdue = nowMs - timer.endsAt;
      const updated: TimerItem = {
        ...timer,
        status: 'done',
        remainingMs: 0,
        endsAt: null,
        updatedAt: iso,
      };
      nextTimers = nextTimers.map((item) => (item.id === timer.id ? updated : item));
      timersChanged = true;
      if (overdue <= TIMER_GRACE_MS) {
        enqueueRing({
          kind: 'timer',
          id: `${timer.id}:${timer.endsAt}`,
          timerId: timer.id,
          label: timer.label,
          durationMs: timer.durationMs,
        });
      }
    }
    if (timersChanged) applyTimers(nextTimers);
  };

  useEffect(() => {
    checkDueRef.current();
    void refreshNotificationState().then(setNotificationState);
    const tick = window.setInterval(() => checkDueRef.current(), 500);
    const handleVisible = () => {
      if (document.visibilityState !== 'visible') return;
      checkDueRef.current();
      void refreshNotificationState().then(setNotificationState);
      syncPhoneClockAlerts();
    };
    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', handleVisible);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', handleVisible);
    };
  }, []);

  // Keep the phone's scheduled alarm and timer alerts in step with the saved tools.
  useEffect(() => {
    syncNativeClockNotifications(alarms, timers.map(toNativeTimer));
  }, [alarms, timers]);

  useEffect(() => {
    const unlock = () => {
      unlockRingAudio();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const activeRing = ringQueue[0] ?? null;

  useEffect(() => {
    if (!activeRing) return;
    const stopSound = startRingTone(activeRing.kind);
    notifyRing(activeRing);
    return stopSound;
  }, [activeRing]);

  function addAlarm(input: AlarmInput): string | null {
    if (!isValidTimeValue(input.time)) return 'Enter a time for this alarm.';
    const days = normalizeDays(input.days);
    if (!days) return 'Pick valid repeat days, or leave all days off for a one-time alarm.';
    if (alarmsRef.current.length >= MAX_ALARMS) {
      return `You can save up to ${MAX_ALARMS} alarms. Delete one before you add another.`;
    }
    const nowMs = Date.now();
    const iso = new Date(nowMs).toISOString();
    const alarm: Alarm = {
      id: createId('alarm'),
      time: input.time,
      label: sanitizeLabel(input.label, 'Alarm'),
      days,
      enabled: true,
      nextAt: computeNextOccurrence(input.time, days, nowMs),
      snoozed: false,
      createdAt: iso,
      updatedAt: iso,
    };
    return commitAlarms(sortAlarms([...alarmsRef.current, alarm]));
  }

  function updateAlarm(id: string, input: AlarmInput): string | null {
    const existing = alarmsRef.current.find((alarm) => alarm.id === id);
    if (!existing) return 'This alarm is no longer in the list.';
    if (!isValidTimeValue(input.time)) return 'Enter a time for this alarm.';
    const days = normalizeDays(input.days);
    if (!days) return 'Pick valid repeat days, or leave all days off for a one-time alarm.';
    const nowMs = Date.now();
    const updated: Alarm = {
      ...existing,
      time: input.time,
      label: sanitizeLabel(input.label, 'Alarm'),
      days,
      nextAt: existing.enabled ? computeNextOccurrence(input.time, days, nowMs) : null,
      snoozed: false,
      calendarLinkNote: null,
      updatedAt: new Date(nowMs).toISOString(),
    };
    return commitAlarms(
      sortAlarms(alarmsRef.current.map((alarm) => (alarm.id === id ? updated : alarm))),
    );
  }

  function deleteAlarm(id: string): string | null {
    if (!alarmsRef.current.some((alarm) => alarm.id === id)) return null;
    replaceQueue(
      ringQueueRef.current.filter((ring) => !(ring.kind === 'alarm' && ring.alarmId === id)),
    );
    return commitAlarms(alarmsRef.current.filter((alarm) => alarm.id !== id));
  }

  function toggleAlarm(id: string, enabled: boolean): string | null {
    const existing = alarmsRef.current.find((alarm) => alarm.id === id);
    if (!existing) return 'This alarm is no longer in the list.';
    const nowMs = Date.now();
    const updated: Alarm = {
      ...existing,
      enabled,
      nextAt: enabled ? computeNextOccurrence(existing.time, existing.days, nowMs) : null,
      snoozed: false,
      updatedAt: new Date(nowMs).toISOString(),
    };
    return commitAlarms(alarmsRef.current.map((alarm) => (alarm.id === id ? updated : alarm)));
  }

  function addTimer(input: TimerInput): string | null {
    if (!Number.isFinite(input.durationMs) || input.durationMs < 1000) {
      return 'Enter a time of at least one second.';
    }
    if (input.durationMs > MAX_TIMER_MS) {
      return 'Timers can be up to 24 hours long.';
    }
    if (timersRef.current.length >= MAX_TIMERS) {
      return `You can run up to ${MAX_TIMERS} timers. Delete one before you add another.`;
    }
    const nowMs = Date.now();
    const iso = new Date(nowMs).toISOString();
    const durationMs = wholeSeconds(input.durationMs);
    const timer: TimerItem = {
      id: createId('timer'),
      label: sanitizeLabel(input.label, `${describeDuration(durationMs)} timer`),
      durationMs,
      remainingMs: 0,
      endsAt: nowMs + durationMs,
      status: 'running',
      createdAt: iso,
      updatedAt: iso,
    };
    return commitTimers([...timersRef.current, timer]);
  }

  function toggleTimer(id: string): string | null {
    const timer = timersRef.current.find((item) => item.id === id);
    if (!timer) return 'This timer is no longer in the list.';
    const nowMs = Date.now();
    const iso = new Date(nowMs).toISOString();

    if (timer.status === 'running') {
      if (timer.endsAt === null) return null;
      const remaining = Math.max(0, timer.endsAt - nowMs);
      if (remaining <= 0) return null;
      const updated: TimerItem = {
        ...timer,
        status: 'paused',
        remainingMs: remaining,
        endsAt: null,
        updatedAt: iso,
      };
      return commitTimers(timersRef.current.map((item) => (item.id === id ? updated : item)));
    }

    if (timer.status === 'paused') {
      if (timer.remainingMs <= 0) return null;
      const updated: TimerItem = {
        ...timer,
        status: 'running',
        remainingMs: 0,
        endsAt: nowMs + timer.remainingMs,
        updatedAt: iso,
      };
      return commitTimers(timersRef.current.map((item) => (item.id === id ? updated : item)));
    }

    // Done timers start again from their chosen length.
    const restarted: TimerItem = {
      ...timer,
      status: 'running',
      remainingMs: 0,
      endsAt: nowMs + timer.durationMs,
      updatedAt: iso,
    };
    return commitTimers(timersRef.current.map((item) => (item.id === id ? restarted : item)));
  }

  function resetTimer(id: string): string | null {
    const timer = timersRef.current.find((item) => item.id === id);
    if (!timer || timer.status === 'done') return null;
    const updated: TimerItem = {
      ...timer,
      status: 'paused',
      remainingMs: timer.durationMs,
      endsAt: null,
      updatedAt: new Date().toISOString(),
    };
    return commitTimers(timersRef.current.map((item) => (item.id === id ? updated : item)));
  }

  function extendTimer(id: string, ms = MINUTE_MS): string | null {
    const timer = timersRef.current.find((item) => item.id === id);
    if (!timer) return 'This timer is no longer in the list.';
    const nowMs = Date.now();
    const iso = new Date(nowMs).toISOString();
    let updated: TimerItem;
    if (timer.status === 'running') {
      updated = {
        ...timer,
        endsAt: (timer.endsAt ?? nowMs) + ms,
        updatedAt: iso,
      };
    } else if (timer.status === 'paused') {
      updated = {
        ...timer,
        remainingMs: timer.remainingMs + ms,
        updatedAt: iso,
      };
    } else {
      updated = {
        ...timer,
        status: 'running',
        remainingMs: 0,
        endsAt: nowMs + ms,
        updatedAt: iso,
      };
    }
    return commitTimers(timersRef.current.map((item) => (item.id === id ? updated : item)));
  }

  function deleteTimer(id: string): string | null {
    if (!timersRef.current.some((timer) => timer.id === id)) return null;
    replaceQueue(
      ringQueueRef.current.filter((ring) => !(ring.kind === 'timer' && ring.timerId === id)),
    );
    return commitTimers(timersRef.current.filter((timer) => timer.id !== id));
  }

  function stopwatchStart(): string | null {
    const current = stopwatchRef.current;
    if (current.running) return null;
    return commitStopwatch({ ...current, running: true, startedAt: Date.now() });
  }

  function stopwatchPause(): string | null {
    const current = stopwatchRef.current;
    if (!current.running || current.startedAt === null) return null;
    const nowMs = Date.now();
    return commitStopwatch({
      ...current,
      running: false,
      startedAt: null,
      accumulatedMs: current.accumulatedMs + Math.max(0, nowMs - current.startedAt),
    });
  }

  function stopwatchLap(): string | null {
    const current = stopwatchRef.current;
    if (!current.running) return null;
    const elapsed = getStopwatchElapsed(current, Date.now());
    const lastLap = current.laps[current.laps.length - 1] ?? 0;
    if (elapsed <= lastLap) return null;
    if (current.laps.length >= MAX_LAPS) return null;
    return commitStopwatch({ ...current, laps: [...current.laps, elapsed] });
  }

  function stopwatchReset(): string | null {
    const current = stopwatchRef.current;
    if (!current.running && current.accumulatedMs === 0 && current.laps.length === 0) return null;
    return commitStopwatch(createEmptyStopwatch());
  }

  function dismissRing(): void {
    replaceQueue(ringQueueRef.current.slice(1));
  }

  function snoozeRing(): void {
    const ring = ringQueueRef.current[0];
    if (!ring || ring.kind !== 'alarm') return;
    const nowMs = Date.now();
    const iso = new Date(nowMs).toISOString();
    applyAlarms(
      alarmsRef.current.map((alarm) =>
        alarm.id === ring.alarmId
          ? { ...alarm, enabled: true, nextAt: nowMs + SNOOZE_MS, snoozed: true, updatedAt: iso }
          : alarm,
      ),
    );
    replaceQueue(ringQueueRef.current.slice(1));
  }

  function extendFromRing(): void {
    const ring = ringQueueRef.current[0];
    if (!ring || ring.kind !== 'timer') return;
    const nowMs = Date.now();
    const iso = new Date(nowMs).toISOString();
    applyTimers(
      timersRef.current.map((timer) =>
        timer.id === ring.timerId
          ? {
              ...timer,
              status: 'running' as const,
              remainingMs: 0,
              endsAt: nowMs + MINUTE_MS,
              updatedAt: iso,
            }
          : timer,
      ),
    );
    replaceQueue(ringQueueRef.current.slice(1));
  }

  function requestNotifications(): void {
    void askForNotifications().then((state) => {
      setNotificationState(state);
      syncPhoneClockAlerts();
    });
  }

  const value: ClockToolsContextValue = {
    alarms,
    timers,
    stopwatch,
    storageError,
    dismissStorageError: () => setStorageError(null),
    addAlarm,
    updateAlarm,
    deleteAlarm,
    toggleAlarm,
    addTimer,
    toggleTimer,
    resetTimer,
    extendTimer,
    deleteTimer,
    stopwatchStart,
    stopwatchPause,
    stopwatchLap,
    stopwatchReset,
    notificationState,
    requestNotifications,
    replaceAlarms: (next) => commitAlarms(sortAlarms(next)),
    replaceTimers: (next) => commitTimers(next),
  };

  return (
    <ClockToolsContext.Provider value={value}>
      {children}
      {activeRing && (
        <ClockRingOverlay
          key={activeRing.id}
          ring={activeRing}
          queued={Math.max(0, ringQueue.length - 1)}
          onDismiss={dismissRing}
          onSnooze={snoozeRing}
          onAddMinute={extendFromRing}
        />
      )}
    </ClockToolsContext.Provider>
  );
}
