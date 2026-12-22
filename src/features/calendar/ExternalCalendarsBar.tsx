import { CalendarDays, CircleAlert, PencilLine, Plus, RefreshCw } from 'lucide-react';
import type { ExternalCalendar } from './types';
import { toLocalDateKey } from './dateUtils';

interface ExternalCalendarsBarProps {
  calendars: ExternalCalendar[];
  eventCounts: Record<string, number>;
  refreshingIds: string[];
  onAdd: () => void;
  onRefreshAll: () => void;
  onRefresh: (id: string) => void;
  onToggle: (id: string, visible: boolean) => void;
  onEdit: (calendar: ExternalCalendar) => void;
}

function formatLastSynced(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(date);
  if (toLocalDateKey(date) === toLocalDateKey(new Date())) return `today at ${time}`;
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(date);
  return `on ${day} at ${time}`;
}

export function ExternalCalendarsBar({
  calendars,
  eventCounts,
  refreshingIds,
  onAdd,
  onRefreshAll,
  onRefresh,
  onToggle,
  onEdit,
}: ExternalCalendarsBarProps) {
  const anyRefreshing = refreshingIds.length > 0;
  const shownCount = calendars.filter((calendar) => calendar.visible).length;

  const summary =
    calendars.length === 0
      ? 'Add an ICS or CalDAV link to see it next to your events. Calendars from links are read-only.'
      : `${shownCount} of ${calendars.length} shown. Calendars from links are read-only.`;

  return (
    <section className="external-bar" aria-label="Other calendars">
      <header className="external-bar__header">
        <span className="external-bar__icon" aria-hidden="true">
          <CalendarDays size={21} strokeWidth={1.9} />
        </span>

        <div className="external-bar__heading">
          <p className="external-bar__title">Other calendars</p>
          <p className="external-bar__status" role="status" aria-live="polite">
            {summary}
          </p>
        </div>

        <div className="external-bar__actions">
          {calendars.length > 0 && (
            <button
              type="button"
              className="button button--secondary"
              onClick={onRefreshAll}
              disabled={anyRefreshing}
            >
              <RefreshCw
                size={15}
                aria-hidden="true"
                className={anyRefreshing ? 'external-bar__spin' : undefined}
              />
              {anyRefreshing ? 'Refreshing…' : 'Refresh all'}
            </button>
          )}
          <button type="button" className="button button--primary" onClick={onAdd}>
            <Plus size={16} aria-hidden="true" />
            Add calendar
          </button>
        </div>
      </header>

      {calendars.length > 0 && (
        <ul className="external-list">
          {calendars.map((calendar) => {
            const refreshing = refreshingIds.includes(calendar.id);
            const count = eventCounts[calendar.id] ?? 0;
            const when = calendar.lastSyncedAt ? formatLastSynced(calendar.lastSyncedAt) : '';
            const countText = `${count} ${count === 1 ? 'event' : 'events'}`;
            let metaText: string;
            if (refreshing) {
              metaText = 'Refreshing…';
            } else if (calendar.lastError) {
              metaText = `${calendar.lastError}${count > 0 ? ' Showing saved events.' : ''}`;
            } else if (calendar.lastSyncedAt) {
              metaText = `${countText} · Updated ${when}`;
            } else {
              metaText = count > 0 ? `${countText} · Not synced yet` : 'Not loaded yet';
            }

            return (
              <li
                key={calendar.id}
                className={`external-item external-color--${calendar.color}${
                  calendar.visible ? '' : ' is-hidden'
                }`}
              >
                <label className="external-item__check">
                  <input
                    type="checkbox"
                    checked={calendar.visible}
                    onChange={(changeEvent) => onToggle(calendar.id, changeEvent.target.checked)}
                    aria-label={`${calendar.visible ? 'Hide' : 'Show'} ${calendar.name} in calendar views`}
                  />
                  <span className="external-item__swatch" aria-hidden="true" />
                </label>

                <div className="external-item__body">
                  <p className="external-item__name">
                    <span className="external-item__title">{calendar.name}</span>
                    <span className="external-item__tag">
                      {calendar.kind === 'ics' ? 'ICS' : 'CalDAV'}
                    </span>
                  </p>
                  <p
                    className={`external-item__meta${calendar.lastError && !refreshing ? ' is-error' : ''}`}
                    role={calendar.lastError && !refreshing ? 'alert' : undefined}
                  >
                    {calendar.lastError && !refreshing && (
                      <CircleAlert size={13} aria-hidden="true" />
                    )}
                    <span>{metaText}</span>
                  </p>
                </div>

                <div className="external-item__actions">
                  <button
                    type="button"
                    className="calendar-icon-button external-item__button"
                    onClick={() => onRefresh(calendar.id)}
                    disabled={refreshing}
                    aria-label={`Refresh ${calendar.name}`}
                    title="Refresh calendar"
                  >
                    <RefreshCw
                      size={16}
                      aria-hidden="true"
                      className={refreshing ? 'external-bar__spin' : undefined}
                    />
                  </button>
                  <button
                    type="button"
                    className="calendar-icon-button external-item__button"
                    onClick={() => onEdit(calendar)}
                    aria-label={`Edit ${calendar.name}`}
                    title="Edit calendar link"
                  >
                    <PencilLine size={16} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
