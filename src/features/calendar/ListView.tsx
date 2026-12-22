import { useMemo } from 'react';
import type { CalendarEvent } from './types';
import {
  formatDateKeyLong,
  formatDayMonth,
  formatMonthName,
  formatWeekdayLong,
  getMonthDays,
} from './dateUtils';
import { eventsOnDate } from './recurrence';
import { CalendarEmptyState } from './CalendarEmptyState';
import { EventRow } from './EventRow';

interface ListViewProps {
  events: CalendarEvent[];
  anchorKey: string;
  todayKey: string;
  onSelectDate: (dateKey: string) => void;
  onEditEvent: (event: CalendarEvent) => void;
  onAddEvent: (dateKey: string) => void;
}

export function ListView({
  events,
  anchorKey,
  todayKey,
  onSelectDate,
  onEditEvent,
  onAddEvent,
}: ListViewProps) {
  const monthDays = useMemo(() => getMonthDays(anchorKey), [anchorKey]);
  const groups = useMemo(
    () =>
      monthDays
        .map((date) => ({ date, events: eventsOnDate(events, date) }))
        .filter((group) => group.events.length > 0),
    [events, monthDays],
  );

  if (groups.length === 0) {
    return (
      <div className="list-view">
        <CalendarEmptyState
          title={`No events in ${formatMonthName(anchorKey)}.`}
          text="Add an event to this month, or use the arrows above to look at another month."
          actionLabel="Add an event"
          onAction={() => onAddEvent(anchorKey)}
        />
      </div>
    );
  }

  return (
    <div className="list-view">
      {groups.map(({ date, events: dayEvents }) => {
        const isToday = date === todayKey;
        return (
          <section
            key={date}
            className={`list-day${isToday ? ' is-today' : ''}`}
            aria-labelledby={`list-day-${date}`}
          >
            <button
              type="button"
              className="list-day__date"
              onClick={() => onSelectDate(date)}
              aria-label={`Open ${formatDateKeyLong(date)} in day view`}
            >
              <span className="list-day__weekday">{formatWeekdayLong(date)}</span>
              <span className="list-day__label" id={`list-day-${date}`}>
                {formatDayMonth(date)}
              </span>
              {isToday && <span className="list-day__today">Today</span>}
            </button>

            <div className="agenda-list">
              {dayEvents.map((event) => (
                <EventRow key={event.id} event={event} dateKey={date} onEdit={onEditEvent} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
