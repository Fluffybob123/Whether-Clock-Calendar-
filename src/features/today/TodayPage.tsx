import { useId } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  CalendarDays,
  Clock,
  CloudSun,
  ListChecks,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import { TodayTasks } from '../tasks/TodayTasks';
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
    description: 'Saved places, current conditions, and a 7-day forecast from Open-Meteo.',
    linkLabel: 'Open weather',
    badge: 'Live now',
    tone: 'weather',
    icon: CloudSun,
  },
];

const RING_RADIUS = 70;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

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
