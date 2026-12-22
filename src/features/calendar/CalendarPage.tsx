import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, TriangleAlert, X } from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import { useNow } from '../../lib/useNow';
import { usePageTitle } from '../../lib/usePageTitle';
import {
  CALENDAR_COLORS,
  type CalendarColorId,
  type CalendarEvent,
  type EventDraft,
  type EventLinkKind,
  type ExternalCalendar,
  type ExternalCalendarInput,
  type ViewMode,
} from './types';
import {
  addDays,
  addMonths,
  formatDateKeyLong,
  formatMonthYearFromKey,
  formatWeekTitle,
  startOfWeek,
  toLocalDateKey,
} from './dateUtils';
import { useCalendarEvents } from './CalendarEventsProvider';
import { useCalendarLinks } from '../links/CalendarLinksProvider';
import { useExternalCalendars } from './useExternalCalendars';
import { useGoogleCalendarSync } from './googleSync';
import { GoogleSyncBar } from './GoogleSyncBar';
import { ExternalCalendarsBar } from './ExternalCalendarsBar';
import { EventDialog } from './EventDialog';
import { CalendarSourceDialog } from './CalendarSourceDialog';
import { ExternalEventDialog } from './ExternalEventDialog';
import { MonthView } from './MonthView';
import { WeekView } from './WeekView';
import { DayView } from './DayView';
import { ListView } from './ListView';
import './calendar.css';

const VIEW_OPTIONS: { value: ViewMode; label: string }[] = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'list', label: 'List' },
];

type DialogState =
  | { mode: 'create'; dateKey: string }
  | { mode: 'edit'; event: CalendarEvent };

type SourceDialogState =
  | { mode: 'add'; initialColor: CalendarColorId }
  | { mode: 'edit'; calendar: ExternalCalendar };

function getPeriodNoun(view: ViewMode): string {
  if (view === 'day') return 'day';
  if (view === 'week') return 'week';
  return 'month';
}

function getPeriodTitle(view: ViewMode, anchorKey: string): string {
  if (view === 'day') return formatDateKeyLong(anchorKey);
  if (view === 'week') return formatWeekTitle(startOfWeek(anchorKey), addDays(startOfWeek(anchorKey), 6));
  return formatMonthYearFromKey(anchorKey);
}

function shiftAnchor(view: ViewMode, anchorKey: string, direction: -1 | 1): string {
  if (view === 'day') return addDays(anchorKey, direction);
  if (view === 'week') return addDays(anchorKey, 7 * direction);
  return addMonths(anchorKey, direction);
}

