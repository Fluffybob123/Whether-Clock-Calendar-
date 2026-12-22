import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { BellRing } from 'lucide-react';
import {
  askForNotifications,
  getNotificationState,
  refreshNotificationState,
  type NotificationState,
} from '../../lib/notifications';
import {
  syncNativeTaskNotifications,
  type NativeTaskInput,
} from '../../lib/nativeNotifications';
import { notifyTaskReminder } from './taskReminders';
import {
  MAX_TASKS,
  TASK_REMINDER_GRACE_MS,
  TASK_UNDO_MS,
  collectTaskLists,
  createTaskId,
  getNextRepeatDue,
  getTaskDueMs,
  normalizeTaskInput,
  sortTasks,
  type Task,
  type TaskInput,
} from './tasks';
import { loadTasks, saveTasks, type LoadTasksResult } from './tasksStorage';

interface TaskReminder {
  taskId: string;
  title: string;
  dueTime: string;
  list: string;
}

interface TasksContextValue {
  tasks: Task[];
  lists: string[];
  storageError: string | null;
  dismissStorageError: () => void;
  addTask: (input: TaskInput) => string | null;
  updateTask: (id: string, input: TaskInput) => string | null;
  deleteTask: (id: string) => string | null;
  markTaskDone: (id: string) => string | null;
  undoDelete: () => string | null;
  lastDeleted: Task | null;
  notificationState: NotificationState;
  requestNotifications: () => void;
  /** Used by the calendar link sync to keep linked tasks in step. */
  replaceTasks: (next: Task[]) => string | null;
}

const SAVE_ERROR =
  'Your tasks could not be saved on this device. Check that site storage is not full or blocked, then try again.';

const REMINDER_TICK_MS = 1000;

const TasksContext = createContext<TasksContextValue | null>(null);

function toNativeTask(task: Task): NativeTaskInput {
  return {
    id: task.id,
    title: task.title,
    dueTime: task.dueTime,
    list: task.list,
    dueAtMs: getTaskDueMs(task.dueDate, task.dueTime),
    remind: task.remind,
    reminderSentAt: task.reminderSentAt,
    done: task.done,
  };
}

