import { useEffect, useRef, useState } from 'react';
import { Globe2, MapPin, Plus, TriangleAlert, X } from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import {
  formatClock,
  formatFullDate,
  formatTimeZoneLabel,
  getTimeZone,
  getTimeZoneAbbreviation,
} from '../../lib/format';
import { useNow } from '../../lib/useNow';
import { usePageTitle } from '../../lib/usePageTitle';
import { AnalogClock } from './AnalogClock';
import { CityPickerDialog } from './CityPickerDialog';
import { ClockTools } from './ClockTools';
import { MeetingPlanner } from './MeetingPlanner';
import { FEATURED_CITIES, type City } from './cities';
import { useWorldClocks } from './useWorldClocks';
import { WorldClockCard } from './WorldClockCard';
import './clock.css';

const QUICK_CITIES = FEATURED_CITIES.slice(0, 6);

export function ClockPage() {
  usePageTitle('Clock');

  const now = useNow(1000);
  const timeZoneLabel = formatTimeZoneLabel(getTimeZone());
  const timeZoneAbbreviation = getTimeZoneAbbreviation(now);
  const [hours, minutes, seconds] = formatClock(now, { seconds: true }).split(':');

  const { cities, savedIds, storageError, addCity, removeCity, moveCity, dismissStorageError } =
    useWorldClocks();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  function showToast(message: string): void {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  }

  function handleQuickAdd(city: City): void {
    const failure = addCity(city.id);
    if (!failure) showToast(`${city.name} added.`);
  }

  function handleRemove(city: City): void {
    const failure = removeCity(city.id);
    if (!failure) showToast(`${city.name} removed.`);
  }

  function handleMove(city: City, direction: -1 | 1): void {
    const failure = moveCity(city.id, direction);
    if (!failure) showToast(`${city.name} moved ${direction < 0 ? 'earlier' : 'later'}.`);
  }

  const worldSummary =
    cities.length === 0
      ? 'Save cities to see their local time and time zone beside yours.'
      : `${cities.length} ${cities.length === 1 ? 'city' : 'cities'} saved. Times update every second and follow daylight saving.`;

  return (
    <div className="page clock-page">
      <PageHeader
        eyebrow="Clock"
        title="The time, wherever you are."
        description="Your local time, live. Set alarms, run timers and a stopwatch, and see saved cities around the world beside yours."
      >
        <button
          type="button"
          className="button button--primary clock-add-button"
          onClick={() => setPickerOpen(true)}
        >
          <Plus size={18} aria-hidden="true" />
          Add city
        </button>
      </PageHeader>

      <section className="clock-local" aria-labelledby="local-clock-title">
        <div className="clock-local__info">
          <p className="clock-local__zone">
            <MapPin size={15} aria-hidden="true" />
            {timeZoneLabel}
            <span>{timeZoneAbbreviation}</span>
          </p>
          <h2 id="local-clock-title" className="sr-only">
            Local time
          </h2>
          <p className="clock-local__time">
            <time dateTime={now.toISOString()}>
              <span>
                {hours}:{minutes}
              </span>
              <span className="clock-local__seconds" aria-hidden="true">
                {seconds}
              </span>
            </time>
          </p>
          <p className="clock-local__date">{formatFullDate(now, true)}</p>
          <span className="pill pill--live">
            <span className="live-dot" aria-hidden="true" />
            Live · updates every second
          </span>
        </div>

        <div className="clock-local__dial" aria-hidden="true">
          <AnalogClock date={now} />
        </div>
      </section>

      <ClockTools />

      <section className="world-section" aria-labelledby="world-clocks-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">World clocks</p>
            <h2 id="world-clocks-title">Where else is the day?</h2>
          </div>
          <p>{worldSummary}</p>
        </div>

        {storageError && (
          <div className="world-alert" role="alert">
            <TriangleAlert size={18} aria-hidden="true" />
            <p>{storageError}</p>
            <button
              type="button"
              className="world-alert__dismiss"
              onClick={dismissStorageError}
              aria-label="Dismiss city message"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        {cities.length === 0 ? (
          <div className="world-empty">
            <span className="world-empty__icon" aria-hidden="true">
              <Globe2 size={27} strokeWidth={1.8} />
            </span>
            <h3>No cities saved yet.</h3>
            <p>
              Add a city to see its local time, date, time zone, and the difference from your
              time.
            </p>
            <button
              type="button"
              className="button button--primary"
              onClick={() => setPickerOpen(true)}
            >
              <Plus size={17} aria-hidden="true" />
              Add a city
            </button>
            <div className="world-quick" role="group" aria-label="Popular cities to add">
              <span className="world-quick__label">Quick add</span>
              {QUICK_CITIES.map((city) => (
                <button
                  key={city.id}
                  type="button"
                  className="world-quick__button"
                  onClick={() => handleQuickAdd(city)}
                  aria-label={`Save ${city.name}`}
                >
                  <Plus size={14} aria-hidden="true" />
                  {city.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="world-grid">
            {cities.map((city, index) => (
              <WorldClockCard
                key={city.id}
                city={city}
                now={now}
                index={index}
                total={cities.length}
                onMove={handleMove}
                onRemove={handleRemove}
              />
            ))}
          </div>
        )}
      </section>

      <MeetingPlanner cities={cities} />

      {pickerOpen && (
        <CityPickerDialog
          savedIds={savedIds}
          now={now}
          onAdd={addCity}
          onRemove={removeCity}
          onClose={() => setPickerOpen(false)}
        />
      )}

      <div className={`clock-toast${toast ? ' is-visible' : ''}`} role="status" aria-live="polite">
        {toast ?? ''}
      </div>
    </div>
  );
}
