import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  AlarmClock,
  Bell,
  CalendarDays,
  ChevronDown,
  CircleAlert,
  Clock,
  Cloud,
  Link2,
  Repeat2,
  StickyNote,
  Timer,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import type { CalendarEvent, EventDraft, EventLinkKind, RepeatRule } from './types';
import { useClockTools } from '../clock/ClockToolsProvider';
import { useTasks } from '../tasks/TasksProvider';
import { useCalendarLinks } from '../links/CalendarLinksProvider';
import { LINK_MESSAGES } from '../links/linkSync';
import { daysBetween, isDateKey, isTimeValue, toLocalDateKey } from './dateUtils';
import { REPEAT_OPTIONS } from './recurrence';
import { MAX_REMINDERS, REMINDER_OPTIONS } from './reminders';

interface EventDialogProps {
  mode: 'create' | 'edit';
  event?: CalendarEvent;
  initialDate: string;
  now: Date;
  onClose: () => void;
  onSave: (draft: EventDraft, id?: string, pendingLink?: EventLinkKind | null) => Promise<string | null>;
  onDelete: (id: string) => Promise<string | null>;
}

function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** New events on today start at the next half hour; other days start at 09:00. */
function getDefaultTimes(dateKey: string, now: Date): { startTime: string; endTime: string } {
  if (dateKey !== toLocalDateKey(now)) {
    return { startTime: '09:00', endTime: '10:00' };
  }

  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  let start = Math.ceil((nowMinutes + 1) / 30) * 30;
  if (start < 8 * 60) start = 9 * 60;
  if (start > 23 * 60 + 30) start = 23 * 60 + 30;
  const end = Math.min(start + 60, 23 * 60 + 59);

  return { startTime: formatMinutes(start), endTime: formatMinutes(end) };
}

