import {
  addDays,
  daysBetween,
  daysInMonth,
  getDayOfMonth,
  getMonthOfYear,
  getWeekdayIndex,
  getYear,
  isDateKey,
  toLocalDateKey,
} from './dateUtils';

/** One concrete occurrence read from an ICS file or CalDAV response. */
export interface ParsedIcsEvent {
  /** Stable within one calendar, used to build the app event id. */
  sourceKey: string;
  uid: string;
  title: string;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
  notes: string;
  location?: string;
  recurring: boolean;
}

export interface ParsedIcsCalendar {
  calendarName: string | null;
  events: ParsedIcsEvent[];
}

export interface ParseIcsOptions {
  now?: Date;
  /** Repeating events are expanded from this many days back. */
  pastDays?: number;
  /** Repeating events are expanded up to this many days ahead. */
  futureDays?: number;
  maxEvents?: number;
}

const DAY_MS = 86_400_000;
const DEFAULT_PAST_DAYS = 30;
const DEFAULT_FUTURE_DAYS = 365;
const DEFAULT_MAX_EVENTS = 12_000;
const MAX_OCCURRENCES_PER_EVENT = 1_500;
const MAX_PERIOD_STEPS = 100_000;

const WEEKDAY_CODES: Record<string, number> = {
  MO: 0,
  TU: 1,
  WE: 2,
  TH: 3,
  FR: 4,
  SA: 5,
  SU: 6,
};

interface ContentLine {
  name: string;
  params: Record<string, string>;
  value: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function formatMinutes(totalMinutes: number): string {
  return `${pad2(Math.floor(totalMinutes / 60))}:${pad2(totalMinutes % 60)}`;
}

function dateKeyFromParts(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseContentLine(line: string): ContentLine | null {
  let inQuotes = false;
  let colon = -1;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') inQuotes = !inQuotes;
    else if (char === ':' && !inQuotes) {
      colon = index;
      break;
    }
  }
  if (colon <= 0) return null;

  const head = line.slice(0, colon);
  const value = line.slice(colon + 1);
  const parts: string[] = [];
  let current = '';
  inQuotes = false;
  for (const char of head) {
    if (char === '"') {
      inQuotes = !inQuotes;
      current += char;
    } else if (char === ';' && !inQuotes) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);

  const name = (parts.shift() ?? '').trim().toUpperCase();
  if (!name) return null;

  const params: Record<string, string> = {};
  for (const part of parts) {
    const equals = part.indexOf('=');
    if (equals <= 0) continue;
    const key = part.slice(0, equals).trim().toUpperCase();
    let paramValue = part.slice(equals + 1).trim();
    if (paramValue.length >= 2 && paramValue.startsWith('"') && paramValue.endsWith('"')) {
      paramValue = paramValue.slice(1, -1);
    }
    params[key] = paramValue;
  }

  return { name, params, value };
}

function extractComponents(lines: string[]): {
  calendarLines: ContentLine[];
  rawEvents: ContentLine[][];
} {
  const stack: string[] = [];
  const calendarLines: ContentLine[] = [];
  const rawEvents: ContentLine[][] = [];
  let current: ContentLine[] | null = null;

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const line = parseContentLine(rawLine);
    if (!line) continue;

    if (line.name === 'BEGIN') {
      const component = line.value.trim().toUpperCase();
      stack.push(component);
      if (component === 'VEVENT' && !current) current = [];
      continue;
    }

    if (line.name === 'END') {
      const component = line.value.trim().toUpperCase();
      const popped = stack.pop();
      if (current && (component === 'VEVENT' || popped === 'VEVENT')) {
        rawEvents.push(current);
        current = null;
      }
      continue;
    }

    const parent = stack[stack.length - 1];
    if (current) {
      // Only keep properties that belong directly to VEVENT. VALARM fields are skipped.
      if (parent === 'VEVENT') current.push(line);
    } else if (parent === 'VCALENDAR') {
      calendarLines.push(line);
    }
  }

  return { calendarLines, rawEvents };
}

function findProp(props: ContentLine[], name: string): ContentLine | undefined {
  return props.find((prop) => prop.name === name);
}

function findProps(props: ContentLine[], name: string): ContentLine[] {
  return props.filter((prop) => prop.name === name);
}

function unescapeText(value: string): string {
  return value.replace(/\\([\\,;nN])/g, (_, char: string) =>
    char === 'n' || char === 'N' ? '\n' : char,
  );
}

/* ---------- Time zones and dates ---------- */

type ZoneMode = { kind: 'floating' } | { kind: 'utc' } | { kind: 'iana'; tzid: string };

