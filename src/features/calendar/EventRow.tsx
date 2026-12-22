import { Bell, CalendarDays, Cloud, Eye, Link2, Lock, PencilLine, Repeat2 } from 'lucide-react';
import type { CalendarEvent } from './types';
import { formatDateRangeShort } from './dateUtils';
import { formatReminderSummary } from './reminders';
import {
  describeOccurrenceTime,
  getOccurrenceForDate,
  repeatLabel,
} from './recurrence';

interface EventRowProps {
  event: CalendarEvent;
  dateKey: string;
  onEdit: (event: CalendarEvent) => void;
}

export function EventRow({ event, dateKey, onEdit }: EventRowProps) {
  const occurrence = getOccurrenceForDate(event, dateKey);
  if (!occurrence) return null;

  const multiDay = occurrence.totalDays > 1;
  const hasRepeat = event.repeat !== 'none';
  const hasReminders = event.reminders.length > 0;
  const isGoogle = event.source === 'google';
  const isExternal = event.source === 'external';
  const externalColor = event.externalColor ?? 'berry';
  const linkLabel = event.link
    ? event.link.kind === 'alarm'
      ? 'alarm'
      : event.link.kind === 'task'
        ? 'task'
        : 'timer'
    : null;
  const hasMeta = multiDay || hasRepeat || hasReminders || isGoogle || isExternal || linkLabel !== null;
  const dayNumber = occurrence.dayIndex + 1;

  return (
    <button
      type="button"
      className={`agenda-event${isGoogle ? ' agenda-event--google' : ''}${
        isExternal ? ` agenda-event--external external-color--${externalColor}` : ''
      }`}
      onClick={() => onEdit(event)}
      aria-label={`${isExternal ? 'View' : 'Edit'} ${event.title}, ${describeOccurrenceTime(event, occurrence)}${
        linkLabel ? `, linked to a${linkLabel === 'alarm' ? 'n' : ''} ${linkLabel}` : ''
      }`}
    >
      <span className="agenda-event__time">
        {event.allDay ? (
          occurrence.isFirstDay ? (
            <span className="agenda-event__start agenda-event__start--allday">All day</span>
          ) : (
            <>
              <span className="agenda-event__start agenda-event__start--allday">
                Day {dayNumber}
              </span>
              <span className="agenda-event__end">of {occurrence.totalDays}</span>
            </>
          )
        ) : occurrence.isFirstDay ? (
          <>
            <span className="agenda-event__start">{event.startTime}</span>
            <span className="agenda-event__end">to {event.endTime}</span>
          </>
        ) : (
          <>
            <span className="agenda-event__start agenda-event__start--allday">
              Day {dayNumber}
            </span>
            <span className="agenda-event__end">
              {occurrence.isLastDay ? `ends ${event.endTime}` : `of ${occurrence.totalDays}`}
            </span>
          </>
        )}
      </span>

      <span className="agenda-event__body">
        <span className="agenda-event__title">{event.title}</span>
        {hasMeta && (
          <span className="agenda-event__meta">
            {isGoogle && (
              <span className="agenda-event__google">
                <Cloud size={13} aria-hidden="true" />
                From Google
              </span>
            )}
            {isExternal && (
              <span className="agenda-event__external">
                <Lock size={13} aria-hidden="true" />
                {event.externalCalendarName ?? 'Other calendar'} · Read-only
              </span>
            )}
            {multiDay && (
              <span className="agenda-event__range">
                <CalendarDays size={13} aria-hidden="true" />
                {formatDateRangeShort(occurrence.startDate, occurrence.endDate)}
              </span>
            )}
            {hasRepeat && (
              <span>
                <Repeat2 size={13} aria-hidden="true" />
                {repeatLabel(event.repeat)}
              </span>
            )}
            {hasReminders && (
              <span>
                <Bell size={13} aria-hidden="true" />
                {formatReminderSummary(event.reminders)}
              </span>
            )}
            {linkLabel && (
              <span className="agenda-event__link">
                <Link2 size={13} aria-hidden="true" />
                Linked {linkLabel}
              </span>
            )}
          </span>
        )}
        {event.notes && <span className="agenda-event__notes">{event.notes}</span>}
      </span>

      <span className="agenda-event__edit" aria-hidden="true">
        {isExternal ? <Eye size={15} /> : <PencilLine size={15} />}
      </span>
    </button>
  );
}
