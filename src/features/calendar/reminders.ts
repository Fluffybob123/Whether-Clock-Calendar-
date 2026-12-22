/** Google Calendar keeps at most five reminders for each event. */
export const MAX_REMINDERS = 5;

export const REMINDER_OPTIONS = [
  { minutes: 0, label: 'At start' },
  { minutes: 5, label: '5 min before' },
  { minutes: 10, label: '10 min before' },
  { minutes: 15, label: '15 min before' },
  { minutes: 30, label: '30 min before' },
  { minutes: 60, label: '1 hour before' },
  { minutes: 1440, label: '1 day before' },
] as const;

export function formatReminder(minutes: number): string {
  if (minutes <= 0) return 'At start';
  if (minutes === 60) return '1 hour before';
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return `${days} ${days === 1 ? 'day' : 'days'} before`;
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? 'hour' : 'hours'} before`;
  }
  return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} before`;
}

export function formatReminderSummary(reminders: number[]): string {
  const sorted = [...reminders].sort((first, second) => first - second);
  if (sorted.length === 0) return '';
  if (sorted.length === 1) return formatReminder(sorted[0]);
  return `${formatReminder(sorted[0])} +${sorted.length - 1} more`;
}