interface ParsedDateValue {
  allDay: boolean;
  dateKey: string;
  time: string;
  hour: number;
  minute: number;
  second: number;
  zone: ZoneMode;
  instantMs: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function isValidTimeZone(tzid: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tzid });
    return true;
  } catch {
    return false;
  }
}

function getZoneFormatter(tzid: string): Intl.DateTimeFormat {
  let formatter = formatterCache.get(tzid);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: tzid,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatterCache.set(tzid, formatter);
  }
  return formatter;
}

interface ZoneParts {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function partsFromInstantInZone(instantMs: number, tzid: string): ZoneParts {
  const parts: Record<string, string> = {};
  for (const part of getZoneFormatter(tzid).formatToParts(new Date(instantMs))) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second);
  return {
    dateKey: `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`,
    year,
    month,
    day,
    hour,
    minute,
    second,
  };
}

function zoneOffsetMs(instantMs: number, tzid: string): number {
  const parts = partsFromInstantInZone(instantMs, tzid);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/** Converts a wall time in an IANA zone to a UTC instant, adjusting once for daylight saving. */
function zonedWallToUtcMs(
  year: number,
  monthIndex: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  tzid: string,
): number {
  const target = Date.UTC(year, monthIndex, day, hour, minute, second);
  const firstGuess = target - zoneOffsetMs(target, tzid);
  const adjusted = target - zoneOffsetMs(firstGuess, tzid);
  return adjusted;
}

function parseDateValue(
  value: string,
  params: Record<string, string> = {},
): ParsedDateValue | null {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/i.exec(value.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dateKey = `${match[1]}-${match[2]}-${match[3]}`;
  if (!isDateKey(dateKey)) return null;

  if (match[4] === undefined) {
    return {
      allDay: true,
      dateKey,
      time: '',
      hour: 0,
      minute: 0,
      second: 0,
      zone: { kind: 'floating' },
      instantMs: Date.UTC(year, month - 1, day),
    };
  }

  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Math.min(Number(match[6] ?? '0'), 59);
  if (hour > 23 || minute > 59) return null;

  const time = `${match[4]}:${match[5]}`;
  const isUtc = match[7] !== undefined;
  const tzid = params.TZID?.trim();

  if (isUtc) {
    return {
      allDay: false,
      dateKey,
      time,
      hour,
      minute,
      second,
      zone: { kind: 'utc' },
      instantMs: Date.UTC(year, month - 1, day, hour, minute, second),
    };
  }

  if (tzid && isValidTimeZone(tzid)) {
    return {
      allDay: false,
      dateKey,
      time,
      hour,
      minute,
      second,
      zone: { kind: 'iana', tzid },
      instantMs: zonedWallToUtcMs(year, month - 1, day, hour, minute, second, tzid),
    };
  }

  return {
    allDay: false,
    dateKey,
    time,
    hour,
    minute,
    second,
    zone: { kind: 'floating' },
    instantMs: new Date(year, month - 1, day, hour, minute, second).getTime(),
  };
}

function instantToZoneDateKey(instantMs: number, zone: ZoneMode): string {
  if (zone.kind === 'utc') {
    const date = new Date(instantMs);
    return `${String(date.getUTCFullYear()).padStart(4, '0')}-${pad2(date.getUTCMonth() + 1)}-${pad2(
      date.getUTCDate(),
    )}`;
  }
  if (zone.kind === 'iana') return partsFromInstantInZone(instantMs, zone.tzid).dateKey;
  return toLocalDateKey(new Date(instantMs));
}

function parseDuration(value: string): { days: number; ms: number } | null {
  const match = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(
    value.trim(),
  );
  if (!match || match[1] === '-') return null;
  const days = Number(match[2] ?? 0) * 7 + Number(match[3] ?? 0);
  const ms =
    Number(match[4] ?? 0) * 3_600_000 +
    Number(match[5] ?? 0) * 60_000 +
    Number(match[6] ?? 0) * 1000;
  if (days === 0 && ms === 0) return null;
  return { days, ms };
}

interface EventTiming {
  allDay: boolean;
  zone: ZoneMode;
  startDateKey: string;
  startHour: number;
  startMinute: number;
  startSecond: number;
  startInstantMs: number;
  /** For all-day events: extra days after the first date (0 means one day). */
  spanDays: number;
  /** For timed events: total length in milliseconds. */
  durationMs: number;
}

function parseTiming(props: ContentLine[]): EventTiming | null {
  const startProp = findProp(props, 'DTSTART');
  if (!startProp) return null;
  const start = parseDateValue(startProp.value, startProp.params);
  if (!start) return null;

  const endProp = findProp(props, 'DTEND');
  const durationProp = findProp(props, 'DURATION');

  if (start.allDay) {
    let endDate: string | null = null;
    if (endProp) {
      const end = parseDateValue(endProp.value, endProp.params);
      if (end) {
        const endKey = end.allDay ? end.dateKey : instantToZoneDateKey(end.instantMs, { kind: 'floating' });
        const inclusive = addDays(endKey, -1);
        endDate = inclusive >= start.dateKey ? inclusive : start.dateKey;
      }
    } else if (durationProp) {
      const duration = parseDuration(durationProp.value);
      if (duration) {
        const totalDays = duration.days + (duration.ms > 0 ? 1 : 0);
        endDate = addDays(start.dateKey, Math.max(0, totalDays - 1));
      }
    }
    return {
      allDay: true,
      zone: { kind: 'floating' },
      startDateKey: start.dateKey,
      startHour: 0,
      startMinute: 0,
      startSecond: 0,
      startInstantMs: 0,
      spanDays: Math.max(0, daysBetween(start.dateKey, endDate ?? start.dateKey)),
      durationMs: 0,
    };
  }

  let durationMs = 0;
  if (endProp) {
    const end = parseDateValue(endProp.value, endProp.params);
    if (end) {
      if (end.allDay) {
        const [year, month, day] = end.dateKey.split('-').map(Number);
        let endInstant: number;
        if (start.zone.kind === 'iana') {
          endInstant = zonedWallToUtcMs(year, month - 1, day, 0, 0, 0, start.zone.tzid);
        } else if (start.zone.kind === 'utc') {
          endInstant = Date.UTC(year, month - 1, day, 0, 0, 0);
        } else {
          endInstant = new Date(year, month - 1, day, 0, 0, 0).getTime();
        }
        durationMs = endInstant - start.instantMs;
      } else {
        durationMs = end.instantMs - start.instantMs;
      }
    }
  } else if (durationProp) {
    const duration = parseDuration(durationProp.value);
    if (duration) durationMs = duration.days * DAY_MS + duration.ms;
  }

  if (!(durationMs > 0)) durationMs = 60 * 60 * 1000;

  return {
    allDay: false,
    zone: start.zone,
    startDateKey: start.dateKey,
    startHour: start.hour,
    startMinute: start.minute,
    startSecond: start.second,
    startInstantMs: start.instantMs,
    spanDays: 0,
    durationMs,
  };
}

function timedFieldsFromInstant(
  startInstantMs: number,
  durationMs: number,
): { date: string; endDate: string; startTime: string; endTime: string; allDay: false } {
  const start = new Date(startInstantMs);
  const end = new Date(startInstantMs + durationMs);
  let date = toLocalDateKey(start);
  let endDate = toLocalDateKey(end);
  let startMinutes = start.getHours() * 60 + start.getMinutes();
  let endMinutes = end.getHours() * 60 + end.getMinutes();

  if (endDate < date) endDate = date;
  if (endDate === date && endMinutes <= startMinutes) {
    // The form needs at least one minute between start and end on the same day.
    if (startMinutes >= 23 * 60 + 59) {
      startMinutes = 23 * 60 + 58;
      endMinutes = 23 * 60 + 59;
    } else {
      endMinutes = Math.min(startMinutes + 30, 23 * 60 + 59);
    }
  }

  return {
    date,
    endDate,
    startTime: formatMinutes(startMinutes),
    endTime: formatMinutes(endMinutes),
    allDay: false,
  };
}

/* ---------- Repeat rules ---------- */

interface ByDayRule {
  weekday: number;
  ordinal?: number;
}

interface ParsedRRule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  count: number | null;
  untilDateKey: string | null;
  untilInstantMs: number | null;
  byDay: ByDayRule[] | null;
  byMonthDay: number[] | null;
  byMonth: number[] | null;
  bySetPos: number[] | null;
  wkst: number;
}

function parseIntegerList(value: string | undefined): number[] | null {
  if (!value) return null;
  const numbers = value
    .split(',')
    .map((part) => parseInt(part.trim(), 10))
    .filter((number) => Number.isFinite(number));
  return numbers.length > 0 ? numbers : null;
}

function parseRRule(value: string): ParsedRRule | null {
  const parts: Record<string, string> = {};
  for (const chunk of value.trim().split(';')) {
    const equals = chunk.indexOf('=');
    if (equals <= 0) continue;
    parts[chunk.slice(0, equals).trim().toUpperCase()] = chunk.slice(equals + 1).trim();
  }

  const freq = parts.FREQ?.toUpperCase();
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY' && freq !== 'YEARLY') {
    return null;
  }

  const intervalRaw = parseInt(parts.INTERVAL ?? '1', 10);
  const interval = Number.isFinite(intervalRaw) && intervalRaw > 0 ? intervalRaw : 1;
  const countRaw = parts.COUNT ? parseInt(parts.COUNT, 10) : NaN;
  const count = Number.isFinite(countRaw) && countRaw > 0 ? countRaw : null;

  let untilDateKey: string | null = null;
  let untilInstantMs: number | null = null;
  if (parts.UNTIL) {
    const until = parseDateValue(parts.UNTIL, {});
    if (until) {
      if (until.allDay) untilDateKey = until.dateKey;
      else untilInstantMs = until.instantMs;
    }
  }

  let byDay: ByDayRule[] | null = null;
  if (parts.BYDAY) {
    const parsed: ByDayRule[] = [];
    for (const token of parts.BYDAY.split(',')) {
      const match = /^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/i.exec(token.trim());
      if (!match) continue;
      const weekday = WEEKDAY_CODES[match[2].toUpperCase()];
      const ordinal = match[1] === undefined ? undefined : parseInt(match[1], 10);
      if (ordinal === 0) continue;
      parsed.push(ordinal === undefined ? { weekday } : { weekday, ordinal });
    }
    if (parsed.length > 0) byDay = parsed;
  }

  const byMonthDay =
    parseIntegerList(parts.BYMONTHDAY)?.filter((day) => day !== 0 && day >= -31 && day <= 31) ?? null;
  const byMonth =
    parseIntegerList(parts.BYMONTH)?.filter((month) => month >= 1 && month <= 12) ?? null;
  const bySetPos = parseIntegerList(parts.BYSETPOS)?.filter((position) => position !== 0) ?? null;
  const wkst = WEEKDAY_CODES[(parts.WKST ?? 'MO').toUpperCase()] ?? 0;

  return {
    freq,
    interval,
    count,
    untilDateKey,
    untilInstantMs,
    byDay: byDay && byDay.length > 0 ? byDay : null,
    byMonthDay: byMonthDay && byMonthDay.length > 0 ? byMonthDay : null,
    byMonth: byMonth && byMonth.length > 0 ? byMonth : null,
    bySetPos: bySetPos && bySetPos.length > 0 ? bySetPos : null,
    wkst,
  };
}

