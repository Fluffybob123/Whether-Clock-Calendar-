import { Plus } from 'lucide-react';
import type { CalendarEvent } from './types';
import { eventsOnDate } from './recurrence';
import { CalendarEmptyState } from './CalendarEmptyState';
import { EventRow } from './EventRow';

interface DayViewProps {
  events: CalendarEvent[];
  dateKey: string;
  onEditEvent: (event: CalendarEvent) => void;
  onAddEvent: (dateKey: string) => void;
}

export function DayView({ events, dateKey, onEditEvent, onAddEvent }: DayViewProps) {
  const dayEvents = eventsOnDate(events, dateKey);

  if (dayEvents.length === 0) {
    return (
      <div className="day-view">
        <CalendarEmptyState
          title="Nothing planned for this day."
          text="Add an event to give the day a shape, or pick another date."
          actionLabel="Add an event"
          onAction={() => onAddEvent(dateKey)}
        />
      </div>
    );
  }

  return (
    <div className="day-view">
      <p className="day-view__count">
        {dayEvents.length} {dayEvents.length === 1 ? 'event' : 'events'} on this day
      </p>
      <div className="agenda-list">
        {dayEvents.map((event) => (
          <EventRow key={event.id} event={event} dateKey={dateKey} onEdit={onEditEvent} />
        ))}
      </div>
      <button
        type="button"
        className="calendar-add-inline"
        onClick={() => onAddEvent(dateKey)}
      >
        <Plus size={16} aria-hidden="true" />
        Add another event on this day
      </button>
    </div>
  );
}
