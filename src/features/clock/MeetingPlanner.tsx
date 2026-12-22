import { useId, useMemo, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import type { City } from './cities';
import { getMeetingTime, type MeetingTime } from './worldTime';

interface MeetingPlannerProps {
  cities: City[];
}

interface MeetingRow {
  /** Changes when the saved order changes, so screen readers hear each place by name. */
  id: string;
  name: string;
  region: string;
  isYou: boolean;
  meeting: MeetingTime;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** The next whole hour in local time. */
function getDefaultSlot(nowMs: number): { date: string; time: string } {
  const next = new Date(nowMs);
  next.setHours(next.getHours() + 1, 0, 0, 0);
  return { date: toDateKey(next), time: `${pad2(next.getHours())}:${pad2(next.getMinutes())}` };
}

/** Turns the chosen local date and time into a Date, or null when either is incomplete or not valid. */
function parseLocalSlot(dateValue: string, timeValue: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeValue);
  if (!dateMatch || !timeMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  if (year < 1900 || year > 9999 || hours > 23 || minutes > 59) return null;
  const chosen = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    chosen.getFullYear() !== year ||
    chosen.getMonth() !== month - 1 ||
    chosen.getDate() !== day ||
    chosen.getHours() !== hours ||
    chosen.getMinutes() !== minutes
  ) {
    return null;
  }
  return chosen;
}

function getLocalTimeZone(): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (zone) return zone;
  } catch {
    // Fall through to UTC when the browser does not report a zone.
  }
  return 'UTC';
}

function workHoursTag(inWorkHours: boolean) {
  return (
    <span
      className={`meeting-table__tag${
        inWorkHours ? ' meeting-table__tag--work' : ' meeting-table__tag--off'
      }`}
    >
      {inWorkHours ? 'Work hours' : 'Outside work hours'}
    </span>
  );
}

export function MeetingPlanner({ cities }: MeetingPlannerProps) {
  const titleId = useId();
  const dateId = useId();
  const timeId = useId();
  const [initialSlot] = useState(() => getDefaultSlot(Date.now()));
  const [dateValue, setDateValue] = useState(initialSlot.date);
  const [timeValue, setTimeValue] = useState(initialSlot.time);
  const localTimeZone = useMemo(getLocalTimeZone, []);

  const chosen = useMemo(
    () => parseLocalSlot(dateValue, timeValue),
    [dateValue, timeValue],
  );

  const rows = useMemo<MeetingRow[]>(() => {
    if (!chosen) return [];
    const you = getMeetingTime(chosen, localTimeZone);
    const cityRows: MeetingRow[] = cities.map((city) => ({
      id: city.id,
      name: city.name,
      region: city.country,
      isYou: false,
      meeting: getMeetingTime(chosen, city.zone),
    }));
    return [
      {
        id: 'you',
        name: 'Your time',
        region: you.snapshot.zoneText,
        isYou: true,
        meeting: you,
      },
      ...cityRows,
    ];
  }, [chosen, cities, localTimeZone]);

  const workCount = rows.filter((row) => row.meeting.inWorkHours).length;
  const summary = chosen
    ? rows.length === 1
      ? workCount === 1
        ? 'Your time is in work hours.'
        : 'Your time is outside work hours.'
      : `${workCount} of ${rows.length} places are in work hours.`
    : '';

  return (
    <section className="meeting-planner" aria-labelledby={titleId}>
      <div className="meeting-planner__head">
        <div>
          <p className="eyebrow">Meeting planner</p>
          <h3 id={titleId}>
            <CalendarClock size={22} strokeWidth={1.9} aria-hidden="true" />
            Plan a meeting
          </h3>
          <p className="meeting-planner__lead">
            Pick a date and time in your time zone. See the time in each saved city.
          </p>
        </div>

        <div className="meeting-planner__controls">
          <div className="meeting-field">
            <label htmlFor={dateId}>Date · your time</label>
            <input
              id={dateId}
              type="date"
              value={dateValue}
              onChange={(changeEvent) => setDateValue(changeEvent.target.value)}
            />
          </div>
          <div className="meeting-field">
            <label htmlFor={timeId}>Time · your time</label>
            <input
              id={timeId}
              type="time"
              step={60}
              value={timeValue}
              onChange={(changeEvent) => setTimeValue(changeEvent.target.value)}
            />
          </div>
        </div>
      </div>

      {!chosen ? (
        <p className="meeting-planner__error" role="alert">
          Pick a date and a time to see the meeting time in each place.
        </p>
      ) : (
        <>
          <p className="meeting-planner__summary" role="status">
            {summary}
          </p>

          <p className="meeting-planner__scroll-hint">
            Scroll the table sideways to see the day and work hours.
          </p>

          <div
            className="meeting-planner__scroll"
            role="region"
            aria-label="Meeting times by place"
            tabIndex={0}
          >
            <table className="meeting-table">
              <caption className="sr-only">
                Local time, day, and work hours for your time and each saved city at the chosen
                moment.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Place</th>
                  <th scope="col">Local time</th>
                  <th scope="col">Day</th>
                  <th scope="col">Work hours</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ id, name, region, isYou, meeting }) => {
                  const { snapshot, weekdayShort, dateShort, inWorkHours } = meeting;
                  return (
                    <tr key={id} className={isYou ? 'meeting-table__row--you' : undefined}>
                      <th scope="row">
                        <span className="meeting-table__place">
                          <span>{name}</span>
                          <small>{region}</small>
                        </span>
                      </th>
                      <td>
                        <span className="meeting-table__time">{snapshot.time}</span>
                        <span className="meeting-table__diff">
                          {isYou ? snapshot.zoneText : snapshot.diffText}
                        </span>
                      </td>
                      <td>
                        <span className="meeting-table__day">
                          {weekdayShort}, {dateShort}
                        </span>
                        {!isYou && snapshot.dayTag && (
                          <span className="meeting-table__daytag">{snapshot.dayTag}</span>
                        )}
                      </td>
                      <td>{workHoursTag(inWorkHours)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {cities.length === 0 && (
            <p className="meeting-planner__empty">
              No cities saved yet. Add a city to compare times side by side.
            </p>
          )}

          <p className="meeting-planner__note">
            Work hours are 09:00 to 17:00, Monday to Friday, local time in each place.
          </p>
        </>
      )}
    </section>
  );
}
