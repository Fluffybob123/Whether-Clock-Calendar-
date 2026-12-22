import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react';
import { useCalendarEvents } from '../calendar/CalendarEventsProvider';
import type { CalendarEvent, EventLink } from '../calendar/types';
import { useClockTools } from '../clock/ClockToolsProvider';
import { useTasks } from '../tasks/TasksProvider';
import {
  LINK_MESSAGES,
  buildAlarmForEvent,
  buildEventForAlarm,
  buildEventForTask,
  buildTaskForEvent,
  buildTimerForEvent,
  reconcileLinks,
} from './linkSync';

export interface CalendarLinksApi {
  /** Adds or removes the calendar event that shows an alarm. */
  setAlarmShownOnCalendar: (alarmId: string, show: boolean) => string | null;
  /** Adds or removes the calendar event that shows a task. */
  setTaskShownOnCalendar: (taskId: string, show: boolean) => string | null;
  /** Creates an alarm at the event's time and links it to the event. */
  linkAlarmToEvent: (eventId: string) => string | null;
  /** Creates a task reminder at the event's time and links it to the event. */
  linkReminderToEvent: (eventId: string) => string | null;
  /** Starts a timer that ends at the event's start time and links it to the event. */
  linkTimerToEvent: (eventId: string) => string | null;
  /** Removes the link. The event and the alarm, task, or timer both stay. */
  unlinkEvent: (eventId: string) => string | null;
  dismissLinkNote: (kind: 'alarm' | 'task', id: string) => void;
}

const CalendarLinksContext = createContext<CalendarLinksApi | null>(null);

/**
 * Keeps calendar events in step with the alarms, tasks, and timers linked to
 * them. It sits inside the calendar, clock, and task providers and owns every
 * cross-feature link change, so the providers stay independent.
 */
