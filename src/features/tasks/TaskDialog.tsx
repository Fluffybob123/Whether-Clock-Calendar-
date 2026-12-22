import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Bell, CircleAlert, Trash2, X } from 'lucide-react';
import { isNativeApp } from '../../lib/notifications';
import {
  DEFAULT_TASK_LIST,
  MAX_TASK_LIST_LENGTH,
  MAX_TASK_NOTES_LENGTH,
  MAX_TASK_TITLE_LENGTH,
  SUGGESTED_TASK_LISTS,
  TASK_PRIORITIES,
  TASK_REPEATS,
  getDefaultTaskDue,
  isTaskDateKey,
  isValidTimeValue,
  type Task,
  type TaskInput,
  type TaskPriority,
  type TaskRepeat,
} from './tasks';

interface TaskDialogProps {
  mode: 'add' | 'edit';
  task?: Task;
  initialList?: string;
  listOptions: string[];
  onSave: (input: TaskInput) => string | null;
  onDelete?: () => string | null;
  onClose: () => void;
}

export function TaskDialog({
  mode,
  task,
  initialList,
  listOptions,
  onSave,
  onDelete,
  onClose,
}: TaskDialogProps) {
  const headingId = useId();
  const nativeApp = isNativeApp();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [defaultDue] = useState(() => getDefaultTaskDue(Date.now()));
  const [title, setTitle] = useState(task?.title ?? '');
  const [notes, setNotes] = useState(task?.notes ?? '');
  const [dueDate, setDueDate] = useState(task?.dueDate ?? defaultDue.dueDate);
  const [dueTime, setDueTime] = useState(task?.dueTime ?? defaultDue.dueTime);
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'medium');
  const [list, setList] = useState(task?.list ?? initialList ?? DEFAULT_TASK_LIST);
  const [repeat, setRepeat] = useState<TaskRepeat>(task?.repeat ?? 'none');
  const [remind, setRemind] = useState(task?.remind ?? true);
  const [error, setError] = useState<string | null>(null);

  const listSuggestions = [
    ...new Set([...SUGGESTED_TASK_LISTS, ...listOptions, ...(task ? [task.list] : [])]),
  ];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    titleRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
      previousFocus?.focus();
    };
  }, []);

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!title.trim()) {
      setError('Enter a title for this task.');
      titleRef.current?.focus();
      return;
    }
    if (!isTaskDateKey(dueDate)) {
      setError('Pick a due date for this task.');
      return;
    }
    if (!isValidTimeValue(dueTime)) {
      setError('Pick a due time for this task.');
      return;
    }
    const failure = onSave({ title, notes, dueDate, dueTime, priority, list, repeat, remind });
    if (failure) {
      setError(failure);
      return;
    }
    onClose();
  }

  function handleDelete(): void {
    if (!onDelete) return;
    const failure = onDelete();
    if (failure) {
      setError(failure);
      return;
    }
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="task-dialog"
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose();
      }}
    >
      <form className="task-dialog__shell" onSubmit={handleSubmit} noValidate>
        <header className="task-dialog__header">
          <div>
            <p className="eyebrow">Tasks</p>
            <h2 id={headingId}>{mode === 'add' ? 'Add a task' : 'Edit task'}</h2>
          </div>
          <button
            type="button"
            className="task-dialog__close"
            onClick={onClose}
            aria-label="Close task form"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="task-dialog__body">
          {error ? (
            <p className="task-dialog__error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span>{error}</span>
            </p>
          ) : null}

          <div className="task-field">
            <label htmlFor="task-title">Title</label>
            <input
              ref={titleRef}
              id="task-title"
              name="title"
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setError(null);
              }}
              placeholder="What needs doing?"
              maxLength={MAX_TASK_TITLE_LENGTH}
              autoComplete="off"
            />
          </div>

          <div className="task-field">
            <label htmlFor="task-notes">
              Notes <span>optional</span>
            </label>
            <textarea
              id="task-notes"
              name="notes"
              rows={3}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                setError(null);
              }}
              placeholder="Add details or a checklist step."
              maxLength={MAX_TASK_NOTES_LENGTH}
            />
          </div>

          <div className="task-form__row">
            <div className="task-field">
              <label htmlFor="task-due-date">Due date</label>
              <input
                id="task-due-date"
                name="due-date"
                type="date"
                value={dueDate}
                onChange={(event) => {
                  setDueDate(event.target.value);
                  setError(null);
                }}
              />
            </div>
            <div className="task-field">
              <label htmlFor="task-due-time">Due time</label>
              <input
                id="task-due-time"
                name="due-time"
                type="time"
                value={dueTime}
                onChange={(event) => {
                  setDueTime(event.target.value);
                  setError(null);
                }}
              />
            </div>
          </div>

          <div className="task-form__row">
            <div className="task-field">
              <label htmlFor="task-list">List</label>
              <input
                id="task-list"
                name="list"
                type="text"
                list="task-list-options"
                value={list}
                onChange={(event) => {
                  setList(event.target.value);
                  setError(null);
                }}
                placeholder={DEFAULT_TASK_LIST}
                maxLength={MAX_TASK_LIST_LENGTH}
                autoComplete="off"
              />
              <datalist id="task-list-options">
                {listSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
            <div className="task-field">
              <label htmlFor="task-repeat">Repeat</label>
              <select
                id="task-repeat"
                name="repeat"
                value={repeat}
                onChange={(event) => {
                  setRepeat(event.target.value as TaskRepeat);
                  setError(null);
                }}
              >
                {TASK_REPEATS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <fieldset className="task-choice-group">
            <legend>Priority</legend>
            <div className="task-choice-row">
              {TASK_PRIORITIES.map((option) => (
                <label
                  key={option.value}
                  className={`task-choice task-choice--${option.value}${
                    priority === option.value ? ' is-selected' : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="task-priority"
                    value={option.value}
                    checked={priority === option.value}
                    onChange={() => {
                      setPriority(option.value);
                      setError(null);
                    }}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className={`task-remind${remind ? ' is-selected' : ''}`}>
            <input
              type="checkbox"
              checked={remind}
              onChange={(event) => {
                setRemind(event.target.checked);
                setError(null);
              }}
            />
            <span className="task-remind__icon" aria-hidden="true">
              <Bell size={17} />
            </span>
            <span className="task-remind__text">
              <strong>Remind me</strong>
              <small>
                {nativeApp
                  ? 'Send a phone notification at the due time, even when Whether is closed.'
                  : 'Show a reminder at the due time while Whether is open.'}
              </small>
            </span>
          </label>
        </div>

        <footer className="task-dialog__footer">
          {mode === 'edit' && onDelete ? (
            <button
              type="button"
              className="button button--danger task-dialog__delete"
              onClick={handleDelete}
            >
              <Trash2 size={16} aria-hidden="true" />
              Delete task
            </button>
          ) : null}
          <div className="task-dialog__footer-end">
            <button type="button" className="button button--ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button--primary">
              {mode === 'add' ? 'Add task' : 'Save changes'}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
