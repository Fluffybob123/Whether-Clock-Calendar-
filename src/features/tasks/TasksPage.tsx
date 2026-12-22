import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  CalendarCheck,
  CalendarClock,
  CalendarPlus,
  Check,
  Link2,
  ListChecks,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { useCalendarLinks } from '../links/CalendarLinksProvider';
import { PageHeader } from '../../components/PageHeader';
import { isNativeApp, type NotificationState } from '../../lib/notifications';
import { useNow } from '../../lib/useNow';
import { usePageTitle } from '../../lib/usePageTitle';
import { TaskDialog } from './TaskDialog';
import { useTasks } from './TasksProvider';
import {
  DEFAULT_TASK_LIST,
  describeTaskRepeat,
  formatTaskDue,
  getTaskDueMs,
  priorityLabel,
  toTaskDateKey,
  type Task,
} from './tasks';
import './tasks.css';

type DialogState = { mode: 'add'; list: string } | { mode: 'edit'; task: Task };

function getTaskNotificationNote(state: NotificationState, nativeApp: boolean): string {
  if (nativeApp) {
    if (state === 'granted') {
      return 'Task reminders are on. They alert you at the due time, even when Whether is closed.';
    }
    if (state === 'denied') {
      return 'Notifications are blocked for Whether. Task reminders still show inside Whether while it is open. Allow notifications in phone settings to get alerts when it is closed.';
    }
    if (state === 'unsupported') {
      return 'Notifications are not available. Task reminders still show inside Whether while it is open.';
    }
    return 'Allow notifications so task reminders can alert you when Whether is closed. Reminders also show inside the app.';
  }
  if (state === 'granted') {
    return 'Task reminders are on. A reminder alerts you while Whether is open in a tab.';
  }
  if (state === 'denied') {
    return 'Notifications are blocked in this browser. Task reminders still show inside Whether while it is open.';
  }
  if (state === 'unsupported') {
    return 'This browser does not support notifications. Task reminders still show inside Whether while it is open.';
  }
  return 'Allow notifications to get task alerts when Whether is in the background. Reminders also show inside the app.';
}

