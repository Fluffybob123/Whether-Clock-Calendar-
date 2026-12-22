import { useId } from 'react';
import { Link } from 'react-router-dom';
import {
  AlarmClock,
  ArrowUpRight,
  CalendarDays,
  Clock,
  CloudSun,
  Link2,
  ListChecks,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import { TodayTasks } from '../tasks/TodayTasks';
import { TodayWeather } from '../weather/TodayWeather';
import { useCalendarEvents } from '../calendar/CalendarEventsProvider';
import { eventsOnDate, getOccurrenceForDate } from '../calendar/recurrence';
import { toLocalDateKey } from '../calendar/dateUtils';
import { useClockTools } from '../clock/ClockToolsProvider';
import { formatAlarmNext, formatTimerRemaining } from '../clock/timeTools';
import {
  formatClock,
  formatFullDate,
  formatTimeZoneLabel,
  getDayProgress,
  getGreeting,
  getTimeZone,
} from '../../lib/format';
import { useNow } from '../../lib/useNow';
import { usePageTitle } from '../../lib/usePageTitle';
import './today.css';

interface SpaceCard {
  path: string;
  title: string;
  description: string;
  linkLabel: string;
  badge: string;
  tone: 'calendar' | 'tasks' | 'clock' | 'weather';
  icon: LucideIcon;
}

const spaces: SpaceCard[] = [
  {
    path: '/calendar',
    title: 'Calendar',
    description: 'Events, reminders, Google Calendar sync, and other calendars by ICS or CalDAV link.',
    linkLabel: 'Open calendar',
    badge: 'Live now',
    tone: 'calendar',
    icon: CalendarDays,
  },
  {
    path: '/tasks',
    title: 'Tasks',
    description: 'A saved task list with due dates, priorities, lists, repeats, and reminders.',
    linkLabel: 'Open tasks',
    badge: 'On device',
    tone: 'tasks',
    icon: ListChecks,
  },
  {
    path: '/clock',
    title: 'Clock',
    description: 'Local time, alarms, timers, a stopwatch, and saved world clocks.',
    linkLabel: 'Open clock',
    badge: 'Live now',
    tone: 'clock',
    icon: Clock,
  },
  {
    path: '/weather',
    title: 'Weather',
    description: 'Saved places, current conditions, notices, and a 7-day forecast from Open-Meteo.',
    linkLabel: 'Open weather',
    badge: 'Live now',
    tone: 'weather',
    icon: CloudSun,
  },
];

const RING_RADIUS = 70;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const MAX_TODAY_EVENTS = 5;

/** "Today", "Tomorrow", or "Thu, 24 Dec" for the next ring. */
function alarmDayLabel(nextAt: number, nowMs: number): string {
  const full = formatAlarmNext(nextAt, nowMs);
  const lastComma = full.lastIndexOf(', ');
  return lastComma > 0 ? full.slice(0, lastComma) : full;
}

function TodayEvents({ now }: { now: Date }) {
  const { events } = useCalendarEvents();
  const todayKey = toLocalDateKey(now);
  const todayEvents = eventsOnDate(events, todayKey);
  const shown = todayEvents.slice(0, MAX_TODAY_EVENTS);
  const more = todayEvents.length - shown.length;

  return (
    <section className="today-panel" aria-labelledby="today-events-title">
      <div className="today-panel__head">
        <div>
          <p className="eyebrow">Calendar</p>
          <h2 id="today-events-title">Today&rsquo;s events</h2>
        </div>
        <Link to="/calendar" className="today-panel__link">
          Open calendar
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {todayEvents.length === 0 ? (
        <p className="today-panel__empty">
          No events today. <Link to="/calendar">Open Calendar</Link> to add one.
        </p>
      ) : (
        <>
          <ul className="today-event-list">
            {shown.map((event) => {
              const occurrence = getOccurrenceForDate(event, todayKey);
              const continues = occurrence !== null && !occurrence.isFirstDay;
              const timeText =
                event.allDay || continues ? 'All day' : `${event.startTime} – ${event.endTime}`;
              const dotClass =
                event.source === 'google'
                  ? ' today-event__dot--google'
                  : event.source === 'external'
                    ? ' today-event__dot--external'
                    : '';
              return (
                <li key={event.id}>
                  <Link to="/calendar" className="today-event" title={`Open Calendar: ${event.title}`}>
                    <span className={`today-event__dot${dotClass}`} aria-hidden="true" />
                    <span className="today-event__time">{timeText}</span>
                    <span className="today-event__title">
                      {event.title}
                      {event.link ? (
                        <>
                          <Link2 size={13} aria-hidden="true" />
                          <span className="sr-only"> (linked {event.link.kind})</span>
                        </>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {more > 0 ? (
            <Link to="/calendar" className="today-panel__more">
              +{more} more {more === 1 ? 'event' : 'events'} today
            </Link>
          ) : null}
        </>
      )}
    </section>
  );
}

function TodayNextUp() {
  const liveNow = useNow(1000);
  const { alarms, timers } = useClockTools();
  const nowMs = liveNow.getTime();

  const nextAlarm = alarms
    .filter((alarm) => alarm.enabled && alarm.nextAt !== null && alarm.nextAt > nowMs)
    .sort((first, second) => (first.nextAt ?? 0) - (second.nextAt ?? 0))[0];
  const nextTimer = timers
    .filter((timer) => timer.status === 'running' && timer.endsAt !== null && timer.endsAt > nowMs)
    .sort((first, second) => (first.endsAt ?? 0) - (second.endsAt ?? 0))[0];

  const alarmAt = nextAlarm?.nextAt ?? null;
  const timerAt = nextTimer?.endsAt ?? null;
  const showTimer = timerAt !== null && (alarmAt === null || timerAt < alarmAt);

  return (
    <section className="today-panel" aria-labelledby="today-next-title">
      <div className="today-panel__head">
        <div>
          <p className="eyebrow">Clock</p>
          <h2 id="today-next-title">Next alarm or timer</h2>
        </div>
        <Link to="/clock" className="today-panel__link">
          Open clock
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {showTimer && nextTimer && timerAt !== null ? (
        <div className="today-next">
          <span className="today-next__icon" aria-hidden="true">
            <Timer size={22} />
          </span>
          <div className="today-next__text">
            <p className="today-next__kicker">Timer · {nextTimer.label}</p>
            <p className="today-next__value">{formatTimerRemaining(timerAt - nowMs)}</p>
            <p className="today-next__meta">Ends at {formatClock(new Date(timerAt))}</p>
          </div>
        </div>
      ) : nextAlarm && alarmAt !== null ? (
        <div className="today-next">
          <span className="today-next__icon" aria-hidden="true">
            <AlarmClock size={22} />
          </span>
          <div className="today-next__text">
            <p className="today-next__kicker">Alarm · {nextAlarm.label}</p>
            <p className="today-next__value">{formatClock(new Date(alarmAt))}</p>
            <p className="today-next__meta">
              {nextAlarm.snoozed ? 'Snoozed · ' : ''}
              {alarmDayLabel(alarmAt, nowMs)}
            </p>
          </div>
        </div>
      ) : (
        <p className="today-panel__empty">
          No alarms or timers coming up. <Link to="/clock">Open Clock</Link> to set one.
        </p>
      )}
    </section>
  );
}

export function TodayPage() {
  usePageTitle('Today');

  const now = useNow(15_000);
  const greeting = getGreeting(now);
  const timeZoneLabel = formatTimeZoneLabel(getTimeZone());
  const progress = getDayProgress(now);
  const ringOffset = RING_CIRCUMFERENCE * (1 - progress / 100);
  const gradientId = `day-progress-${useId().replace(/:/g, '')}`;

  return (
    <div className="page today-page">
      <PageHeader
        eyebrow={formatFullDate(now)}
        title={`${greeting}.`}
        description="Your time, plans, tasks, and weather, gathered in one calm place."
      />

      <section className="today-hero" aria-label="Local time and day progress">
        <div className="today-hero__content">
          <p className="today-hero__kicker">
            <span className="live-dot" aria-hidden="true" />
            Local time
            <span className="today-hero__sep" aria-hidden="true">
              ·
            </span>
            {timeZoneLabel}
          </p>
          <p className="today-hero__time">
            <time dateTime={now.toISOString()}>{formatClock(now)}</time>
          </p>
          <p className="today-hero__date">{formatFullDate(now, true)}</p>
          <p className="today-hero__note">A quiet moment to plan what comes next.</p>
        </div>

        <div
          className="hero-progress"
          role="img"
          aria-label={`${progress}% of the local day has passed since midnight`}
        >
          <div className="hero-progress__ring" aria-hidden="true">
            <svg viewBox="0 0 160 160" focusable="false">
              <defs>
                <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#F8D27C" />
                  <stop offset="100%" stopColor="#EE9A61" />
                </linearGradient>
              </defs>
              <circle
                cx="80"
                cy="80"
                r={RING_RADIUS}
                fill="none"
                stroke="rgba(255, 255, 255, 0.14)"
                strokeWidth="9"
              />
              <circle
                cx="80"
                cy="80"
                r={RING_RADIUS}
                fill="none"
                stroke={`url(#${gradientId})`}
                strokeWidth="9"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 80 80)"
              />
            </svg>
            <div className="hero-progress__value">
              <strong>{progress}%</strong>
              <span>of the day</span>
            </div>
          </div>
          <p className="hero-progress__caption" aria-hidden="true">
            Since midnight, local time
          </p>
        </div>
      </section>

      <div className="today-panels">
        <TodayEvents now={now} />
        <TodayNextUp />
      </div>

      <TodayWeather now={now} />

      <TodayTasks now={now} />

      <section className="today-spaces" aria-labelledby="spaces-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Your spaces</p>
            <h2 id="spaces-title">Everything in its place.</h2>
          </div>
          <p>Four separate spaces, one calm view. Today brings them together.</p>
        </div>

        <div className="space-grid">
          {spaces.map(({ path, title, description, linkLabel, badge, tone, icon: Icon }) => (
            <Link key={path} to={path} className={`space-card space-card--${tone}`}>
              <div className="space-card__top">
                <span className="space-card__icon" aria-hidden="true">
                  <Icon size={25} strokeWidth={1.9} />
                </span>
                <span className="space-card__badge">{badge}</span>
              </div>
              <div className="space-card__body">
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
              <span className="space-card__link">
                {linkLabel}
                <ArrowUpRight size={16} aria-hidden="true" />
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
