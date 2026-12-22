const LOCALE = 'en-GB';

const shortTime = new Intl.DateTimeFormat(LOCALE, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const fullTime = new Intl.DateTimeFormat(LOCALE, {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

const fullDate = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

const fullDateWithYear = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const monthShort = new Intl.DateTimeFormat(LOCALE, { month: 'short' });
const monthYear = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric' });
const zoneName = new Intl.DateTimeFormat(LOCALE, { timeZoneName: 'short' });

export function formatClock(date: Date, options: { seconds?: boolean } = {}): string {
  return (options.seconds ? fullTime : shortTime).format(date);
}

export function formatFullDate(date: Date, includeYear = false): string {
  return (includeYear ? fullDateWithYear : fullDate).format(date);
}

export function formatMonthShort(date: Date): string {
  return monthShort.format(date).toUpperCase();
}

export function formatDayOfMonth(date: Date): string {
  return String(date.getDate());
}

export function formatMonthYear(date: Date): string {
  return monthYear.format(date);
}

export function getGreeting(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function getDayProgress(date: Date): number {
  const minutesSinceMidnight =
    date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
  return Math.min(100, Math.max(0, Math.round((minutesSinceMidnight / 1440) * 100)));
}

export function getTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local time';
}

export function formatTimeZoneLabel(timeZone: string): string {
  return timeZone.replace(/_/g, ' ');
}

export function getTimeZoneAbbreviation(date: Date): string {
  return zoneName.formatToParts(date).find((part) => part.type === 'timeZoneName')?.value ?? '';
}