export function CalendarLinksProvider({ children }: { children: ReactNode }) {
  const calendar = useCalendarEvents();
  const clock = useClockTools();
  const taskApi = useTasks();
  const { events } = calendar;
  const { alarms, timers } = clock;
  const { tasks } = taskApi;

  const apiRef = useRef({ calendar, clock, taskApi });
  apiRef.current = { calendar, clock, taskApi };

  // Keep every linked pair in step after any change to events, alarms, tasks, or timers.
  useEffect(() => {
    const { calendar: cal, clock: clk, taskApi: tsk } = apiRef.current;
    const result = reconcileLinks({
      events: cal.events,
      alarms: clk.alarms,
      tasks: tsk.tasks,
      timers: clk.timers,
      nowMs: Date.now(),
    });
    if (result.eventsChanged) cal.applyEvents(result.events);
    if (result.alarmsChanged) clk.replaceAlarms(result.alarms);
    if (result.tasksChanged) tsk.replaceTasks(result.tasks);
    if (result.timersChanged) clk.replaceTimers(result.timers);
  }, [events, alarms, tasks, timers]);

  const value = useMemo<CalendarLinksApi>(() => {
    function findEvent(eventId: string): CalendarEvent | undefined {
      return apiRef.current.calendar.getEvents().find((event) => event.id === eventId);
    }

    function setEventLink(eventId: string, link: EventLink): string | null {
      const cal = apiRef.current.calendar;
      return cal.applyEvents(
        cal.getEvents().map((event) => (event.id === eventId ? { ...event, link } : event)),
      );
    }

    function checkEventForLink(eventId: string): { event: CalendarEvent | null; error: string | null } {
      const event = findEvent(eventId);
      if (!event) return { event: null, error: LINK_MESSAGES.missingEvent };
      if (event.source !== 'local') return { event: null, error: LINK_MESSAGES.needsLocal };
      if (event.link) return { event: null, error: LINK_MESSAGES.alreadyLinked };
      return { event, error: null };
    }

    function removeEventById(eventId: string): string | null {
      const cal = apiRef.current.calendar;
      return cal.applyEvents(cal.getEvents().filter((event) => event.id !== eventId));
    }

    return {
      setAlarmShownOnCalendar(alarmId, show) {
        const { calendar: cal, clock: clk } = apiRef.current;
        const alarm = clk.alarms.find((item) => item.id === alarmId);
        if (!alarm) return LINK_MESSAGES.missingAlarm;
        if (!show) {
          if (alarm.calendarEventId) {
            const eventError = removeEventById(alarm.calendarEventId);
            if (eventError) return eventError;
          }
          return clk.replaceAlarms(
            clk.alarms.map((item) =>
              item.id === alarmId ? { ...item, calendarEventId: null, calendarLinkNote: null } : item,
            ),
          );
        }
        if (alarm.calendarEventId) return null;
        if (!alarm.enabled || alarm.nextAt === null) return LINK_MESSAGES.alarmOff;
        const event = buildEventForAlarm(alarm);
        if (!event) return LINK_MESSAGES.alarmLate;
        const eventError = cal.applyEvents([...cal.getEvents(), event]);
        if (eventError) return eventError;
        const alarmError = clk.replaceAlarms(
          clk.alarms.map((item) =>
            item.id === alarmId ? { ...item, calendarEventId: event.id } : item,
          ),
        );
        if (alarmError) {
          removeEventById(event.id);
          return alarmError;
        }
        return null;
      },

      setTaskShownOnCalendar(taskId, show) {
        const { calendar: cal, taskApi: tsk } = apiRef.current;
        const task = tsk.tasks.find((item) => item.id === taskId);
        if (!task) return LINK_MESSAGES.missingTask;
        if (!show) {
          if (task.calendarEventId) {
            const eventError = removeEventById(task.calendarEventId);
            if (eventError) return eventError;
          }
          return tsk.replaceTasks(
            tsk.tasks.map((item) =>
              item.id === taskId ? { ...item, calendarEventId: null, calendarLinkNote: null } : item,
            ),
          );
        }
        if (task.calendarEventId) return null;
        if (task.done) return LINK_MESSAGES.taskDone;
        const event = buildEventForTask(task);
        if (!event) return LINK_MESSAGES.taskLate;
        const eventError = cal.applyEvents([...cal.getEvents(), event]);
        if (eventError) return eventError;
        const taskError = tsk.replaceTasks(
          tsk.tasks.map((item) =>
            item.id === taskId ? { ...item, calendarEventId: event.id } : item,
          ),
        );
        if (taskError) {
          removeEventById(event.id);
          return taskError;
        }
        return null;
      },

      linkAlarmToEvent(eventId) {
        const { clock: clk } = apiRef.current;
        const check = checkEventForLink(eventId);
        if (check.error || !check.event) return check.error;
        const built = buildAlarmForEvent(check.event, Date.now());
        if (built.error || !built.value) return built.error;
        const alarm = built.value;
        const alarmError = clk.replaceAlarms([...clk.alarms, alarm]);
        if (alarmError) return alarmError;
        const eventError = setEventLink(eventId, { kind: 'alarm', id: alarm.id });
        if (eventError) {
          clk.replaceAlarms(clk.alarms);
          return eventError;
        }
        return null;
      },

      linkReminderToEvent(eventId) {
        const { taskApi: tsk } = apiRef.current;
        const check = checkEventForLink(eventId);
        if (check.error || !check.event) return check.error;
        const built = buildTaskForEvent(check.event);
        if (built.error || !built.value) return built.error;
        const task = built.value;
        const taskError = tsk.replaceTasks([...tsk.tasks, task]);
        if (taskError) return taskError;
        const eventError = setEventLink(eventId, { kind: 'task', id: task.id });
        if (eventError) {
          tsk.replaceTasks(tsk.tasks);
          return eventError;
        }
        return null;
      },

      linkTimerToEvent(eventId) {
        const { clock: clk } = apiRef.current;
        const check = checkEventForLink(eventId);
        if (check.error || !check.event) return check.error;
        const built = buildTimerForEvent(check.event, Date.now());
        if (built.error || !built.value) return built.error;
        const timer = built.value;
        const timerError = clk.replaceTimers([...clk.timers, timer]);
        if (timerError) return timerError;
        const eventError = setEventLink(eventId, { kind: 'timer', id: timer.id });
        if (eventError) {
          clk.replaceTimers(clk.timers);
          return eventError;
        }
        return null;
      },

      unlinkEvent(eventId) {
        const { clock: clk, taskApi: tsk } = apiRef.current;
        const event = findEvent(eventId);
        if (!event) return LINK_MESSAGES.missingEvent;
        const link = event.link;
        if (!link) return null;
        if (link.kind === 'alarm') {
          const alarmError = clk.replaceAlarms(
            clk.alarms.map((alarm) =>
              alarm.id === link.id && alarm.calendarEventId === eventId
                ? { ...alarm, calendarEventId: null }
                : alarm,
            ),
          );
          if (alarmError) return alarmError;
        } else if (link.kind === 'task') {
          const taskError = tsk.replaceTasks(
            tsk.tasks.map((task) =>
              task.id === link.id && task.calendarEventId === eventId
                ? { ...task, calendarEventId: null }
                : task,
            ),
          );
          if (taskError) return taskError;
        } else {
          const timerError = clk.replaceTimers(
            clk.timers.map((timer) =>
              timer.id === link.id && timer.eventId === eventId ? { ...timer, eventId: null } : timer,
            ),
          );
          if (timerError) return timerError;
        }
        const cal = apiRef.current.calendar;
        return cal.applyEvents(
          cal.getEvents().map((item) =>
            item.id === eventId ? { ...item, link: undefined } : item,
          ),
        );
      },

      dismissLinkNote(kind, id) {
        const { clock: clk, taskApi: tsk } = apiRef.current;
        if (kind === 'alarm') {
          clk.replaceAlarms(
            clk.alarms.map((alarm) =>
              alarm.id === id ? { ...alarm, calendarLinkNote: null } : alarm,
            ),
          );
        } else {
          tsk.replaceTasks(
            tsk.tasks.map((task) =>
              task.id === id ? { ...task, calendarLinkNote: null } : task,
            ),
          );
        }
      },
    };
  }, []);

  return <CalendarLinksContext.Provider value={value}>{children}</CalendarLinksContext.Provider>;
}

export function useCalendarLinks(): CalendarLinksApi {
  const context = useContext(CalendarLinksContext);
  if (!context) throw new Error('useCalendarLinks must be used inside CalendarLinksProvider.');
  return context;
}
