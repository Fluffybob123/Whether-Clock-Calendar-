/** Shared types and pure helpers for tasks and reminders. */

export const MAX_TASKS = 200;
export const MAX_TASK_TITLE_LENGTH = 80;
export const MAX_TASK_NOTES_LENGTH = 500;
export const MAX_TASK_LIST_LENGTH = 30;
export const DEFAULT_TASK_LIST = 'Personal';
export const SUGGESTED_TASK_LISTS = ['Personal', 'Work', 'Home', 'Errands'] as const;
export const TASK_UNDO_MS = 10_000;
export const TASK_REMINDER_GRACE_MS = 15 * 60_000;

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskRepeat = 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';

export interface Task {
  id: string;
  title: string;
  notes: string;
  /** Local due date in YYYY-MM-DD form. */
  dueDate: string;
  /** Local due time in 24-hour HH:MM form. */
  dueTime: string;
  priority: TaskPriority;
  list: string;
  repeat: TaskRepeat;
  /** True when a reminder is due at the due time. */
  remind: boolean;
  /** When the reminder was sent or skipped, so it is not sent twice. */
  reminderSentAt: string | null;
  done: boolean;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Set when this task is shown on the calendar. */
  calendarEventId?: string | null;
  /** A short note, for example when a linked calendar event was deleted. */
  calendarLinkNote?: string | null;
}

export interface TaskInput {
  title: string;
  notes: string;
  dueDate: string;
  dueTime: string;
  priority: TaskPriority;
  list: string;
  repeat: TaskRepeat;
  remind: boolean;
}

export const TASK_PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

export const TASK_REPEATS: { value: TaskRepeat; label: string }[] = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Weekdays (Mon–Fri)' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
];

const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

const PRIORITY_ORDER: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

const REPEAT_SUMMARIES: Record<TaskRepeat, string> = {
  none: '',
  daily: 'Repeats daily',
  weekdays: 'Repeats weekdays',
  weekly: 'Repeats weekly',
  monthly: 'Repeats monthly',
};

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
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

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function isTaskPriority(value: unknown): value is TaskPriority {
  return value === 'low' || value === 'medium' || value === 'high';
}

export function isTaskRepeat(value: unknown): value is TaskRepeat {
  return value === 'none' || value === 'daily' || value === 'weekdays' || value === 'weekly' || value === 'monthly';
}

