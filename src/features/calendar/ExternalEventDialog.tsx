import { useEffect, useId, useRef } from 'react';
import { CalendarDays, Lock, MapPin, Repeat2, StickyNote, X } from 'lucide-react';
import type { CalendarEvent } from './types';
import { formatDateKeyLong, formatDateRangeLong } from './dateUtils';

interface ExternalEventDialogProps {
  event: CalendarEvent;
  onClose: () => void;
}

function describeWhen(event: CalendarEvent): string {
  if (event.date === event.endDate) {
    if (event.allDay) return formatDateKeyLong(event.date);
    return `${formatDateKeyLong(event.date)}, ${event.startTime} to ${event.endTime}`;
  }
  if (event.allDay) return formatDateRangeLong(event.date, event.endDate);
  return `${formatDateKeyLong(event.date)} at ${event.startTime} to ${formatDateKeyLong(
    event.endDate,
  )} at ${event.endTime}`;
}

export function ExternalEventDialog({ event, onClose }: ExternalEventDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const color = event.externalColor ?? 'berry';
  const calendarName = event.externalCalendarName ?? 'Other calendar';
  const location = event.external?.location;
  const recurring = event.external?.recurring === true;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();

    const frame = window.requestAnimationFrame(() => closeRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={`event-dialog external-event-dialog external-color--${color}`}
      aria-labelledby={headingId}
      onCancel={(cancelEvent) => {
        cancelEvent.preventDefault();
        onClose();
      }}
      onClick={(clickEvent) => {
        if (clickEvent.target === dialogRef.current) onClose();
      }}
    >
      <div className="event-dialog__form">
        <header className="event-dialog__header">
          <div>
            <p className="eyebrow">Other calendar</p>
            <h2 id={headingId}>{event.title}</h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="calendar-icon-button event-dialog__close"
            onClick={onClose}
            aria-label="Close event details"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="event-dialog__body">
          <p className="external-event-dialog__calendar">
            <span className="external-event-dialog__swatch" aria-hidden="true" />
            <span className="external-event-dialog__name">{calendarName}</span>
            <span className="external-event-dialog__readonly">
              <Lock size={12} aria-hidden="true" />
              Read-only
            </span>
          </p>

          <p className="event-dialog__source event-dialog__source--external">
            <Lock size={15} aria-hidden="true" />
            <span>
              This event comes from another calendar. To change it, use the calendar app where
              it was added. Changes appear here after a refresh.
            </span>
          </p>

          <dl className="external-event-details">
            <div>
              <dt>
                <CalendarDays size={15} aria-hidden="true" />
                When
              </dt>
              <dd>{describeWhen(event)}</dd>
            </div>
            {recurring && (
              <div>
                <dt>
                  <Repeat2 size={15} aria-hidden="true" />
                  Repeats
                </dt>
                <dd>This date comes from a repeating entry in {calendarName}.</dd>
              </div>
            )}
            {location && (
              <div>
                <dt>
                  <MapPin size={15} aria-hidden="true" />
                  Location
                </dt>
                <dd>{location}</dd>
              </div>
            )}
            {event.notes && (
              <div>
                <dt>
                  <StickyNote size={15} aria-hidden="true" />
                  Notes
                </dt>
                <dd className="external-event-details__notes">{event.notes}</dd>
              </div>
            )}
          </dl>
        </div>

        <footer className="event-dialog__footer">
          <button
            type="button"
            className="button button--primary external-event-dialog__done"
            onClick={onClose}
          >
            Close
          </button>
        </footer>
      </div>
    </dialog>
  );
}