function resolveMonthDays(year: number, monthIndex: number, monthDays: number[]): string[] {
  const totalDays = daysInMonth(year, monthIndex);
  const keys = new Set<string>();
  for (const monthDay of monthDays) {
    const day = monthDay > 0 ? monthDay : totalDays + monthDay + 1;
    if (day >= 1 && day <= totalDays) keys.add(dateKeyFromParts(year, monthIndex, day));
  }
  return [...keys];
}

function byDayInMonth(year: number, monthIndex: number, byDay: ByDayRule[]): string[] {
  const totalDays = daysInMonth(year, monthIndex);
  const keys = new Set<string>();
  for (const rule of byDay) {
    const matches: string[] = [];
    for (let day = 1; day <= totalDays; day += 1) {
      const key = dateKeyFromParts(year, monthIndex, day);
      if (getWeekdayIndex(key) === rule.weekday) matches.push(key);
    }
    if (rule.ordinal === undefined) {
      for (const key of matches) keys.add(key);
    } else {
      const index = rule.ordinal > 0 ? rule.ordinal - 1 : matches.length + rule.ordinal;
      if (index >= 0 && index < matches.length) keys.add(matches[index]);
    }
  }
  return [...keys];
}

function allDatesInYearWithWeekday(year: number, weekday: number): string[] {
  const first = dateKeyFromParts(year, 0, 1);
  const firstMatch = addDays(first, (weekday - getWeekdayIndex(first) + 7) % 7);
  const matches: string[] = [];
  for (let key = firstMatch; getYear(key) === year; key = addDays(key, 7)) matches.push(key);
  return matches;
}