export function TasksPage() {
  usePageTitle('Tasks');
  const nativeApp = isNativeApp();
  const now = useNow(15_000);
  const nowMs = now.getTime();
  const todayKey = toTaskDateKey(now);
  const {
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
  } = useTasks();
  const links = useCalendarLinks();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [listFilter, setListFilter] = useState('all');
  const [actionError, setActionError] = useState<string | null>(null);

  const activeFilter = listFilter !== 'all' && lists.includes(listFilter) ? listFilter : 'all';
  const visibleTasks = tasks.filter(
    (task) => activeFilter === 'all' || task.list === activeFilter,
  );
  const openCount = visibleTasks.filter((task) => !task.done).length;
  const doneCount = visibleTasks.length - openCount;

  const overdue: Task[] = [];
  const dueToday: Task[] = [];
  const upcoming: Task[] = [];
  const done: Task[] = [];
  for (const task of visibleTasks) {
    if (task.done) {
      done.push(task);
      continue;
    }
    const dueMs = getTaskDueMs(task.dueDate, task.dueTime) ?? Number.MAX_SAFE_INTEGER;
    if (dueMs < nowMs) overdue.push(task);
    else if (task.dueDate === todayKey) dueToday.push(task);
    else upcoming.push(task);
  }
  done.sort((first, second) =>
    (second.completedAt ?? second.updatedAt).localeCompare(first.completedAt ?? first.updatedAt),
  );

  const groups = [
    { id: 'overdue', title: 'Overdue', tasks: overdue },
    { id: 'today', title: 'Today', tasks: dueToday },
    { id: 'upcoming', title: 'Upcoming', tasks: upcoming },
    { id: 'done', title: 'Done', tasks: done },
  ].filter((group) => group.tasks.length > 0);

  const visibleError = storageError ?? actionError;

  function openAdd(): void {
    setActionError(null);
    setDialog({
      mode: 'add',
      list: activeFilter === 'all' ? DEFAULT_TASK_LIST : activeFilter,
    });
  }

  function openEdit(task: Task): void {
    setActionError(null);
    setDialog({ mode: 'edit', task });
  }

  function handleToggleDone(id: string): void {
    setActionError(markTaskDone(id));
  }

  function handleDelete(id: string): void {
    setActionError(deleteTask(id));
  }

  function handleUndo(): void {
    setActionError(undoDelete());
  }

  function dismissError(): void {
    dismissStorageError();
    setActionError(null);
  }

  const emptyTitle = tasks.length === 0 ? 'No tasks yet.' : `No tasks in ${activeFilter}.`;
  const emptyText =
    tasks.length === 0
      ? 'Add a task with a due date, a priority, and a list. You can also make it repeat and remind you.'
      : 'Pick another list, or add a task to this list.';

  return (
    <div className="page tasks-page">
      <PageHeader
        eyebrow="Tasks"
        title="Small steps, in order."
        description="Keep a saved list of tasks. Set due dates, priorities, lists, repeats, and reminders."
      >
        <button type="button" className="button button--primary tasks-add-button" onClick={openAdd}>
          <Plus size={18} aria-hidden="true" />
          New task
        </button>
      </PageHeader>

      {visibleError ? (
        <div className="tasks-alert" role="alert">
          <TriangleAlert size={18} aria-hidden="true" />
          <p>{visibleError}</p>
          <button
            type="button"
            className="tasks-alert__dismiss"
            onClick={dismissError}
            aria-label="Dismiss task message"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {tasks.length > 0 ? (
        <div className="tasks-bar">
          <div className="tasks-filters" role="group" aria-label="Filter tasks by list">
            <button
              type="button"
              className={`tasks-filter${activeFilter === 'all' ? ' is-active' : ''}`}
              aria-pressed={activeFilter === 'all'}
              onClick={() => setListFilter('all')}
            >
              All lists
            </button>
            {lists.map((name) => (
              <button
                key={name}
                type="button"
                className={`tasks-filter${activeFilter === name ? ' is-active' : ''}`}
                aria-pressed={activeFilter === name}
                onClick={() => setListFilter(name)}
              >
                {name}
              </button>
            ))}
          </div>
          <p className="tasks-summary">
            {openCount} open · {doneCount} done
          </p>
        </div>
      ) : null}

      <div className={`tasks-note tasks-note--${notificationState}`}>
        <Bell size={16} aria-hidden="true" />
        <p>{getTaskNotificationNote(notificationState, nativeApp)}</p>
        {notificationState === 'default' ? (
          <button type="button" className="tasks-note__button" onClick={requestNotifications}>
            Enable notifications
          </button>
        ) : null}
      </div>

      {visibleTasks.length === 0 ? (
        <div className="tasks-empty">
          <span className="tasks-empty__icon" aria-hidden="true">
            <ListChecks size={27} strokeWidth={1.8} />
          </span>
          <h2>{emptyTitle}</h2>
          <p>{emptyText}</p>
          <button type="button" className="button button--primary" onClick={openAdd}>
            <Plus size={17} aria-hidden="true" />
            New task
          </button>
        </div>
      ) : (
        <div className="tasks-groups">
          {groups.map((group) => (
            <section
              key={group.id}
              className={`tasks-group tasks-group--${group.id}`}
              aria-labelledby={`tasks-group-${group.id}`}
            >
              <div className="tasks-group__head">
                <h2 id={`tasks-group-${group.id}`}>{group.title}</h2>
                <span className="tasks-group__count">{group.tasks.length}</span>
              </div>
              <ul className="task-list">
                {group.tasks.map((task) => {
                  const dueMs = getTaskDueMs(task.dueDate, task.dueTime);
                  const isOverdue = !task.done && dueMs !== null && dueMs < nowMs;
                  const repeatText = describeTaskRepeat(task.repeat);
                  return (
                    <li
                      key={task.id}
                      className={`task-card${task.done ? ' is-done' : ''}${
                        isOverdue ? ' is-overdue' : ''
                      }`}
                    >
                      {task.done ? (
                        <span className="task-check is-done" aria-hidden="true">
                          <Check size={16} strokeWidth={2.6} />
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="task-check"
                          aria-label={`Mark ${task.title} done`}
                          onClick={() => handleToggleDone(task.id)}
                        >
                          <Check size={16} strokeWidth={2.6} aria-hidden="true" />
                        </button>
                      )}
                      <div className="task-card__body">
                        <div className="task-card__top">
                          <button
                            type="button"
                            className="task-card__title"
                            onClick={() => openEdit(task)}
                          >
                            {task.done ? <span className="sr-only">Done: </span> : null}
                            <span>{task.title}</span>
                          </button>
                          <span className={`task-priority task-priority--${task.priority}`}>
                            {priorityLabel(task.priority)}
                          </span>
                        </div>
                        {task.notes ? <p className="task-card__notes">{task.notes}</p> : null}
                        <div className="task-card__meta">
                          <span className={`task-card__due${isOverdue ? ' is-overdue' : ''}`}>
                            <CalendarClock size={14} aria-hidden="true" />
                            {isOverdue ? 'Overdue · ' : ''}
                            {formatTaskDue(task.dueDate, task.dueTime, nowMs)}
                          </span>
                          <span className="task-card__list">{task.list}</span>
                          {repeatText ? (
                            <span className="task-card__chip">
                              <Repeat size={13} aria-hidden="true" />
                              {repeatText}
                            </span>
                          ) : null}
                          {task.remind && !task.done ? (
                            <span className="task-card__chip">
                              <Bell size={13} aria-hidden="true" />
                              Reminder
                            </span>
                          ) : null}
                          {task.calendarEventId ? (
                            <span className="task-card__chip task-card__chip--link">
                              <Link2 size={13} aria-hidden="true" />
                              On calendar
                            </span>
                          ) : null}
                          {task.done ? (
                            <span className="task-card__chip">
                              <Check size={13} aria-hidden="true" />
                              Done
                            </span>
                          ) : null}
                        </div>
                        {task.calendarLinkNote ? (
                          <p className="task-card__link-note" role="status">
                            <Link2 size={13} aria-hidden="true" />
                            <span>{task.calendarLinkNote}</span>
                            <button
                              type="button"
                              className="task-card__note-dismiss"
                              onClick={() => links.dismissLinkNote('task', task.id)}
                              aria-label={`Dismiss calendar note for ${task.title}`}
                            >
                              <X size={13} aria-hidden="true" />
                            </button>
                          </p>
                        ) : null}
                      </div>
                      <div className="task-card__actions">
                        <button
                          type="button"
                          className={`task-icon-button${task.calendarEventId ? ' is-linked' : ''}`}
                          aria-label={
                            task.calendarEventId
                              ? `Hide ${task.title} from calendar`
                              : `Show ${task.title} on calendar`
                          }
                          aria-pressed={Boolean(task.calendarEventId)}
                          title={task.calendarEventId ? 'Hide from calendar' : 'Show on calendar'}
                          disabled={task.done && !task.calendarEventId}
                          onClick={() =>
                            setActionError(
                              links.setTaskShownOnCalendar(task.id, !task.calendarEventId),
                            )
                          }
                        >
                          {task.calendarEventId ? (
                            <CalendarCheck size={16} aria-hidden="true" />
                          ) : (
                            <CalendarPlus size={16} aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          className="task-icon-button"
                          aria-label={`Edit ${task.title}`}
                          onClick={() => openEdit(task)}
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="task-icon-button task-icon-button--danger"
                          aria-label={`Delete ${task.title}`}
                          onClick={() => handleDelete(task.id)}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {dialog ? (
        dialog.mode === 'add' ? (
          <TaskDialog
            mode="add"
            initialList={dialog.list}
            listOptions={lists}
            onSave={addTask}
            onClose={() => setDialog(null)}
          />
        ) : (
          <TaskDialog
            mode="edit"
            task={dialog.task}
            listOptions={lists}
            onSave={(input) => updateTask(dialog.task.id, input)}
            onDelete={() => deleteTask(dialog.task.id)}
            onClose={() => setDialog(null)}
          />
        )
      ) : null}

      {lastDeleted
        ? createPortal(
            <div className="task-undo" role="status">
              <span>Task deleted.</span>
              <button
                type="button"
                className="task-undo__button"
                aria-label={`Undo delete of ${lastDeleted.title}`}
                onClick={handleUndo}
              >
                Undo
              </button>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