export function EventDialog({
  mode,
  event,
  initialDate,
  now,
  onClose,
  onSave,
  onDelete,
}: EventDialogProps) {
  const isEditing = mode === 'edit' && event !== undefined;
  const isGoogleEvent = event?.source === 'google';
  const defaultTimes = getDefaultTimes(initialDate, now);
  const { alarms, timers } = useClockTools();
  const { tasks } = useTasks();
  const links = useCalendarLinks();

  const [title, setTitle] = useState(event?.title ?? '');
  const [date, setDate] = useState(event?.date ?? initialDate);
  const [endDate, setEndDate] = useState(event?.endDate ?? event?.date ?? initialDate);
  const [allDay, setAllDay] = useState(event?.allDay ?? false);
  const [startTime, setStartTime] = useState(event?.startTime ?? defaultTimes.startTime);
  const [endTime, setEndTime] = useState(event?.endTime ?? defaultTimes.endTime);
  const [repeat, setRepeat] = useState<RepeatRule>(event?.repeat ?? 'none');
  const [reminders, setReminders] = useState<number[]>(event?.reminders ?? [10]);
  const [notes, setNotes] = useState(event?.notes ?? '');
  const [error, setError] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<EventLinkKind | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const endDateRef = useRef<HTMLInputElement>(null);
  const startRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLInputElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();

    const frame = window.requestAnimationFrame(() => {
      titleRef.current?.focus();
      if (isEditing) titleRef.current?.select();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [isEditing]);

  function clearError(): void {
    if (error) setError(null);
  }

  function toggleReminder(minutes: number): void {
    if (!reminders.includes(minutes) && reminders.length >= MAX_REMINDERS) {
      setError(`Choose up to ${MAX_REMINDERS} reminders.`);
      return;
    }
    setReminders((current) =>
      current.includes(minutes)
        ? current.filter((value) => value !== minutes)
        : [...current, minutes],
    );
    clearError();
  }

  async function handleSubmit(formEvent: FormEvent<HTMLFormElement>): Promise<void> {
    formEvent.preventDefault();
    if (busy) return;

    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Add a title for this event.');
      titleRef.current?.focus();
      return;
    }
    if (!isDateKey(date)) {
      setError('Choose a start date for this event.');
      dateRef.current?.focus();
      return;
    }
    if (!isDateKey(endDate)) {
      setError('Choose an end date for this event.');
      endDateRef.current?.focus();
      return;
    }
    if (endDate < date) {
      setError('The end date must be on or after the start date.');
      endDateRef.current?.focus();
      return;
    }
    if (!allDay) {
      if (!isTimeValue(startTime) || !isTimeValue(endTime)) {
        setError('Choose a start time and an end time.');
        (isTimeValue(startTime) ? endRef : startRef).current?.focus();
        return;
      }
      if (date === endDate && endTime <= startTime) {
        setError('The end time must be after the start time.');
        endRef.current?.focus();
        return;
      }
    }
    if (reminders.length > MAX_REMINDERS) {
      setError(`Choose up to ${MAX_REMINDERS} reminders.`);
      return;
    }
    const linkKind = isEditing ? event?.link?.kind : (pendingLink ?? undefined);
    if (linkKind === 'alarm' && (repeat === 'monthly' || repeat === 'yearly')) {
      setError(LINK_MESSAGES.alarmRepeat);
      return;
    }

    const draft: EventDraft = {
      title: cleanTitle,
      date,
      endDate,
      startTime: allDay ? '00:00' : startTime,
      endTime: allDay ? '23:59' : endTime,
      allDay,
      repeat,
      reminders: [...reminders].sort((first, second) => first - second),
      notes: notes.trim(),
    };

    setBusy('save');
    const saveError = await onSave(draft, event?.id, isEditing ? undefined : pendingLink);
    setBusy(null);
    if (saveError) setError(saveError);
  }

  async function handleDelete(): Promise<void> {
    if (!event || busy) return;
    setBusy('delete');
    const deleteError = await onDelete(event.id);
    setBusy(null);
    if (deleteError) {
      setError(deleteError);
      setConfirmingDelete(false);
    }
  }

  const spanDays =
    isDateKey(date) && isDateKey(endDate) && endDate >= date ? daysBetween(date, endDate) + 1 : 1;

  const link = isEditing ? event?.link : undefined;
  const linkedAlarm = link?.kind === 'alarm' ? alarms.find((item) => item.id === link.id) : undefined;
  const linkedTask = link?.kind === 'task' ? tasks.find((item) => item.id === link.id) : undefined;
  const linkedTimer = link?.kind === 'timer' ? timers.find((item) => item.id === link.id) : undefined;
  let linkedText = '';
  if (link?.kind === 'alarm') {
    linkedText = linkedAlarm
      ? `Linked to the alarm “${linkedAlarm.label}” at ${linkedAlarm.time}${linkedAlarm.enabled ? '' : ' (off)'}.`
      : 'Linked to an alarm.';
  } else if (link?.kind === 'task') {
    linkedText = linkedTask
      ? `Linked to the task “${linkedTask.title}”.`
      : 'Linked to a task reminder.';
  } else if (link?.kind === 'timer') {
    linkedText = linkedTimer ? `Linked to the timer “${linkedTimer.label}”.` : 'Linked to a timer.';
  }

  function handleLinkAction(action: EventLinkKind): void {
    setLinkError(null);
    if (!isEditing) {
      setPendingLink((current) => (current === action ? null : action));
      return;
    }
    if (!event) return;
    const failure =
      action === 'alarm'
        ? links.linkAlarmToEvent(event.id)
        : action === 'task'
          ? links.linkReminderToEvent(event.id)
          : links.linkTimerToEvent(event.id);
    if (failure) setLinkError(failure);
  }

  function handleUnlink(): void {
    if (!event) return;
    setLinkError(null);
    const failure = links.unlinkEvent(event.id);
    if (failure) setLinkError(failure);
  }

  return (
    <dialog
      ref={dialogRef}
      className="event-dialog"
      aria-labelledby={headingId}
      onCancel={(cancelEvent) => {
        cancelEvent.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(clickEvent) => {
        if (!busy && clickEvent.target === dialogRef.current) onClose();
      }}
    >
      <form className="event-dialog__form" onSubmit={handleSubmit} noValidate>
        <header className="event-dialog__header">
          <div>
            <p className="eyebrow">{isEditing ? 'Edit event' : 'New event'}</p>
            <h2 id={headingId}>{isEditing ? 'Edit your event' : 'Add an event'}</h2>
          </div>
          <button
            type="button"
            className="calendar-icon-button event-dialog__close"
            onClick={onClose}
            disabled={busy !== null}
            aria-label="Close event form"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="event-dialog__body">
          {isGoogleEvent && (
            <p className="event-dialog__source">
              <Cloud size={15} aria-hidden="true" />
              <span>From Google Calendar. Your changes sync to Google.</span>
            </p>
          )}

          <div className="form-field">
            <label htmlFor="event-title">Title</label>
            <input
              ref={titleRef}
              id="event-title"
              name="title"
              type="text"
              value={title}
              onChange={(changeEvent) => {
                setTitle(changeEvent.target.value);
                clearError();
              }}
              placeholder="What's happening?"
              maxLength={80}
              autoComplete="off"
            />
          </div>

          <div className="form-field">
            <div className="form-row">
              <div className="form-field">
                <label htmlFor="event-date">
                  <CalendarDays size={15} aria-hidden="true" />
                  Start date
                </label>
                <input
                  ref={dateRef}
                  id="event-date"
                  name="start-date"
                  type="date"
                  value={date}
                  onChange={(changeEvent) => {
                    const nextDate = changeEvent.target.value;
                    setDate(nextDate);
                    if (isDateKey(nextDate) && (!isDateKey(endDate) || endDate < nextDate)) {
                      setEndDate(nextDate);
                    }
                    clearError();
                  }}
                />
              </div>
              <div className="form-field">
                <label htmlFor="event-end-date">End date</label>
                <input
                  ref={endDateRef}
                  id="event-end-date"
                  name="end-date"
                  type="date"
                  value={endDate}
                  min={isDateKey(date) ? date : undefined}
                  onChange={(changeEvent) => {
                    setEndDate(changeEvent.target.value);
                    clearError();
                  }}
                />
              </div>
            </div>
            {spanDays > 1 && <p className="form-hint">This event covers {spanDays} days.</p>}
          </div>

          <label className={`reminder-chip all-day-toggle${allDay ? ' is-selected' : ''}`}>
            <input
              type="checkbox"
              checked={allDay}
              onChange={(changeEvent) => {
                setAllDay(changeEvent.target.checked);
                clearError();
              }}
            />
            <span>All day</span>
          </label>

          {!allDay && (
            <div className="form-row">
              <div className="form-field">
                <label htmlFor="event-start">
                  <Clock size={15} aria-hidden="true" />
                  Start time
                </label>
                <input
                  ref={startRef}
                  id="event-start"
                  name="start-time"
                  type="time"
                  step={60}
                  value={startTime}
                  onChange={(changeEvent) => {
                    setStartTime(changeEvent.target.value);
                    clearError();
                  }}
                />
              </div>
              <div className="form-field">
                <label htmlFor="event-end">End time</label>
                <input
                  ref={endRef}
                  id="event-end"
                  name="end-time"
                  type="time"
                  step={60}
                  value={endTime}
                  onChange={(changeEvent) => {
                    setEndTime(changeEvent.target.value);
                    clearError();
                  }}
                />
              </div>
            </div>
          )}

          <div className="form-field">
            <label htmlFor="event-repeat">
              <Repeat2 size={15} aria-hidden="true" />
              Repeat
            </label>
            <div className="select-wrap">
              <select
                id="event-repeat"
                name="repeat"
                value={repeat}
                disabled={isGoogleEvent}
                onChange={(changeEvent) => {
                  setRepeat(changeEvent.target.value as RepeatRule);
                  clearError();
                }}
              >
                {REPEAT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} aria-hidden="true" />
            </div>
            {isGoogleEvent ? (
              <p className="form-hint">
                This event came from Google. To repeat it, edit it in Google Calendar.
              </p>
            ) : repeat !== 'none' ? (
              <p className="form-hint">This event repeats. Changes apply to every date.</p>
            ) : null}
          </div>

          <div className="form-field" role="group" aria-labelledby="event-reminders-label">
            <p className="form-label" id="event-reminders-label">
              <Bell size={15} aria-hidden="true" />
              Reminders
            </p>
            <div className="reminder-options">
              {REMINDER_OPTIONS.map((option) => {
                const selected = reminders.includes(option.minutes);
                return (
                  <label
                    key={option.minutes}
                    className={`reminder-chip${selected ? ' is-selected' : ''}`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleReminder(option.minutes)}
                    />
                    <span>{option.label}</span>
                  </label>
                );
              })}
            </div>
            <p className="form-hint">
              Pick up to {MAX_REMINDERS} that apply. They are saved with this event.
            </p>
          </div>

          <div className="form-field event-links" role="group" aria-labelledby="event-links-label">
            <p className="form-label" id="event-links-label">
              <Link2 size={15} aria-hidden="true" />
              Alerts for this event
            </p>

            {isEditing && event && event.source !== 'local' ? (
              <p className="form-hint">{LINK_MESSAGES.needsLocal}</p>
            ) : isEditing && event && link ? (
              <div className="event-links__linked">
                <p className="event-links__status">
                  <Link2 size={15} aria-hidden="true" />
                  <span>{linkedText}</span>
                </p>
                <button
                  type="button"
                  className="button button--secondary event-links__unlink"
                  onClick={handleUnlink}
                  disabled={busy !== null}
                >
                  <Unlink size={15} aria-hidden="true" />
                  Remove link
                </button>
                <p className="form-hint">
                  The event and the linked item both stay. Changes to one update the other.
                </p>
              </div>
            ) : (
              <>
                <div className="event-links__actions">
                  {(
                    [
                      { kind: 'alarm', label: 'Set an alarm', icon: AlarmClock },
                      { kind: 'task', label: 'Set a reminder', icon: Bell },
                      { kind: 'timer', label: 'Start a timer', icon: Timer },
                    ] as const
                  ).map(({ kind, label, icon: Icon }) => {
                    const selected = !isEditing && pendingLink === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        className={`event-links__chip${selected ? ' is-selected' : ''}`}
                        aria-pressed={isEditing ? undefined : selected}
                        onClick={() => handleLinkAction(kind)}
                      >
                        <Icon size={15} aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="form-hint">
                  {isEditing
                    ? 'Links an alarm, task reminder, or timer to this event, so a change to one updates the other.'
                    : 'Pick one to set it when you add this event. You can also link it later.'}
                </p>
              </>
            )}

            {linkError && (
              <p className="event-dialog__error event-links__error" role="alert">
                <CircleAlert size={17} aria-hidden="true" />
                <span>{linkError}</span>
              </p>
            )}
          </div>

          <div className="form-field">
            <label htmlFor="event-notes">
              <StickyNote size={15} aria-hidden="true" />
              Notes
            </label>
            <textarea
              id="event-notes"
              name="notes"
              rows={3}
              maxLength={600}
              value={notes}
              onChange={(changeEvent) => {
                setNotes(changeEvent.target.value);
                clearError();
              }}
              placeholder="Anything to remember?"
            />
          </div>
        </div>

        <footer className="event-dialog__footer">
          {error && (
            <p className="event-dialog__error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          {confirmingDelete && event ? (
            <div className="event-dialog__confirm" role="group" aria-label="Confirm delete">
              <p>
                {event.repeat === 'none'
                  ? 'Delete this event? This cannot be undone.'
                  : 'Delete this event and all of its repeat dates? This cannot be undone.'}
              </p>
              <div className="event-dialog__confirm-actions">
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => setConfirmingDelete(false)}
                  disabled={busy !== null}
                >
                  Keep event
                </button>
                <button
                  type="button"
                  className="button button--danger-solid"
                  onClick={handleDelete}
                  disabled={busy !== null}
                >
                  {busy === 'delete' ? 'Deleting…' : 'Delete event'}
                </button>
              </div>
            </div>
          ) : (
            <div className="event-dialog__actions">
              {isEditing && event ? (
                <button
                  type="button"
                  className="button button--danger event-dialog__delete"
                  onClick={() => {
                    setError(null);
                    setConfirmingDelete(true);
                  }}
                  disabled={busy !== null}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  Delete
                </button>
              ) : (
                <span />
              )}
              <div className="event-dialog__actions-right">
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={onClose}
                  disabled={busy !== null}
                >
                  Cancel
                </button>
                <button type="submit" className="button button--primary" disabled={busy !== null}>
                  {busy === 'save'
                    ? isEditing
                      ? 'Saving…'
                      : 'Adding…'
                    : isEditing
                      ? 'Save changes'
                      : 'Add event'}
                </button>
              </div>
            </div>
          )}
        </footer>
      </form>
    </dialog>
  );
}