function byDayInYear(year: number, byDay: ByDayRule[]): string[] {
  const keys = new Set<string>();
  for (const rule of byDay) {
    const matches = allDatesInYearWithWeekday(year, rule.weekday);
    if (rule.ordinal === undefined) {
      for (const key of matches) keys.add(key);
    } else {
      const index = rule.ordinal > 0 ? rule.ordinal - 1 : matches.length + rule.ordinal;
      if (index >= 0 && index < matches.length) keys.add(matches[index]);
    }
  }
  return [...keys];
}

function applySetPos(dates: string[], setPos: number[] | null): string[] {
  if (!setPos) return dates;
  const chosen = new Set<string>();
  for (const position of setPos) {
    const index = position > 0 ? position - 1 : dates.length + position;
    if (index >= 0 && index < dates.length) chosen.add(dates[index]);
  }
  return [...chosen].sort();
}

/**
 * Calls emit with each RRULE start date in order, in the recurrence zone's wall dates.
 * Stops when emit returns false, when the date passes endKey, or at the safety limit.
 */
function forEachRuleDate(
  startKey: string,
  rule: ParsedRRule,
  endKey: string,
  emit: (dateKey: string) => boolean,
): void {
  const startYear = getYear(startKey);
  const startMonth = getMonthOfYear(startKey);
  const startDay = getDayOfMonth(startKey);
  const startWeekday = getWeekdayIndex(startKey);
  const byMonthSet = rule.byMonth ? new Set(rule.byMonth) : null;
  const byDayWeekdays = rule.byDay ? new Set(rule.byDay.map((day) => day.weekday)) : null;

  const finishPeriod = (dates: string[]): boolean => {
    const sorted = applySetPos([...new Set(dates)].sort(), rule.bySetPos);
    for (const key of sorted) {
      if (!emit(key)) return false;
    }
    return true;
  };

  if (rule.freq === 'DAILY') {
    for (let step = 0; step < MAX_PERIOD_STEPS; step += 1) {
      const dateKey = addDays(startKey, step * rule.interval);
      if (dateKey > endKey) return;
      if (byMonthSet && !byMonthSet.has(getMonthOfYear(dateKey) + 1)) continue;
      if (rule.byMonthDay) {
        const monthDays = resolveMonthDays(getYear(dateKey), getMonthOfYear(dateKey), rule.byMonthDay);
        if (!monthDays.includes(dateKey)) continue;
      }
      if (byDayWeekdays && !byDayWeekdays.has(getWeekdayIndex(dateKey))) continue;
      if (!finishPeriod([dateKey])) return;
    }
    return;
  }

  if (rule.freq === 'WEEKLY') {
    const firstWeekStart = addDays(startKey, -((startWeekday - rule.wkst + 7) % 7));
    for (let step = 0; step < MAX_PERIOD_STEPS; step += 1) {
      const weekStart = addDays(firstWeekStart, step * 7 * rule.interval);
      if (weekStart > endKey) return;
      const dates: string[] = [];
      for (let offset = 0; offset < 7; offset += 1) {
        const dateKey = addDays(weekStart, offset);
        if (dateKey < startKey || dateKey > endKey) continue;
        if (byMonthSet && !byMonthSet.has(getMonthOfYear(dateKey) + 1)) continue;
        const weekday = getWeekdayIndex(dateKey);
        if (rule.byDay) {
          if (!rule.byDay.some((day) => day.weekday === weekday)) continue;
        } else if (weekday !== startWeekday) {
          continue;
        }
        dates.push(dateKey);
      }
      if (!finishPeriod(dates)) return;
    }
    return;
  }

  if (rule.freq === 'MONTHLY') {
    for (let step = 0; step < MAX_PERIOD_STEPS; step += 1) {
      const totalMonths = startYear * 12 + startMonth + step * rule.interval;
      const year = Math.floor(totalMonths / 12);
      const monthIndex = totalMonths % 12;
      if (dateKeyFromParts(year, monthIndex, 1) > endKey) return;
      if (byMonthSet && !byMonthSet.has(monthIndex + 1)) continue;

      let candidates: string[];
      if (rule.byMonthDay) {
        candidates = resolveMonthDays(year, monthIndex, rule.byMonthDay);
        if (rule.byDay && byDayWeekdays) {
          candidates = candidates.filter((key) => byDayWeekdays.has(getWeekdayIndex(key)));
        }
      } else if (rule.byDay) {
        candidates = byDayInMonth(year, monthIndex, rule.byDay);
      } else {
        candidates =
          startDay <= daysInMonth(year, monthIndex)
            ? [dateKeyFromParts(year, monthIndex, startDay)]
            : [];
      }

      candidates = candidates.filter((key) => key >= startKey && key <= endKey);
      if (!finishPeriod(candidates)) return;
    }
    return;
  }

  // YEARLY
  const lastYear = getYear(endKey);
  for (let step = 0; step < MAX_PERIOD_STEPS; step += 1) {
    const year = startYear + step * rule.interval;
    if (year > lastYear) return;

    let candidates: string[] = [];
    if (rule.byMonth) {
      for (const monthNumber of rule.byMonth) {
        const monthIndex = monthNumber - 1;
        if (rule.byDay && !rule.byMonthDay) {
          candidates.push(...byDayInMonth(year, monthIndex, rule.byDay));
        } else {
          const monthDays = rule.byMonthDay
            ? resolveMonthDays(year, monthIndex, rule.byMonthDay)
            : startDay <= daysInMonth(year, monthIndex)
              ? [dateKeyFromParts(year, monthIndex, startDay)]
              : [];
          if (rule.byDay && byDayWeekdays) {
            candidates.push(
              ...monthDays.filter((key) => byDayWeekdays.has(getWeekdayIndex(key))),
            );
          } else {
            candidates.push(...monthDays);
          }
        }
      }
    } else if (rule.byMonthDay) {
      const monthDays = resolveMonthDays(year, startMonth, rule.byMonthDay);
      candidates =
        rule.byDay && byDayWeekdays
          ? monthDays.filter((key) => byDayWeekdays.has(getWeekdayIndex(key)))
          : monthDays;
    } else if (rule.byDay) {
      candidates = byDayInYear(year, rule.byDay);
    } else if (startDay <= daysInMonth(year, startMonth)) {
      candidates = [dateKeyFromParts(year, startMonth, startDay)];
    }

    candidates = candidates.filter((key) => key >= startKey && key <= endKey);
    if (!finishPeriod(candidates)) return;
  }
}

