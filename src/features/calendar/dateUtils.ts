const LOCALE = 'en-GB';
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_VALUE_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const weekdayShortFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', timeZone: 'UTC' });
const weekdayLongFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'long', timeZone: 'UTC' });
const dayMonthFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayMonthYearFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const dateLongFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const monthYearFormat = new Intl.DateTimeFormat(LOCALE, { month: 'long', year: 'numeric', timeZone: 'UTC' });
const monthNameFormat = new Intl.DateTimeFormat(LOCALE, { month: 'long', timeZone: 'UTC' });
const monthShortFormat = new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: 'UTC' });
const dayMonthShortFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const dayMonthShortYearFormat = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function isDateKey(value: string): boolean {
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function isTimeValue(value: string): boolean {
  return TIME_VALUE_PATTERN.test(value);
}

/** Turns a local Date into a YYYY-MM-DD key for the user's own time zone. */
export function toLocalDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Calendar keys are handled in UTC so daylight saving never shifts a date. */
export function parseDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcDate(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function addDays(key: string, days: number): string {
  const date = parseDateKey(key);
  date.setUTCDate(date.getUTCDate() + days);
  return formatUtcDate(date);
}

/** Whole days from startKey to endKey. Negative when endKey is earlier. */
export function daysBetween(startKey: string, endKey: string): number {
  return Math.round(
    (parseDateKey(endKey).getTime() - parseDateKey(startKey).getTime()) / 86_400_000,
  );
}

/** Monday = 0, Sunday = 6. */
export function getWeekdayIndex(key: string): number {
  return (parseDateKey(key).getUTCDay() + 6) % 7;
}

export function getDayOfMonth(key: string): number {
  return parseDateKey(key).getUTCDate();
}

export function getMonthOfYear(key: string): number {
  return parseDateKey(key).getUTCMonth();
}

export function getYear(key: string): number {
  return parseDateKey(key).getUTCFullYear();
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function startOfMonth(key: string): string {
  return `${getYear(key)}-${pad2(getMonthOfYear(key) + 1)}-01`;
}

export function endOfMonth(key: string): string {
  const year = getYear(key);
  const month = getMonthOfYear(key);
  return `${year}-${pad2(month + 1)}-${pad2(daysInMonth(year, month))}`;
}

export function addMonths(key: string, months: number): string {
  const date = parseDateKey(key);
  const targetFirst = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const day = Math.min(
    date.getUTCDate(),
    daysInMonth(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth()),
  );
  return formatUtcDate(
    new Date(Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth(), day)),
  );
}

export function startOfWeek(key: string): string {
  return addDays(key, -getWeekdayIndex(key));
}

export function getWeekDays(key: string): string[] {
  const start = startOfWeek(key);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

/** Monday-first month grid, with enough cells to cover every day of the month. */
export function getMonthGrid(key: string): string[] {
  const first = startOfMonth(key);
  const offset = getWeekdayIndex(first);
  const totalDays = daysInMonth(getYear(key), getMonthOfYear(key));
  const totalCells = Math.ceil((offset + totalDays) / 7) * 7;
  return Array.from({ length: totalCells }, (_, index) => addDays(first, index - offset));
}

export function getMonthDays(key: string): string[] {
  const first = startOfMonth(key);
  const totalDays = daysInMonth(getYear(key), getMonthOfYear(key));
  return Array.from({ length: totalDays }, (_, index) => addDays(first, index));
}

export function isSameMonth(keyA: string, keyB: string): boolean {
  return getYear(keyA) === getYear(keyB) && getMonthOfYear(keyA) === getMonthOfYear(keyB);
}

export function formatDateKeyLong(key: string): string {
  return dateLongFormat.format(parseDateKey(key));
}

export function formatWeekdayShort(key: string): string {
  return weekdayShortFormat.format(parseDateKey(key));
}

export function formatWeekdayLong(key: string): string {
  return weekdayLongFormat.format(parseDateKey(key));
}

export function formatDayMonth(key: string): string {
  return dayMonthFormat.format(parseDateKey(key));
}

export function formatMonthYearFromKey(key: string): string {
  return monthYearFormat.format(parseDateKey(key));
}

export function formatMonthName(key: string): string {
  return monthNameFormat.format(parseDateKey(key));
}

/** Short range for event labels, for example "22–24 Dec" or "30 Dec – 2 Jan". */
export function formatDateRangeShort(startKey: string, endKey: string): string {
  if (startKey === endKey) return dayMonthShortFormat.format(parseDateKey(startKey));
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  if (start.getUTCFullYear() !== end.getUTCFullYear()) {
    return `${dayMonthShortYearFormat.format(start)} – ${dayMonthShortYearFormat.format(end)}`;
  }
  if (start.getUTCMonth() === end.getUTCMonth()) {
    return `${start.getUTCDate()}–${end.getUTCDate()} ${monthShortFormat.format(end)}`;
  }
  return `${dayMonthShortFormat.format(start)} – ${dayMonthShortFormat.format(end)}`;
}

/** Long range for screen readers, for example "22 December 2026 to 24 December 2026". */
export function formatDateRangeLong(startKey: string, endKey: string): string {
  if (startKey === endKey) return formatDateKeyLong(startKey);
  return `${dayMonthYearFormat.format(parseDateKey(startKey))} to ${dayMonthYearFormat.format(parseDateKey(endKey))}`;
}

export function formatWeekTitle(startKey: string, endKey: string): string {
  const start = parseDateKey(startKey);
  const end = parseDateKey(endKey);
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const sameMonth = sameYear && start.getUTCMonth() === end.getUTCMonth();

  if (sameMonth) {
    return `${start.getUTCDate()} – ${end.getUTCDate()} ${monthYearFormat.format(end)}`;
  }
  if (sameYear) {
    return `${dayMonthFormat.format(start)} – ${dayMonthFormat.format(end)} ${end.getUTCFullYear()}`;
  }
  return `${dayMonthYearFormat.format(start)} – ${dayMonthYearFormat.format(end)}`;
}
