import { useMemo } from 'react';
import { Plus } from 'lucide-react';
import type { CalendarEvent } from './types';
import {
  WEEKDAY_SHORT,
  formatDateKeyLong,
  formatMonthName,
  formatMonthYearFromKey,
  getDayOfMonth,
  getMonthDays,
  getMonthGrid,
  getWeekdayIndex,
  isSameMonth,
} from './dateUtils';
import {
  describeOccurrenceTime,
  getOccurrenceForDate,
  mapOccurrences,
} from './recurrence';

interface MonthViewProps {
  events: CalendarEvent[];
  anchorKey: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  onEditEvent: (event: CalendarEvent) => void;
  onAddEvent: (dateKey: string) => void;
}

export function MonthView({
  events,
  anchorKey,
  todayKey,
  onSelectDate,
  onEditEvent,
  onAddEvent,
}: MonthViewProps) {
  const days = useMemo(() => getMonthGrid(anchorKey), [anchorKey]);
  const monthDays = useMemo(() => getMonthDays(anchorKey), [anchorKey]);
  const occurrences = useMemo(() => mapOccurrences(events, days), [events, days]);
  const monthEventCount = monthDays.reduce(
    (total, day) => total + (occurrences.get(day)?.length ?? 0),
    0,
  );

  return (
    <div className="month-view">
      <div className="month-weekdays" aria-hidden="true">
        {WEEKDAY_SHORT.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>

      <div
        className="month-grid"
        role="list"
        aria-label={`Month grid for ${formatMonthYearFromKey(anchorKey)}`}
      >
        {days.map((day) => {
          const dayEvents = occurrences.get(day) ?? [];
          const count = dayEvents.length;
          const outside = !isSameMonth(day, anchorKey);
          const isToday = day === todayKey;
          const countLabel = count === 0 ? 'No events' : `${count} ${count === 1 ? 'event' : 'events'}`;

          return (
            <div
              key={day}
              role="listitem"
              className={`month-cell${outside ? ' is-outside' : ''}${isToday ? ' is-today' : ''}`}
            >
              <button
                type="button"
                className="month-cell__date"
                onClick={() => onSelectDate(day)}
                aria-label={`Open ${formatDateKeyLong(day)} in day view. ${countLabel}.`}
              >
                <span className="month-cell__date-number">{getDayOfMonth(day)}</span>
                {count > 0 && (
                  <span className="month-cell__dots" aria-hidden="true">
                    {dayEvents.slice(0, 3).map((event) => (
                      <span
                        key={event.id}
                        className={
                          [
                            event.source === 'google' ? 'is-google' : '',
                            event.source === 'external'
                              ? `is-external external-color--${event.externalColor ?? 'berry'}`
                              : '',
                            event.endDate !== event.date ? 'is-multiday' : '',
                          ]
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                      />
                    ))}
                    {count > 3 && <span className="month-cell__more-dot">+{count - 3}</span>}
                  </span>
                )}
              </button>

              <div className="month-cell__events">
                {dayEvents.slice(0, 2).map((event) => {
                  const occurrence = getOccurrenceForDate(event, day);
                  if (!occurrence) return null;

                  const multiDay = occurrence.totalDays > 1;
                  const continuesBefore =
                    multiDay && !occurrence.isFirstDay && getWeekdayIndex(day) !== 0;
                  const continuesAfter =
                    multiDay && !occurrence.isLastDay && getWeekdayIndex(day) !== 6;
                  const eventClassName = [
                    'month-event',
                    event.source === 'google' ? 'month-event--google' : '',
                    event.source === 'external'
                      ? `month-event--external external-color--${event.externalColor ?? 'berry'}`
                      : '',
                    multiDay ? 'month-event--span' : '',
                    continuesBefore ? 'month-event--continues-before' : '',
                    continuesAfter ? 'month-event--continues-after' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return (
                    <button
                      type="button"
                      key={event.id}
                      className={eventClassName}
                      onClick={() => onEditEvent(event)}
                      aria-label={`${event.source === 'external' ? 'View' : 'Edit'} ${event.title}, ${describeOccurrenceTime(event, occurrence)}`}
                    >
                      <span className="month-event__dot" aria-hidden="true" />
                      {occurrence.isFirstDay && (
                        <span className="month-event__time">
                          {event.allDay ? 'All day' : event.startTime}
                        </span>
                      )}
                      <span className="month-event__title">{event.title}</span>
                    </button>
                  );
                })}
                {count > 2 && (
                  <button
                    type="button"
                    className="month-more"
                    onClick={() => onSelectDate(day)}
                    aria-label={`Show all ${count} events on ${formatDateKeyLong(day)}`}
                  >
                    +{count - 2} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {monthEventCount === 0 && (
        <div className="month-empty">
          <span>No events in {formatMonthName(anchorKey)} yet.</span>
          <button
            type="button"
            className="calendar-text-button"
            onClick={() => onAddEvent(anchorKey)}
          >
            <Plus size={15} aria-hidden="true" />
            Add an event
          </button>
        </div>
      )}
    </div>
  );
}