/* ---------- VEVENT parsing ---------- */

interface ParsedVEvent {
  uid: string;
  title: string;
  notes: string;
  location?: string;
  timing: EventTiming;
  rule: ParsedRRule | null;
  rdateKeys: string[];
  exdateKeys: Set<string>;
  recurrenceIdKey: string | null;
  cancelled: boolean;
}

function simpleHash(input: string): string {
  let hash = 0;
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 31 + input.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
}

function parseVEvent(props: ContentLine[]): ParsedVEvent | null {
  const timing = parseTiming(props);
  if (!timing) return null;

  const startProp = findProp(props, 'DTSTART');
  const startRaw = startProp ? startProp.value.trim() : '';
  const title =
    unescapeText(findProp(props, 'SUMMARY')?.value ?? '').trim().slice(0, 200) || 'Untitled event';
  const notes = unescapeText(findProp(props, 'DESCRIPTION')?.value ?? '').trim().slice(0, 4000);
  const location = unescapeText(findProp(props, 'LOCATION')?.value ?? '').trim().slice(0, 300);
  const status = (findProp(props, 'STATUS')?.value ?? '').trim().toUpperCase();
  const uidRaw = unescapeText(findProp(props, 'UID')?.value ?? '').trim();
  const shortUid = uidRaw.length > 280 ? `${uidRaw.slice(0, 240)}-${simpleHash(uidRaw)}` : uidRaw;
  const uid =
    shortUid ||
    `no-uid-${simpleHash(
      `${title}|${startRaw}|${timing.startDateKey}|${timing.spanDays}|${timing.durationMs}`,
    )}`;

  const rruleProp = findProp(props, 'RRULE');
  const rule = rruleProp ? parseRRule(rruleProp.value) : null;
  const zone = timing.zone;

  const toZoneKeys = (prop: ContentLine): string[] => {
    const keys: string[] = [];
    for (const rawPart of prop.value.split(',')) {
      const single = rawPart.trim().split('/')[0];
      if (!single) continue;
      if (/^\d{8}$/.test(single)) {
        keys.push(`${single.slice(0, 4)}-${single.slice(4, 6)}-${single.slice(6, 8)}`);
        continue;
      }
      const parsed = parseDateValue(single, prop.params);
      if (!parsed) continue;
      if (timing.allDay || parsed.allDay) keys.push(parsed.dateKey);
      else keys.push(instantToZoneDateKey(parsed.instantMs, zone));
    }
    return keys;
  };

  const exdateKeys = new Set<string>();
  for (const prop of findProps(props, 'EXDATE')) {
    for (const key of toZoneKeys(prop)) exdateKeys.add(key);
  }
  const rdateKeys: string[] = [];
  for (const prop of findProps(props, 'RDATE')) rdateKeys.push(...toZoneKeys(prop));

  const recurrenceProp = findProp(props, 'RECURRENCE-ID');
  const recurrenceIdKey = recurrenceProp ? (toZoneKeys(recurrenceProp)[0] ?? null) : null;

  return {
    uid,
    title,
    notes,
    ...(location ? { location } : {}),
    timing,
    rule,
    rdateKeys,
    exdateKeys,
    recurrenceIdKey,
    cancelled: status === 'CANCELLED',
  };
}