export function TasksProvider({ children }: { children: ReactNode }) {
  const [loaded] = useState<LoadTasksResult>(() => loadTasks());
  const [tasks, setTasks] = useState<Task[]>(loaded.tasks);
  const [storageError, setStorageError] = useState<string | null>(loaded.error);
  const [lastDeleted, setLastDeleted] = useState<Task | null>(null);
  const [reminders, setReminders] = useState<TaskReminder[]>([]);
  const [reminderError, setReminderError] = useState<{ taskId: string; message: string } | null>(
    null,
  );
  const [notificationState, setNotificationState] = useState<NotificationState>(() =>
    getNotificationState(),
  );

  const tasksRef = useRef(tasks);
  const remindersRef = useRef(reminders);

  /** Saves a user change first. The screen changes only when the device kept it. */
  const commitTasks = useCallback((next: Task[]): string | null => {
    const sorted = sortTasks(next);
    try {
      saveTasks(sorted);
    } catch {
      setStorageError(SAVE_ERROR);
      return SAVE_ERROR;
    }
    tasksRef.current = sorted;
    setTasks(sorted);
    setStorageError(null);
    return null;
  }, []);

  /** Saves an automatic change. The screen still updates when saving fails. */
  const applyTasks = useCallback((next: Task[]): void => {
    const sorted = sortTasks(next);
    try {
      saveTasks(sorted);
    } catch {
      setStorageError(SAVE_ERROR);
    }
    tasksRef.current = sorted;
    setTasks(sorted);
  }, []);

  const replaceReminders = useCallback((next: TaskReminder[]): void => {
    remindersRef.current = next;
    setReminders(next);
  }, []);

  const removeReminder = useCallback(
    (taskId: string): void => {
      const current = remindersRef.current;
      if (!current.some((reminder) => reminder.taskId === taskId)) return;
      replaceReminders(current.filter((reminder) => reminder.taskId !== taskId));
    },
    [replaceReminders],
  );

  const syncNativeTasks = useCallback((): void => {
    syncNativeTaskNotifications(tasksRef.current.map(toNativeTask));
  }, []);

  useEffect(() => {
    if (!lastDeleted) return;
    const timeout = window.setTimeout(() => setLastDeleted(null), TASK_UNDO_MS);
    return () => window.clearTimeout(timeout);
  }, [lastDeleted]);

  const checkDue = useCallback((): void => {
    const nowMs = Date.now();
    const iso = new Date(nowMs).toISOString();
    const currentTasks = tasksRef.current;
    let nextTasks = currentTasks;
    let tasksChanged = false;
    const newReminders: TaskReminder[] = [];

    for (const task of currentTasks) {
      if (task.done || !task.remind || task.reminderSentAt !== null) continue;
      const dueMs = getTaskDueMs(task.dueDate, task.dueTime);
      if (dueMs === null || nowMs < dueMs) continue;
      const withinGrace = nowMs - dueMs <= TASK_REMINDER_GRACE_MS;
      nextTasks = nextTasks.map((item) =>
        item.id === task.id ? { ...item, reminderSentAt: iso } : item,
      );
      tasksChanged = true;
      if (
        withinGrace &&
        !remindersRef.current.some((reminder) => reminder.taskId === task.id) &&
        !newReminders.some((reminder) => reminder.taskId === task.id)
      ) {
        newReminders.push({
          taskId: task.id,
          title: task.title,
          dueTime: task.dueTime,
          list: task.list,
        });
        notifyTaskReminder(task);
      }
    }

    if (tasksChanged) applyTasks(nextTasks);
    if (newReminders.length > 0) replaceReminders([...remindersRef.current, ...newReminders]);
  }, [applyTasks, replaceReminders]);

  const checkDueRef = useRef(checkDue);
  checkDueRef.current = checkDue;

  useEffect(() => {
    const runCheck = () => checkDueRef.current();
    runCheck();
    void refreshNotificationState().then(setNotificationState);
    const tick = window.setInterval(runCheck, REMINDER_TICK_MS);
    const handleReturn = () => {
      if (document.visibilityState !== 'visible' && document.hasFocus() === false) return;
      runCheck();
      void refreshNotificationState().then(setNotificationState);
      syncNativeTasks();
    };
    document.addEventListener('visibilitychange', handleReturn);
    window.addEventListener('focus', handleReturn);
    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', handleReturn);
      window.removeEventListener('focus', handleReturn);
    };
  }, [syncNativeTasks]);

  // Keep the phone's scheduled task reminders in step with the saved tasks.
  useEffect(() => {
    syncNativeTaskNotifications(tasks.map(toNativeTask));
  }, [tasks]);

  const addTask = useCallback(
    (input: TaskInput): string | null => {
      const normalized = normalizeTaskInput(input);
      if (normalized.error || !normalized.value) return normalized.error;
      if (tasksRef.current.length >= MAX_TASKS) {
        return `You can save up to ${MAX_TASKS} tasks. Delete one before you add another.`;
      }
      const iso = new Date().toISOString();
      const task: Task = {
        ...normalized.value,
        id: createTaskId(),
        reminderSentAt: null,
        done: false,
        completedAt: null,
        createdAt: iso,
        updatedAt: iso,
      };
      return commitTasks([...tasksRef.current, task]);
    },
    [commitTasks],
  );

  const updateTask = useCallback(
    (id: string, input: TaskInput): string | null => {
      const existing = tasksRef.current.find((task) => task.id === id);
      if (!existing) return 'This task is no longer in the list.';
      const normalized = normalizeTaskInput(input);
      if (normalized.error || !normalized.value) return normalized.error;
      const value = normalized.value;
      const timingChanged =
        value.dueDate !== existing.dueDate ||
        value.dueTime !== existing.dueTime ||
        value.remind !== existing.remind;
      const updated: Task = {
        ...existing,
        ...value,
        reminderSentAt: timingChanged ? null : existing.reminderSentAt,
        calendarLinkNote: null,
        updatedAt: new Date().toISOString(),
      };
      const failure = commitTasks(
        tasksRef.current.map((task) => (task.id === id ? updated : task)),
      );
      if (!failure) removeReminder(id);
      return failure;
    },
    [commitTasks, removeReminder],
  );

  const deleteTask = useCallback(
    (id: string): string | null => {
      const existing = tasksRef.current.find((task) => task.id === id);
      if (!existing) return null;
      const failure = commitTasks(tasksRef.current.filter((task) => task.id !== id));
      if (failure) return failure;
      removeReminder(id);
      // The calendar link sync removes the linked event. Undo brings the task back without it.
      setLastDeleted({ ...existing, calendarEventId: null, calendarLinkNote: null });
      return null;
    },
    [commitTasks, removeReminder],
  );

  const undoDelete = useCallback((): string | null => {
    if (!lastDeleted) return null;
    if (tasksRef.current.some((task) => task.id === lastDeleted.id)) {
      setLastDeleted(null);
      return null;
    }
    if (tasksRef.current.length >= MAX_TASKS) {
      return `You can save up to ${MAX_TASKS} tasks. Delete one before you undo.`;
    }
    const failure = commitTasks([...tasksRef.current, lastDeleted]);
    if (failure) return failure;
    setLastDeleted(null);
    return null;
  }, [commitTasks, lastDeleted]);

  const markTaskDone = useCallback(
    (id: string): string | null => {
      const existing = tasksRef.current.find((task) => task.id === id);
      if (!existing) return 'This task is no longer in the list.';
      if (existing.done) {
        removeReminder(id);
        return null;
      }
      const nowMs = Date.now();
      const iso = new Date(nowMs).toISOString();
      let nextTasks = tasksRef.current.map((task) =>
        task.id === id
          ? {
              ...task,
              done: true,
              completedAt: iso,
              calendarEventId: null,
              calendarLinkNote: null,
              updatedAt: iso,
            }
          : task,
      );

      if (existing.repeat !== 'none') {
        if (tasksRef.current.length >= MAX_TASKS) {
          return `You can save up to ${MAX_TASKS} tasks. Delete one before this repeat makes a new task.`;
        }
        const nextDue = getNextRepeatDue(existing, nowMs);
        if (!nextDue) {
          return 'The next repeat could not be scheduled. Check the due date and repeat.';
        }
        const nextTask: Task = {
          id: createTaskId(),
          title: existing.title,
          notes: existing.notes,
          dueDate: nextDue.dueDate,
          dueTime: nextDue.dueTime,
          priority: existing.priority,
          list: existing.list,
          repeat: existing.repeat,
          remind: existing.remind,
          reminderSentAt: null,
          done: false,
          completedAt: null,
          createdAt: iso,
          updatedAt: iso,
          // The calendar link follows the repeat to the next task.
          ...(existing.calendarEventId ? { calendarEventId: existing.calendarEventId } : {}),
        };
        nextTasks = [...nextTasks, nextTask];
      }

      const failure = commitTasks(nextTasks);
      if (failure) return failure;
      removeReminder(id);
      return null;
    },
    [commitTasks, removeReminder],
  );

  const handleReminderDone = useCallback(
    (taskId: string): void => {
      const failure = markTaskDone(taskId);
      if (failure) {
        setReminderError({ taskId, message: failure });
        return;
      }
      setReminderError(null);
    },
    [markTaskDone],
  );

  const dismissStorageError = useCallback((): void => setStorageError(null), []);

  const requestNotifications = useCallback((): void => {
    void askForNotifications().then((state) => {
      setNotificationState(state);
      syncNativeTasks();
    });
  }, [syncNativeTasks]);

  const lists = useMemo(() => collectTaskLists(tasks), [tasks]);

  const value = useMemo<TasksContextValue>(
    () => ({
      tasks,
      lists,
      storageError,
      dismissStorageError,
      addTask,
      updateTask,
      deleteTask,
      markTaskDone,
      undoDelete,
      lastDeleted,
      notificationState,
      requestNotifications,
      replaceTasks: (next: Task[]) => commitTasks(next),
    }),
    [
      tasks,
      lists,
      storageError,
      dismissStorageError,
      addTask,
      updateTask,
      deleteTask,
      markTaskDone,
      undoDelete,
      lastDeleted,
      notificationState,
      requestNotifications,
    ],
  );

  const activeReminder = reminders[0] ?? null;
  const waitingCount = Math.max(0, reminders.length - 1);

  return (
    <TasksContext.Provider value={value}>
      {children}
      {activeReminder ? (
        <aside className="task-reminder" role="alert" aria-label="Task reminder">
          <span className="task-reminder__icon" aria-hidden="true">
            <BellRing size={20} />
          </span>
          <div className="task-reminder__body">
            <p className="task-reminder__eyebrow">Task reminder</p>
            <p className="task-reminder__title">{activeReminder.title}</p>
            <p className="task-reminder__meta">
              Due at {activeReminder.dueTime} · {activeReminder.list}
            </p>
            {waitingCount > 0 ? (
              <p className="task-reminder__more">
                {waitingCount} more {waitingCount === 1 ? 'reminder' : 'reminders'} waiting
              </p>
            ) : null}
            {reminderError?.taskId === activeReminder.taskId ? (
              <p className="task-reminder__error">{reminderError.message}</p>
            ) : null}
          </div>
          <div className="task-reminder__actions">
            <button
              type="button"
              className="button button--primary task-reminder__done"
              onClick={() => handleReminderDone(activeReminder.taskId)}
            >
              Mark done
            </button>
            <button
              type="button"
              className="task-reminder__dismiss"
              onClick={() => {
                setReminderError(null);
                removeReminder(activeReminder.taskId);
              }}
            >
              Dismiss
            </button>
          </div>
        </aside>
      ) : null}
    </TasksContext.Provider>
  );
}

export function useTasks(): TasksContextValue {
  const context = useContext(TasksContext);
  if (!context) {
    throw new Error('useTasks must be used inside TasksProvider.');
  }
  return context;
}
