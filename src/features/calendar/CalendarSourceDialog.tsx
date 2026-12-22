import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CircleAlert, Link2, Lock, Trash2, X } from 'lucide-react';
import {
  CALENDAR_COLORS,
  type CalendarColorId,
  type ExternalCalendar,
  type ExternalCalendarInput,
  type ExternalCalendarKind,
} from './types';
import { normalizeCalendarUrl } from './externalFetch';

interface CalendarSourceDialogProps {
  mode: 'add' | 'edit';
  calendar?: ExternalCalendar;
  initialColor?: CalendarColorId;
  onClose: () => void;
  onSave: (input: ExternalCalendarInput) => Promise<string | null>;
  onRemove?: () => Promise<string | null>;
}

export function CalendarSourceDialog({
  mode,
  calendar,
  initialColor,
  onClose,
  onSave,
  onRemove,
}: CalendarSourceDialogProps) {
  const isEditing = mode === 'edit' && calendar !== undefined;

  const [name, setName] = useState(calendar?.name ?? '');
  const [url, setUrl] = useState(calendar?.url ?? '');
  const [kind, setKind] = useState<ExternalCalendarKind>(calendar?.kind ?? 'ics');
  const [color, setColor] = useState<CalendarColorId>(
    calendar?.color ?? initialColor ?? 'berry',
  );
  const [error, setError] = useState<string | null>(null);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [busy, setBusy] = useState<'save' | 'remove' | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();

    const frame = window.requestAnimationFrame(() => {
      nameRef.current?.focus();
      if (isEditing) nameRef.current?.select();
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

  async function handleSubmit(formEvent: FormEvent<HTMLFormElement>): Promise<void> {
    formEvent.preventDefault();
    if (busy) return;

    const cleanName = name.trim();
    if (cleanName.length > 60) {
      setError('Keep the calendar name to 60 characters or fewer.');
      nameRef.current?.focus();
      return;
    }

    const normalized = normalizeCalendarUrl(url, kind);
    if ('error' in normalized) {
      setError(normalized.error);
      urlRef.current?.focus();
      return;
    }

    setBusy('save');
    const saveError = await onSave({
      name: cleanName,
      url: normalized.url,
      kind,
      color,
    });
    setBusy(null);
    if (saveError) setError(saveError);
  }

  async function handleRemove(): Promise<void> {
    if (!onRemove || busy) return;
    setBusy('remove');
    const removeError = await onRemove();
    setBusy(null);
    if (removeError) {
      setError(removeError);
      setConfirmingRemove(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="event-dialog calendar-source-dialog"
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
            <p className="eyebrow">{isEditing ? 'Other calendar' : 'New calendar'}</p>
            <h2 id={headingId}>
              {isEditing ? 'Edit calendar link' : 'Add a calendar link'}
            </h2>
          </div>
          <button
            type="button"
            className="calendar-icon-button event-dialog__close"
            onClick={onClose}
            disabled={busy !== null}
            aria-label="Close calendar form"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="event-dialog__body">
          <p className="event-dialog__source event-dialog__source--external">
            <Lock size={15} aria-hidden="true" />
            <span>
              Other calendars are read-only. Changes you make in the calendar app appear here
              after a refresh.
            </span>
          </p>

          <div className="form-field">
            <label htmlFor="source-name">Name (optional)</label>
            <input
              ref={nameRef}
              id="source-name"
              name="calendar-name"
              type="text"
              value={name}
              onChange={(changeEvent) => {
                setName(changeEvent.target.value);
                clearError();
              }}
              placeholder="Work, Family, Holidays…"
              maxLength={60}
              autoComplete="off"
            />
            <p className="form-hint">Leave this blank to use the web address as the name.</p>
          </div>

          <div className="form-field" role="radiogroup" aria-labelledby="source-kind-label">
            <p className="form-label" id="source-kind-label">
              <Link2 size={15} aria-hidden="true" />
              Link type
            </p>
            <div className="source-kind">
              <label
                className={`source-kind__option${kind === 'ics' ? ' is-selected' : ''}`}
              >
                <input
                  type="radio"
                  name="source-kind"
                  value="ics"
                  checked={kind === 'ics'}
                  onChange={() => {
                    setKind('ics');
                    clearError();
                  }}
                />
                <span className="source-kind__text">
                  <strong>ICS link</strong>
                  <span>A calendar file or share link, often ending in .ics</span>
                </span>
              </label>
              <label
                className={`source-kind__option${kind === 'caldav' ? ' is-selected' : ''}`}
              >
                <input
                  type="radio"
                  name="source-kind"
                  value="caldav"
                  checked={kind === 'caldav'}
                  onChange={() => {
                    setKind('caldav');
                    clearError();
                  }}
                />
                <span className="source-kind__text">
                  <strong>CalDAV address</strong>
                  <span>A calendar address on a CalDAV server</span>
                </span>
              </label>
            </div>
            <p className="form-hint">
              Only public links work. The app does not ask for a user name or password.
            </p>
          </div>

          <div className="form-field">
            <label htmlFor="source-url">
              {kind === 'ics' ? 'ICS link' : 'CalDAV address'}
            </label>
            <input
              ref={urlRef}
              id="source-url"
              name="calendar-url"
              type="url"
              inputMode="url"
              value={url}
              onChange={(changeEvent) => {
                setUrl(changeEvent.target.value);
                clearError();
              }}
              placeholder={
                kind === 'ics'
                  ? 'https://example.com/calendar.ics'
                  : 'https://example.com/dav/calendars/me/work/'
              }
              maxLength={2048}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            <p className="form-hint">
              {kind === 'ics'
                ? 'Use a public ICS link, such as a Google Calendar secret address in iCal format. webcal links work too.'
                : 'Use the address of one calendar on the server, not the sign-in page. Public calendars without sign-in work best.'}
            </p>
          </div>

          <div className="form-field" role="radiogroup" aria-labelledby="source-color-label">
            <p className="form-label" id="source-color-label">
              Color
            </p>
            <div className="source-colors">
              {CALENDAR_COLORS.map((option) => (
                <label
                  key={option.id}
                  className={`source-color external-color--${option.id}${
                    color === option.id ? ' is-selected' : ''
                  }`}
                >
                  <input
                    type="radio"
                    name="source-color"
                    value={option.id}
                    checked={color === option.id}
                    onChange={() => {
                      setColor(option.id);
                      clearError();
                    }}
                  />
                  <span className="source-color__swatch" aria-hidden="true" />
                  <span className="source-color__name">{option.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <footer className="event-dialog__footer">
          {error && (
            <p className="event-dialog__error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          {confirmingRemove && calendar && onRemove ? (
            <div className="event-dialog__confirm" role="group" aria-label="Confirm remove calendar">
              <p>
                Remove {calendar.name} and its saved events from this device? Your calendar
                service is not changed.
              </p>
              <div className="event-dialog__confirm-actions">
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => setConfirmingRemove(false)}
                  disabled={busy !== null}
                >
                  Keep calendar
                </button>
                <button
                  type="button"
                  className="button button--danger-solid"
                  onClick={handleRemove}
                  disabled={busy !== null}
                >
                  {busy === 'remove' ? 'Removing…' : 'Remove calendar'}
                </button>
              </div>
            </div>
          ) : (
            <div className="event-dialog__actions">
              {isEditing && onRemove ? (
                <button
                  type="button"
                  className="button button--danger event-dialog__delete"
                  onClick={() => {
                    setError(null);
                    setConfirmingRemove(true);
                  }}
                  disabled={busy !== null}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  Remove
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
                      : 'Add calendar'}
                </button>
              </div>
            </div>
          )}
        </footer>
      </form>
    </dialog>
  );
}