/* ---------- Expansion ---------- */

function occurrenceStartInstant(dateKey: string, timing: EventTiming): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  if (timing.zone.kind === 'iana') {
    return zonedWallToUtcMs(
      year,
      month - 1,
      day,
      timing.startHour,
      timing.startMinute,
      timing.startSecond,
      timing.zone.tzid,
    );
  }
  if (timing.zone.kind === 'utc') {
    return Date.UTC(
      year,
      month - 1,
      day,
      timing.startHour,
      timing.startMinute,
      timing.startSecond,
    );
  }
  return new Date(
    year,
    month - 1,
    day,
    timing.startHour,
    timing.startMinute,
    timing.startSecond,
  ).getTime();
}

function materializeStandalone(vevent: ParsedVEvent): {
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  allDay: boolean;
} {
  const timing = vevent.timing;
  if (timing.allDay) {
    return {
      date: timing.startDateKey,
      endDate: addDays(timing.startDateKey, timing.spanDays),
      startTime: '00:00',
      endTime: '23:59',
      allDay: true,
    };
  }
  return timedFieldsFromInstant(timing.startInstantMs, timing.durationMs);
}

function materializeOccurrence(
  timing: EventTiming,
  occurrenceKey: string,
): { date: string; endDate: string; startTime: string; endTime: string; allDay: boolean } {
  if (timing.allDay) {
    return {
      date: occurrenceKey,
      endDate: addDays(occurrenceKey, timing.spanDays),
      startTime: '00:00',
      endTime: '23:59',
      allDay: true,
    };
  }
  return timedFieldsFromInstant(
    occurrenceStartInstant(occurrenceKey, timing),
    timing.durationMs,
  );
}