export function isValidTimeValue(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function parseDateKey(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function isTaskDateKey(value: unknown): value is string {
  return typeof value === 'string' && parseDateKey(value) !== null;
}

export function toTaskDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Local timestamp for a task due date and time, or null if either is not valid. */
export function getTaskDueMs(dueDate: string, dueTime: string): number | null {
  const date = parseDateKey(dueDate);
  if (!date || !isValidTimeValue(dueTime)) return null;
  const [hours, minutes] = dueTime.split(':').map(Number);
  return new Date(date.year, date.month - 1, date.day, hours, minutes, 0, 0).getTime();
}

/** Formats a due time as "Today, 14:30", "Tomorrow, 09:00", or "Thu, 24 Dec, 09:00". */
export function formatTaskDue(dueDate: string, dueTime: string, nowMs: number): string {
  const date = parseDateKey(dueDate);
  if (!date) return dueTime;
  const due = new Date(date.year, date.month - 1, date.day);
  const now = new Date(nowMs);
  const diffDays = Math.round(
    (Date.UTC(due.getFullYear(), due.getMonth(), due.getDate()) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
      86_400_000,
  );
  if (diffDays === 0) return `Today, ${dueTime}`;
  if (diffDays === 1) return `Tomorrow, ${dueTime}`;
  if (diffDays === -1) return `Yesterday, ${dueTime}`;
  const yearPart = due.getFullYear() !== now.getFullYear() ? ` ${due.getFullYear()}` : '';
  return `${DAY_SHORT[due.getDay()]}, ${due.getDate()} ${MONTH_SHORT[due.getMonth()]}${yearPart}, ${dueTime}`;
}

export function priorityLabel(priority: TaskPriority): string {
  return PRIORITY_LABELS[priority];
}

export function describeTaskRepeat(repeat: TaskRepeat): string {
  return REPEAT_SUMMARIES[repeat];
}

/** A sensible starting due time for a new task: about an hour ahead, on a 15-minute mark. */
export function getDefaultTaskDue(nowMs: number): { dueDate: string; dueTime: string } {
  const date = new Date(nowMs + 60 * 60_000);
  const rounded = Math.ceil(date.getMinutes() / 15) * 15;
  if (rounded >= 60) date.setHours(date.getHours() + 1, 0, 0, 0);
  else date.setMinutes(rounded, 0, 0);
  return {
    dueDate: toTaskDateKey(date),
    dueTime: `${pad2(date.getHours())}:${pad2(date.getMinutes())}`,
  };
}

export function createTaskId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `task-${crypto.randomUUID()}`;
  }
  return `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface NormalizedTaskInput {
  value: TaskInput | null;
  error: string | null;
}

export function normalizeTaskInput(input: TaskInput): NormalizedTaskInput {
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, MAX_TASK_TITLE_LENGTH) : '';
  if (!title) return { value: null, error: 'Enter a title for this task.' };
  if (!isTaskDateKey(input.dueDate)) return { value: null, error: 'Pick a due date for this task.' };
  if (!isValidTimeValue(input.dueTime)) return { value: null, error: 'Pick a due time for this task.' };
  if (!isTaskPriority(input.priority)) return { value: null, error: 'Pick a priority for this task.' };
  if (!isTaskRepeat(input.repeat)) return { value: null, error: 'Pick a valid repeat option.' };
  if (typeof input.remind !== 'boolean') return { value: null, error: 'Pick a reminder setting.' };
  const list =
    (typeof input.list === 'string' ? input.list.trim().slice(0, MAX_TASK_LIST_LENGTH) : '') ||
    DEFAULT_TASK_LIST;
  const notes =
    typeof input.notes === 'string' ? input.notes.trim().slice(0, MAX_TASK_NOTES_LENGTH) : '';
  return {
    value: {
      title,
      notes,
      dueDate: input.dueDate,
      dueTime: input.dueTime,
      priority: input.priority,
      list,
      repeat: input.repeat,
      remind: input.remind,
    },
    error: null,
  };
}

export function collectTaskLists(tasks: Task[]): string[] {
  return [...new Set(tasks.map((task) => task.list))].sort((first, second) =>
    first.localeCompare(second, undefined, { sensitivity: 'base' }),
  );
}

export function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((first, second) => {
    if (first.done !== second.done) return first.done ? 1 : -1;
    const firstDue = getTaskDueMs(first.dueDate, first.dueTime) ?? Number.MAX_SAFE_INTEGER;
    const secondDue = getTaskDueMs(second.dueDate, second.dueTime) ?? Number.MAX_SAFE_INTEGER;
    return (
      firstDue - secondDue ||
      PRIORITY_ORDER[first.priority] - PRIORITY_ORDER[second.priority] ||
      first.createdAt.localeCompare(second.createdAt) ||
      first.id.localeCompare(second.id)
    );
  });
}

/**
 * Next due date and time for a repeating task after it is marked done. The
 * next date is always in the future, and monthly repeats keep the original
 * day of the month when the month is too short.
 */
export function getNextRepeatDue(
  task: Task,
  nowMs: number,
): { dueDate: string; dueTime: string } | null {
  if (task.repeat === 'none') return null;
  const date = parseDateKey(task.dueDate);
  if (!date || !isValidTimeValue(task.dueTime)) return null;
  const [hours, minutes] = task.dueTime.split(':').map(Number);
  const firstDueMs = new Date(date.year, date.month - 1, date.day, hours, minutes, 0, 0).getTime();
  const anchor = Math.max(firstDueMs, nowMs);

  if (task.repeat === 'monthly') {
    for (let offset = 1; offset <= 5000; offset += 1) {
      const total = date.month - 1 + offset;
      const year = date.year + Math.floor(total / 12);
      const monthIndex = ((total % 12) + 12) % 12;
      const lastDay = new Date(year, monthIndex + 1, 0).getDate();
      const candidate = new Date(
        year,
        monthIndex,
        Math.min(date.day, lastDay),
        hours,
        minutes,
        0,
        0,
      );
      if (candidate.getTime() > anchor) {
        return { dueDate: toTaskDateKey(candidate), dueTime: task.dueTime };
      }
    }
    return null;
  }

  const step = task.repeat === 'weekly' ? 7 : 1;
  const candidate = new Date(date.year, date.month - 1, date.day, hours, minutes, 0, 0);
  for (let guard = 0; guard < 20000; guard += 1) {
    candidate.setDate(candidate.getDate() + step);
    if (candidate.getTime() <= anchor) continue;
    if (task.repeat === 'weekdays' && (candidate.getDay() === 0 || candidate.getDay() === 6)) {
      continue;
    }
    return { dueDate: toTaskDateKey(candidate), dueTime: task.dueTime };
  }
  return null;
}
