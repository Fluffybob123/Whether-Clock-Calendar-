export type DayPhase = 'day' | 'dusk' | 'night';

export interface ZoneSnapshot {
  /** Local time in the zone as HH:mm. */
  time: string;
  /** Seconds as two digits, shown smaller beside the time. */
  seconds: string;
  /** Example: Tuesday, 22 December 2026. */
  dateText: string;
  /** Example: Asia/Tokyo with underscores changed to spaces. */
  zoneText: string;
  /** Example: UTC+09:00. */
  offsetLabel: string;
  /** Difference from the device's local time in minutes. Positive means ahead. */
  diffMinutes: number;
  /** Example: 14 hours ahead of you. */
  diffText: string;
  /** Tomorrow, Yesterday, or a day count when the date differs from the device date. */
  dayTag: string | null;
  phase: DayPhase;
  dateKey: string;
}

interface ZoneFormatters {
  numeric: Intl.DateTimeFormat;
  date: Intl.DateTimeFormat;
}

const formatterCache = new Map<string, ZoneFormatters>();

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function getFormatters(timeZone: string): ZoneFormatters {
  let formatters = formatterCache.get(timeZone);
  if (!formatters) {
    formatters = {
      numeric: new Intl.DateTimeFormat('en-GB', {
        timeZone,
        day: 'numeric',
        month: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      }),
      date: new Intl.DateTimeFormat('en-GB', {
        timeZone,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    };
    formatterCache.set(timeZone, formatters);
  }
  return formatters;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  return `UTC${sign}${pad2(Math.floor(absolute / 60))}:${pad2(absolute % 60)}`;
}

export function formatTimeDifference(diffMinutes: number): string {
  if (diffMinutes === 0) return 'Same time as you';
  const direction = diffMinutes > 0 ? 'ahead of you' : 'behind you';
  const absolute = Math.abs(diffMinutes);
  const hours = Math.floor(absolute / 60);
  const minutes = absolute % 60;
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  if (minutes > 0) parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
  return `${parts.join(' ')} ${direction}`;
}

/** Reads the date, time, offset, and day phase for one time zone at one moment. */
export function getZoneSnapshot(date: Date, timeZone: string): ZoneSnapshot {
  const formatters = getFormatters(timeZone);
  const parts: Record<string, string> = {};
  for (const part of formatters.numeric.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }

  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second);

  const dateKey = `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
  const dateText = formatters.date.format(date);

  // The zone's offset at this moment, without the milliseconds in the source date.
  const wholeSecondMs = Math.floor(date.getTime() / 1000) * 1000;
  const offsetMinutes = Math.round(
    (Date.UTC(year, month - 1, day, hour, minute, second) - wholeSecondMs) / 60_000,
  );
  const localOffsetMinutes = -date.getTimezoneOffset();
  const diffMinutes = offsetMinutes - localOffsetMinutes;

  const targetMidnight = Date.UTC(year, month - 1, day);
  const localMidnight = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const dayDelta = Math.round((targetMidnight - localMidnight) / 86_400_000);
  let dayTag: string | null = null;
  if (dayDelta === 1) dayTag = 'Tomorrow';
  else if (dayDelta === -1) dayTag = 'Yesterday';
  else if (dayDelta > 1) dayTag = `In ${dayDelta} days`;
  else if (dayDelta < -1) dayTag = `${Math.abs(dayDelta)} days ago`;

  const phase: DayPhase =
    hour >= 6 && hour < 18 ? 'day' : hour >= 18 && hour < 21 ? 'dusk' : 'night';

  return {
    time: `${pad2(hour)}:${pad2(minute)}`,
    seconds: pad2(second),
    dateText,
    zoneText: timeZone.replace(/_/g, ' '),
    offsetLabel: formatUtcOffset(offsetMinutes),
    diffMinutes,
    diffText: formatTimeDifference(diffMinutes),
    dayTag,
    phase,
    dateKey,
  };
}