export function parseIcsCalendar(
  rawText: string,
  options: ParseIcsOptions = {},
): ParsedIcsCalendar {
  const text = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    throw new Error('This link did not return a calendar file.');
  }

  const lines = text.replace(/\n[ \t]/g, '').split('\n');
  const { calendarLines, rawEvents } = extractComponents(lines);
  const calendarNameProp = calendarLines.find((line) => line.name === 'X-WR-CALNAME');
  const calendarName = calendarNameProp
    ? unescapeText(calendarNameProp.value).trim().slice(0, 80) || null
    : null;

  const nowMs = (options.now ?? new Date()).getTime();
  const pastDays = Math.max(0, options.pastDays ?? DEFAULT_PAST_DAYS);
  const futureDays = Math.max(0, options.futureDays ?? DEFAULT_FUTURE_DAYS);
  const maxEvents = Math.max(1, options.maxEvents ?? DEFAULT_MAX_EVENTS);
  const localToday = toLocalDateKey(new Date(nowMs));
  const localWindowStart = addDays(localToday, -pastDays);
  const localWindowEnd = addDays(localToday, futureDays);

  const parsedVEvents: ParsedVEvent[] = [];
  for (const props of rawEvents) {
    const parsed = parseVEvent(props);
    if (parsed) parsedVEvents.push(parsed);
  }

  const standalone: ParsedVEvent[] = [];
  const masters: ParsedVEvent[] = [];
  const overridesByUid = new Map<string, Map<string, ParsedVEvent>>();

  for (const event of parsedVEvents) {
    if (event.recurrenceIdKey !== null) {
      let map = overridesByUid.get(event.uid);
      if (!map) {
        map = new Map<string, ParsedVEvent>();
        overridesByUid.set(event.uid, map);
      }
      map.set(event.recurrenceIdKey, event);
      continue;
    }
    if (event.rule || event.rdateKeys.length > 0) masters.push(event);
    else standalone.push(event);
  }

  const output = new Map<string, ParsedIcsEvent>();
  let truncated = false;

  function addOutput(event: ParsedIcsEvent, dedupe: boolean): boolean {
    if (output.size >= maxEvents) {
      truncated = true;
      return false;
    }
    if (dedupe && output.has(event.sourceKey)) return true;
    let key = event.sourceKey;
    if (!dedupe) {
      let suffix = 1;
      while (output.has(key)) {
        suffix += 1;
        key = `${event.sourceKey}#${suffix}`;
      }
    }
    output.set(key, { ...event, sourceKey: key });
    return true;
  }

  function emitStandalone(event: ParsedVEvent): void {
    addOutput(
      {
        sourceKey: event.uid,
        uid: event.uid,
        title: event.title,
        notes: event.notes,
        ...(event.location ? { location: event.location } : {}),
        ...materializeStandalone(event),
        recurring: false,
      },
      false,
    );
  }

  function emitFromEvent(
    event: ParsedVEvent,
    timing: EventTiming,
    sourceKey: string,
    recurring: boolean,
    occurrenceKey: string | null,
  ): boolean {
    const fields =
      occurrenceKey === null
        ? materializeStandalone({ ...event, timing })
        : materializeOccurrence(timing, occurrenceKey);
    return addOutput(
      {
        sourceKey,
        uid: event.uid,
        title: event.title,
        notes: event.notes,
        ...(event.location ? { location: event.location } : {}),
        ...fields,
        recurring,
      },
      recurring,
    );
  }

  function timingInWindow(timing: EventTiming): boolean {
    if (timing.allDay) {
      const endDate = addDays(timing.startDateKey, timing.spanDays);
      return endDate >= localWindowStart && timing.startDateKey <= localWindowEnd;
    }
    const endInstant = timing.startInstantMs + timing.durationMs;
    return (
      endInstant >= nowMs - pastDays * DAY_MS && timing.startInstantMs <= nowMs + futureDays * DAY_MS
    );
  }

  function occurrenceInWindow(occurrenceKey: string, timing: EventTiming): boolean {
    if (timing.allDay) {
      const endDate = addDays(occurrenceKey, timing.spanDays);
      return endDate >= localWindowStart && occurrenceKey <= localWindowEnd;
    }
    const startInstant = occurrenceStartInstant(occurrenceKey, timing);
    return (
      startInstant + timing.durationMs >= nowMs - pastDays * DAY_MS &&
      startInstant <= nowMs + futureDays * DAY_MS
    );
  }

  function expandMaster(
    master: ParsedVEvent,
    overrides: Map<string, ParsedVEvent> | undefined,
  ): void {
    if (master.cancelled) return;
    const timing = master.timing;
    const overrideMap = overrides ?? new Map<string, ParsedVEvent>();
    const matchedOverrides = new Set<string>();
    let emittedForMaster = 0;

    function handleOccurrence(occurrenceKey: string): boolean {
      const override = overrideMap.get(occurrenceKey);
      if (override) {
        matchedOverrides.add(occurrenceKey);
        if (override.cancelled) return false;
        if (!timingInWindow(override.timing)) return false;
        return emitFromEvent(
          override,
          override.timing,
          `${master.uid}:${occurrenceKey}`,
          true,
          null,
        );
      }
      if (master.exdateKeys.has(occurrenceKey)) return false;
      if (!occurrenceInWindow(occurrenceKey, timing)) return false;
      return emitFromEvent(
        master,
        timing,
        `${master.uid}:${occurrenceKey}`,
        true,
        occurrenceKey,
      );
    }

    if (master.rule) {
      const rule = master.rule;
      const untilDateKey =
        rule.untilDateKey ??
        (rule.untilInstantMs !== null && timing.allDay
          ? instantToZoneDateKey(rule.untilInstantMs, timing.zone)
          : null);
      const untilInstant =
        rule.untilInstantMs !== null && !timing.allDay ? rule.untilInstantMs : null;
      const windowEndKey = timing.allDay
        ? localWindowEnd
        : instantToZoneDateKey(nowMs + futureDays * DAY_MS, timing.zone);

      let count = 0;
      forEachRuleDate(timing.startDateKey, rule, windowEndKey, (occurrenceKey) => {
        if (untilDateKey && occurrenceKey > untilDateKey) return false;
        if (untilInstant !== null) {
          const startInstant = occurrenceStartInstant(occurrenceKey, timing);
          if (startInstant > untilInstant) return false;
        }
        count += 1;
        const emitted = handleOccurrence(occurrenceKey);
        if (emitted) emittedForMaster += 1;
        if (rule.count !== null && count >= rule.count) return false;
        if (emittedForMaster >= MAX_OCCURRENCES_PER_EVENT || truncated) return false;
        return true;
      });
    }

    const rdateKeys = [...new Set(master.rdateKeys)].sort();
    for (const occurrenceKey of rdateKeys) {
      if (emittedForMaster >= MAX_OCCURRENCES_PER_EVENT || truncated) break;
      const emitted = handleOccurrence(occurrenceKey);
      if (emitted) emittedForMaster += 1;
    }

    for (const [key, override] of overrideMap) {
      if (matchedOverrides.has(key) || override.cancelled) continue;
      if (!timingInWindow(override.timing)) continue;
      matchedOverrides.add(key);
      emitFromEvent(override, override.timing, `${master.uid}:${key}`, true, null);
    }
  }

  const masterUids = new Set(masters.map((master) => master.uid));
  for (const master of masters) expandMaster(master, overridesByUid.get(master.uid));
  for (const event of standalone) {
    if (!event.cancelled) emitStandalone(event);
  }
  for (const [uid, overrides] of overridesByUid) {
    if (masterUids.has(uid)) continue;
    for (const [key, override] of overrides) {
      if (override.cancelled) continue;
      emitFromEvent(override, override.timing, `${uid}:${key}`, true, null);
    }
  }

  const events = [...output.values()].sort(
    (first, second) =>
      first.date.localeCompare(second.date) ||
      first.startTime.localeCompare(second.startTime) ||
      first.title.localeCompare(second.title) ||
      first.sourceKey.localeCompare(second.sourceKey),
  );

  return { calendarName, events };
}
