import {
  DEFAULT_TASK_LIST,
  MAX_TASKS,
  MAX_TASK_LIST_LENGTH,
  MAX_TASK_NOTES_LENGTH,
  MAX_TASK_TITLE_LENGTH,
  isTaskDateKey,
  isTaskPriority,
  isTaskRepeat,
  isValidTimeValue,
  sortTasks,
  type Task,
} from './tasks';

export const TASKS_STORAGE_KEY = 'whether.tasks.v1';

const READ_ERROR = 'Saved tasks could not be read from this device. No tasks are shown.';
const SKIP_ERROR = 'Some saved tasks could not be read and were skipped.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readIso(value: unknown, fallback: string): string {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : fallback;
}

function readSentAt(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null;
}

function parseTask(value: unknown, fallbackIso: string): Task | null {
  if (!isRecord(value)) return null;
  const {
    id,
    title,
    notes,
    dueDate,
    dueTime,
    priority,
    list,
    repeat,
    remind,
    reminderSentAt,
    done,
    completedAt,
    createdAt,
    updatedAt,
  } = value;

  if (typeof id !== 'string' || id.length === 0 || id.length > 80) return null;
  if (typeof title !== 'string') return null;
  const cleanTitle = title.trim().slice(0, MAX_TASK_TITLE_LENGTH);
  if (!cleanTitle) return null;
  if (notes !== undefined && typeof notes !== 'string') return null;
  const cleanNotes = typeof notes === 'string' ? notes.trim().slice(0, MAX_TASK_NOTES_LENGTH) : '';
  if (!isTaskDateKey(dueDate)) return null;
  if (!isValidTimeValue(dueTime)) return null;
  if (!isTaskPriority(priority)) return null;
  if (typeof list !== 'string') return null;
  const cleanList = list.trim().slice(0, MAX_TASK_LIST_LENGTH) || DEFAULT_TASK_LIST;
  if (!isTaskRepeat(repeat)) return null;
  if (typeof remind !== 'boolean' || typeof done !== 'boolean') return null;

  const created = readIso(createdAt, fallbackIso);
  const updated = readIso(updatedAt, created);
  const rawEventId = value.calendarEventId;
  const calendarEventId =
    typeof rawEventId === 'string' && rawEventId.length > 0 && rawEventId.length <= 80
      ? rawEventId
      : null;
  const rawNote = value.calendarLinkNote;
  const calendarLinkNote =
    typeof rawNote === 'string' && rawNote.trim() ? rawNote.trim().slice(0, 200) : null;

  return {
    id,
    title: cleanTitle,
    notes: cleanNotes,
    dueDate,
    dueTime,
    priority,
    list: cleanList,
    repeat,
    remind,
    reminderSentAt: readSentAt(reminderSentAt),
    done,
    completedAt: done ? readIso(completedAt, updated) : null,
    createdAt: created,
    updatedAt: updated,
    ...(calendarEventId ? { calendarEventId } : {}),
    ...(calendarLinkNote ? { calendarLinkNote } : {}),
  };
}

export interface LoadTasksResult {
  tasks: Task[];
  error: string | null;
}

export function loadTasks(): LoadTasksResult {
  try {
    const raw = window.localStorage.getItem(TASKS_STORAGE_KEY);
    if (!raw) return { tasks: [], error: null };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { tasks: [], error: READ_ERROR };

    const nowIso = new Date().toISOString();
    const tasks: Task[] = [];
    const seenIds = new Set<string>();
    let skipped = 0;
    for (const item of parsed) {
      const task = parseTask(item, nowIso);
      if (!task || seenIds.has(task.id) || tasks.length >= MAX_TASKS) {
        skipped += 1;
        continue;
      }
      seenIds.add(task.id);
      tasks.push(task);
    }

    return {
      tasks: sortTasks(tasks),
      error: skipped > 0 ? SKIP_ERROR : null,
    };
  } catch {
    return { tasks: [], error: READ_ERROR };
  }
}

export function saveTasks(tasks: Task[]): void {
  window.localStorage.setItem(TASKS_STORAGE_KEY, JSON.stringify(tasks));
}