export function CalendarPage() {
  usePageTitle('Calendar');

  const now = useNow(60_000);
  const todayKey = toLocalDateKey(now);
  const [view, setView] = useState<ViewMode>('month');
  const [anchorKey, setAnchorKey] = useState(() => toLocalDateKey(new Date()));
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [sourceDialog, setSourceDialog] = useState<SourceDialogState | null>(null);
  const [externalEvent, setExternalEvent] = useState<CalendarEvent | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const calendarEvents = useCalendarEvents();
  const { events, storageError, dismissStorageError } = calendarEvents;
  const links = useCalendarLinks();
  const { sync, pendingCount, connect, disconnect, syncNow, saveEvent, deleteEvent } =
    useGoogleCalendarSync(calendarEvents);
  const {
    calendars: externalCalendars,
    visibleEvents: externalEvents,
    eventCounts: externalEventCounts,
    refreshingIds,
    storageError: externalStorageError,
    addCalendar,
    updateCalendar,
    removeCalendar,
    setCalendarVisible,
    refreshCalendar,
    refreshAllCalendars,
    dismissStorageError: dismissExternalStorageError,
  } = useExternalCalendars();

  const allEvents = useMemo(() => [...events, ...externalEvents], [events, externalEvents]);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  function showToast(message: string, durationMs = 3200): void {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), durationMs);
  }

  function openCreate(dateKey: string = anchorKey): void {
    setDialog({ mode: 'create', dateKey });
  }

  function openEvent(event: CalendarEvent): void {
    if (event.source === 'external') {
      setExternalEvent(event);
      return;
    }
    setDialog({ mode: 'edit', event });
  }

  function openDay(dateKey: string): void {
    setAnchorKey(dateKey);
    setView('day');
  }

  async function handleSave(
    draft: EventDraft,
    id?: string,
    pendingLink?: EventLinkKind | null,
  ): Promise<string | null> {
    const beforeIds = new Set(calendarEvents.getEvents().map((event) => event.id));
    const saveError = await saveEvent(draft, id);
    if (saveError) return saveError;
    let savedId: string | null = id ?? null;
    if (!savedId) {
      const created = calendarEvents
        .getEvents()
        .find((event) => !beforeIds.has(event.id) && event.source === 'local');
      savedId = created?.id ?? null;
    }
    let linkError: string | null = null;
    if (savedId && pendingLink) {
      linkError =
        pendingLink === 'alarm'
          ? links.linkAlarmToEvent(savedId)
          : pendingLink === 'task'
            ? links.linkReminderToEvent(savedId)
            : links.linkTimerToEvent(savedId);
    }
    setDialog(null);
    // A saved event stays saved when a link cannot be made, so show that message a little longer.
    showToast(linkError ?? (id ? 'Event updated.' : 'Event added.'), linkError ? 6500 : 3200);
    return null;
  }

  async function handleDelete(id: string): Promise<string | null> {
    const deleteError = await deleteEvent(id);
    if (deleteError) return deleteError;
    setDialog(null);
    showToast('Event deleted.');
    return null;
  }

  function openAddSource(): void {
    const usedColors = new Set(externalCalendars.map((calendar) => calendar.color));
    const initialColor =
      CALENDAR_COLORS.find((color) => !usedColors.has(color.id))?.id ?? 'berry';
    setSourceDialog({ mode: 'add', initialColor });
  }

  function openEditSource(calendar: ExternalCalendar): void {
    setSourceDialog({ mode: 'edit', calendar });
  }

  async function handleSaveSource(input: ExternalCalendarInput): Promise<string | null> {
    if (!sourceDialog) return 'Close this form and try again.';
    const wasEditing = sourceDialog.mode === 'edit';
    const saveError = wasEditing
      ? await updateCalendar(sourceDialog.calendar.id, input)
      : await addCalendar(input);
    if (saveError) return saveError;
    setSourceDialog(null);
    showToast(wasEditing ? 'Calendar updated.' : 'Calendar added.');
    return null;
  }

  async function handleRemoveSource(): Promise<string | null> {
    if (!sourceDialog || sourceDialog.mode !== 'edit') return null;
    const removeError = await removeCalendar(sourceDialog.calendar.id);
    if (removeError) return removeError;
    setSourceDialog(null);
    showToast('Calendar removed.');
    return null;
  }

  const periodNoun = getPeriodNoun(view);
  const dialogEvent =
    dialog?.mode === 'edit'
      ? (events.find((event) => event.id === dialog.event.id) ?? dialog.event)
      : undefined;

  return (
    <div className="page calendar-page">
      <PageHeader
        eyebrow="Calendar"
        title="Your plans, in view."
        description="Add events, set repeats and reminders, and move between day, week, month, and list views. Connect Google Calendar to keep them in sync, or add other calendars with an ICS or CalDAV link."
      >
        <button
          type="button"
          className="button button--primary calendar-add-button"
          onClick={() => openCreate()}
        >
          <Plus size={18} aria-hidden="true" />
          New event
        </button>
      </PageHeader>

      <GoogleSyncBar
        sync={sync}
        pendingCount={pendingCount}
        onConnect={connect}
        onDisconnect={disconnect}
        onSyncNow={syncNow}
      />

      <ExternalCalendarsBar
        calendars={externalCalendars}
        eventCounts={externalEventCounts}
        refreshingIds={refreshingIds}
        onAdd={openAddSource}
        onRefreshAll={() => {
          void refreshAllCalendars();
        }}
        onRefresh={(id) => {
          void refreshCalendar(id);
        }}
        onToggle={setCalendarVisible}
        onEdit={openEditSource}
      />

      <section className="calendar-panel" aria-label="Calendar">
        {storageError && (
          <div className="calendar-alert" role="alert">
            <TriangleAlert size={18} aria-hidden="true" />
            <p>{storageError}</p>
            <button
              type="button"
              className="calendar-alert__dismiss"
              onClick={dismissStorageError}
              aria-label="Dismiss storage message"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {externalStorageError && (
          <div className="calendar-alert" role="alert">
            <TriangleAlert size={18} aria-hidden="true" />
            <p>{externalStorageError}</p>
            <button
              type="button"
              className="calendar-alert__dismiss"
              onClick={dismissExternalStorageError}
              aria-label="Dismiss other calendar message"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="calendar-toolbar">
          <div className="calendar-toolbar__nav" role="group" aria-label={`Move between ${periodNoun}s`}>
            <button
              type="button"
              className="calendar-icon-button"
              onClick={() => setAnchorKey((current) => shiftAnchor(view, current, -1))}
              aria-label={`Previous ${periodNoun}`}
            >
              <ChevronLeft size={19} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="calendar-today-button"
              onClick={() => setAnchorKey(todayKey)}
            >
              Today
            </button>
            <button
              type="button"
              className="calendar-icon-button"
              onClick={() => setAnchorKey((current) => shiftAnchor(view, current, 1))}
              aria-label={`Next ${periodNoun}`}
            >
              <ChevronRight size={19} aria-hidden="true" />
            </button>
          </div>

          <h2 className="calendar-toolbar__title">{getPeriodTitle(view, anchorKey)}</h2>

          <div className="view-switch" role="group" aria-label="Calendar view">
            {VIEW_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`view-switch__button${view === option.value ? ' is-active' : ''}`}
                aria-pressed={view === option.value}
                onClick={() => setView(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="calendar-body">
          {view === 'month' && (
            <MonthView
              events={allEvents}
              anchorKey={anchorKey}
              todayKey={todayKey}
              onSelectDate={openDay}
              onEditEvent={openEvent}
              onAddEvent={openCreate}
            />
          )}
          {view === 'week' && (
            <WeekView
              events={allEvents}
              anchorKey={anchorKey}
              todayKey={todayKey}
              onSelectDate={openDay}
              onEditEvent={openEvent}
            />
          )}
          {view === 'day' && (
            <DayView
              events={allEvents}
              dateKey={anchorKey}
              onEditEvent={openEvent}
              onAddEvent={openCreate}
            />
          )}
          {view === 'list' && (
            <ListView
              events={allEvents}
              anchorKey={anchorKey}
              todayKey={todayKey}
              onSelectDate={openDay}
              onEditEvent={openEvent}
              onAddEvent={openCreate}
            />
          )}
        </div>
      </section>

      {dialog && (
        <EventDialog
          key={dialog.mode === 'edit' ? dialog.event.id : `new-${dialog.dateKey}`}
          mode={dialog.mode}
          event={dialogEvent}
          initialDate={dialog.mode === 'edit' ? dialog.event.date : dialog.dateKey}
          now={now}
          onClose={() => setDialog(null)}
          onSave={handleSave}
          onDelete={handleDelete}
        />
      )}

      {sourceDialog && (
        <CalendarSourceDialog
          key={sourceDialog.mode === 'edit' ? sourceDialog.calendar.id : `new-${sourceDialog.initialColor}`}
          mode={sourceDialog.mode}
          calendar={sourceDialog.mode === 'edit' ? sourceDialog.calendar : undefined}
          initialColor={sourceDialog.mode === 'add' ? sourceDialog.initialColor : undefined}
          onClose={() => setSourceDialog(null)}
          onSave={handleSaveSource}
          onRemove={sourceDialog.mode === 'edit' ? handleRemoveSource : undefined}
        />
      )}

      {externalEvent && (
        <ExternalEventDialog
          key={externalEvent.id}
          event={externalEvent}
          onClose={() => setExternalEvent(null)}
        />
      )}

      <div className={`calendar-toast${toast ? ' is-visible' : ''}`} role="status" aria-live="polite">
        {toast ?? ''}
      </div>
    </div>
  );
}
