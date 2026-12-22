import { useMemo } from 'react';
import { Bell, Link2, Lock, Repeat2 } from 'lucide-react';
import type { CalendarEvent } from './types';
import {
  formatDateKeyLong,
  formatDateRangeShort,
  formatWeekdayShort,
  getDayOfMonth,
  getWeekDays,
  getWeekdayIndex,
} from './dateUtils';
import {
  describeOccurrenceTime,
  getOccurrenceForDate,
  mapOccurrences,
} from './recurrence';

interface WeekViewProps {
  events: CalendarEvent[];
  anchorKey: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  onEditEvent: (event: CalendarEvent) => void;
}

export function WeekView({
  events,
  anchorKey,
  todayKey,
  onSelectDate,
  onEditEvent,
}: WeekViewProps) {
  const days = useMemo(() => getWeekDays(anchorKey), [anchorKey]);
  const occurrences = useMemo(() => mapOccurrences(events, days), [events, days]);

  return (
    <div className="week-view" role="list" aria-label="Week view">
      {days.map((day) => {
        const dayEvents = occurrences.get(day) ?? [];
        const isToday = day === todayKey;

        return (
          <div
            key={day}
            role="listitem"
            className={`week-day${isToday ? ' is-today' : ''}`}
          >
            <button
              type="button"
              className="week-day__header"
              onClick={() => onSelectDate(day)}
              aria-label={`Open ${formatDateKeyLong(day)} in day view`}
            >
              <span className="week-day__name">{formatWeekdayShort(day)}</span>
              <span className="week-day__num">{getDayOfMonth(day)}</span>
            </button>

            <div className="week-day__events">
              {dayEvents.length === 0 ? (
                <p className="week-day__free">Free</p>
              ) : (
                dayEvents.map((event) => {
                  const occurrence = getOccurrenceForDate(event, day);
                  if (!occurrence) return null;

                  const multiDay = occurrence.totalDays > 1;
                  const continuesBefore =
                    multiDay && !occurrence.isFirstDay && getWeekdayIndex(day) !== 0;
                  const continuesAfter =
                    multiDay && !occurrence.isLastDay && getWeekdayIndex(day) !== 6;
                  const eventClassName = [
                    'week-event',
                    event.source === 'google' ? 'week-event--google' : '',
                    event.source === 'external'
                      ? `week-event--external external-color--${event.externalColor ?? 'berry'}`
                      : '',
                    multiDay ? 'week-event--span' : '',
                    continuesBefore ? 'week-event--continues-before' : '',
                    continuesAfter ? 'week-event--continues-after' : '',
                  ]
                    .filter(Boolean)
                    .join(' ');

                  let timeText: string;
                  if (occurrence.isFirstDay) {
                    timeText = event.allDay ? 'All day' : `${event.startTime}–${event.endTime}`;
                  } else {
                    timeText = `Day ${occurrence.dayIndex + 1} of ${occurrence.totalDays}`;
                  }

                  let spanText: string | null = null;
                  if (multiDay) {
                    spanText = formatDateRangeShort(occurrence.startDate, occurrence.endDate);
                    if (!event.allDay && occurrence.isLastDay) {
                      spanText += ` · ends ${event.endTime}`;
                    }
                  }

                  return (
                    <button
                      type="button"
                      key={event.id}
                      className={eventClassName}
                      onClick={() => onEditEvent(event)}
                      aria-label={`${event.source === 'external' ? 'View' : 'Edit'} ${event.title}, ${describeOccurrenceTime(event, occurrence)}`}
                    >
                      <span className="week-event__time">{timeText}</span>
                      {spanText && <span className="week-event__span">{spanText}</span>}
                      <span className="week-event__title">{event.title}</span>
                      {(event.repeat !== 'none' ||
                        event.reminders.length > 0 ||
                        event.source === 'external' ||
                        Boolean(event.link)) && (
                        <span className="week-event__flags" aria-hidden="true">
                          {event.source === 'external' && <Lock size={12} />}
                          {event.link && <Link2 size={12} />}
                          {event.repeat !== 'none' && <Repeat2 size={12} />}
                          {event.reminders.length > 0 && <Bell size={12} />}
                        </span>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
