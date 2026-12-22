import { useEffect, useRef, useState } from 'react';
import {
  CalendarRange,
  Clock,
  CloudSun,
  LoaderCircle,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import { PageHeader } from '../../components/PageHeader';
import { usePreferences } from '../../lib/preferences';
import { usePageTitle } from '../../lib/usePageTitle';
import { DailyForecast } from './DailyForecast';
import { HourlyForecast } from './HourlyForecast';
import { PlaceDialog } from './PlaceDialog';
import type { Place } from './types';
import { useForecast } from './useForecast';
import { useWeatherPlaces } from './WeatherPlacesProvider';
import { formatPlaceLabel, formatPlaceRegion } from './weatherFormat';
import { WeatherNow } from './WeatherNow';
import { WeatherAlerts } from './WeatherAlerts';
import { getWeatherAlerts } from './weatherAlerts';
import './weather.css';

const weatherFeatures = [
  {
    icon: CloudSun,
    title: 'Right now',
    text: 'Temperature, what it feels like, wind, humidity, and the chance of rain.',
    badge: 'Now',
    tone: 'sky',
  },
  {
    icon: Clock,
    title: 'Next 24 hours',
    text: 'An hour-by-hour view of temperature, sky conditions, and rain chance.',
    badge: 'Hourly',
    tone: 'amber',
  },
  {
    icon: CalendarRange,
    title: '7-day outlook',
    text: 'Daily high and low temperatures, rain chance, sunrise, and sunset.',
    badge: 'Daily',
    tone: 'green',
  },
] as const;

function chipSubtitle(place: Place): string {
  if (place.source === 'location') return '';
  const name = place.name.toLowerCase();
  for (const part of [place.admin1, place.country]) {
    if (part && part.toLowerCase() !== name) return part;
  }
  return '';
}

function WeatherLoading({ place }: { place: Place }) {
  return (
    <section className="weather-loading" role="status" aria-live="polite" aria-busy="true">
      <div className="weather-loading__head">
        <span className="weather-loading__pin" aria-hidden="true">
          <MapPin size={18} />
        </span>
        <div>
          <p className="eyebrow">Right now</p>
          <h2>{place.name}</h2>
          <p>{formatPlaceRegion(place)}</p>
        </div>
      </div>
      <p className="weather-loading__status">
        <LoaderCircle size={17} className="weather-spin" aria-hidden="true" />
        Loading current conditions and forecast…
      </p>
      <div className="weather-loading__skeleton" aria-hidden="true">
        <span className="weather-loading__temp" />
        <div className="weather-loading__tiles">
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
    </section>
  );
}

interface WeatherErrorProps {
  place: Place;
  message: string;
  onRetry: () => void;
  onRemove: () => void;
}

function WeatherError({ place, message, onRetry, onRemove }: WeatherErrorProps) {
  return (
    <section className="weather-error" aria-labelledby="weather-error-title">
      <div className="weather-error__top">
        <div className="weather-error__place">
          <span className="weather-error__pin" aria-hidden="true">
            <MapPin size={18} />
          </span>
          <div>
            <p className="eyebrow">Weather</p>
            <h2 id="weather-error-title">{place.name}</h2>
            <p className="weather-error__region">{formatPlaceRegion(place)}</p>
          </div>
        </div>
        <button
          type="button"
          className="weather-error__remove"
          onClick={onRemove}
          aria-label={`Remove ${place.name}`}
          title={`Remove ${place.name}`}
        >
          <Trash2 size={17} aria-hidden="true" />
        </button>
      </div>

      <div className="weather-error__body">
        <span className="weather-error__icon" aria-hidden="true">
          <CloudSun size={27} />
        </span>
        <div>
          <h3>Weather is not available right now.</h3>
          <p className="weather-error__message" role="alert">
            {message}
          </p>
        </div>
      </div>

      <div className="weather-error__actions">
        <button type="button" className="button button--primary" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden="true" />
          Try again
        </button>
      </div>
    </section>
  );
}

export function WeatherPage() {
  usePageTitle('Weather');

  const {
    places,
    selectedPlace,
    defaultPlaceId,
    storageError,
    addPlace,
    removePlace,
    selectPlace,
    setDefaultPlace,
    dismissStorageError,
  } = useWeatherPlaces();
  const forecast = useForecast(selectedPlace);
  const { preferences } = usePreferences();
  const temperatureUnit = preferences.temperatureUnit;

  const [dialogOpen, setDialogOpen] = useState(false);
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

  function handleRemove(place: Place): void {
    const failure = removePlace(place.id);
    if (!failure) showToast(`${place.name} removed.`);
  }

  function handleSetDefault(placeId: string): string | null {
    const place = places.find((item) => item.id === placeId);
    const failure = setDefaultPlace(placeId);
    if (!failure && place) showToast(`${place.name} is now the default place.`);
    return failure;
  }

  const hasPlaces = places.length > 0;

  return (
    <div className="page weather-page">
      <PageHeader
        eyebrow="Weather"
        title="Weather for your places."
        description="Current conditions and a 7-day forecast from Open-Meteo. Save places and switch between them. No account or key is needed."
      >
        <button
          type="button"
          className="button button--primary weather-add-button"
          onClick={() => setDialogOpen(true)}
        >
          <Plus size={18} aria-hidden="true" />
          Add place
        </button>
      </PageHeader>

      {storageError && (
        <div className="weather-alert" role="alert">
          <TriangleAlert size={18} aria-hidden="true" />
          <p>{storageError}</p>
          <button
            type="button"
            className="weather-alert__dismiss"
            onClick={dismissStorageError}
            aria-label="Dismiss place message"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {!hasPlaces ? (
        <>
          <section className="weather-hero" aria-labelledby="weather-empty-title">
            <div className="weather-hero__copy">
              <span className="weather-badge">
                <CloudSun size={15} aria-hidden="true" />
                Live now · Open-Meteo
              </span>
              <h2 id="weather-empty-title">No places saved yet.</h2>
              <p>
                Add a city or use your current location to see current conditions and a 7-day
                forecast. Open-Meteo needs no account and no key.
              </p>
              <div className="weather-hero__actions">
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => setDialogOpen(true)}
                >
                  <Plus size={17} aria-hidden="true" />
                  Add a place
                </button>
              </div>
              <div className="weather-tags" aria-label="Weather options">
                <span>No account needed</span>
                <span>Search or current position</span>
                <span>Up to 8 places</span>
              </div>
            </div>

            <div className="weather-art" aria-hidden="true">
              <svg className="weather-art__svg" viewBox="0 0 360 300" focusable="false">
                <defs>
                  <linearGradient id="weather-art-sun" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#FBD471" />
                    <stop offset="100%" stopColor="#EFA33D" />
                  </linearGradient>
                  <linearGradient id="weather-art-cloud" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#FFFFFF" />
                    <stop offset="100%" stopColor="#E9F3F6" />
                  </linearGradient>
                </defs>

                <ellipse cx="186" cy="266" rx="132" ry="11" fill="rgba(50, 124, 154, 0.11)" />

                <g stroke="#F1B34A" strokeWidth="7" strokeLinecap="round">
                  <line x1="258" y1="20" x2="258" y2="32" />
                  <line x1="258" y1="160" x2="258" y2="172" />
                  <line x1="182" y1="96" x2="194" y2="96" />
                  <line x1="322" y1="96" x2="334" y2="96" />
                  <line x1="204" y1="42" x2="214" y2="52" />
                  <line x1="302" y1="140" x2="312" y2="150" />
                  <line x1="312" y1="42" x2="302" y2="52" />
                  <line x1="214" y1="140" x2="204" y2="150" />
                </g>

                <circle cx="258" cy="96" r="46" fill="url(#weather-art-sun)" />

                <path
                  d="M28 204 C10 204 0 190 0 176 C0 160 13 148 30 146 C35 121 57 103 84 103 C113 103 138 123 142 150 C160 152 174 166 174 183 C174 196 163 204 148 204 Z"
                  fill="#FFFFFF"
                  fillOpacity="0.5"
                  transform="translate(28 74) scale(0.62)"
                />
                <path
                  d="M28 204 C10 204 0 190 0 176 C0 160 13 148 30 146 C35 121 57 103 84 103 C113 103 138 123 142 150 C160 152 174 166 174 183 C174 196 163 204 148 204 Z"
                  fill="url(#weather-art-cloud)"
                  stroke="rgba(255, 255, 255, 0.9)"
                  strokeWidth="1.5"
                  transform="translate(102 18)"
                />

                <g stroke="#6FA9C3" strokeWidth="5" strokeLinecap="round" opacity="0.85">
                  <line x1="156" y1="240" x2="156" y2="254" />
                  <line x1="192" y1="240" x2="192" y2="254" />
                  <line x1="228" y1="240" x2="228" y2="254" />
                </g>
              </svg>
            </div>
          </section>

          <section className="weather-details" aria-labelledby="weather-details-title">
            <div className="section-heading">
              <div>
                <p className="eyebrow">What you get</p>
                <h2 id="weather-details-title">The forecast, without the clutter.</h2>
              </div>
              <p>Every saved place shows the same clear set of details.</p>
            </div>

            <div className="info-grid">
              {weatherFeatures.map(({ icon: Icon, title, text, badge, tone }) => (
                <article
                  className={`info-card${tone === 'green' ? '' : ` info-card--${tone}`}`}
                  key={title}
                >
                  <div className="info-card__top">
                    <span className="info-card__icon" aria-hidden="true">
                      <Icon size={22} strokeWidth={1.9} />
                    </span>
                    <span className="info-card__badge">{badge}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </section>
        </>
      ) : (
        <>
          <div className="weather-places" role="group" aria-label="Saved places">
            <span className="weather-places__label">
              <MapPin size={14} aria-hidden="true" />
              Saved places
            </span>
            <div className="weather-places__chips">
              {places.map((place) => {
                const active = selectedPlace?.id === place.id;
                const isDefault = defaultPlaceId === place.id;
                const subtitle = chipSubtitle(place);
                return (
                  <button
                    key={place.id}
                    type="button"
                    className={`place-chip${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    aria-label={isDefault ? `Default place: ${formatPlaceLabel(place)}` : formatPlaceLabel(place)}
                    onClick={() => selectPlace(place.id)}
                    title={formatPlaceLabel(place)}
                  >
                    {place.source === 'location' && (
                      <Navigation size={13} aria-hidden="true" />
                    )}
                    <span className="place-chip__name">{place.name}</span>
                    {isDefault && <span className="place-chip__default">Default</span>}
                    {subtitle && <span className="place-chip__sub">{subtitle}</span>}
                  </button>
                );
              })}
            </div>
            <div className="weather-places__meta">
              <p className="weather-places__hint">
                The default place opens on Today and when Weather opens.
              </p>
              {selectedPlace && selectedPlace.id !== defaultPlaceId ? (
                <button
                  type="button"
                  className="weather-default-button"
                  onClick={() => handleSetDefault(selectedPlace.id)}
                >
                  Make {selectedPlace.name} the default
                </button>
              ) : null}
            </div>
          </div>

          {selectedPlace &&
            (!forecast.data ? (
              forecast.phase === 'error' ? (
                <WeatherError
                  place={selectedPlace}
                  message={forecast.error ?? 'Weather is not available right now. Try again.'}
                  onRetry={forecast.refresh}
                  onRemove={() => handleRemove(selectedPlace)}
                />
              ) : (
                <WeatherLoading place={selectedPlace} />
              )
            ) : (
              <>
                <WeatherNow
                  place={selectedPlace}
                  forecast={forecast.data}
                  phase={forecast.phase}
                  error={forecast.error}
                  unit={temperatureUnit}
                  onRefresh={forecast.refresh}
                  onRemove={() => handleRemove(selectedPlace)}
                />
                <WeatherAlerts
                  alerts={getWeatherAlerts(forecast.data, temperatureUnit)}
                  placeName={selectedPlace.name}
                />
                <HourlyForecast
                  hours={forecast.data.hourly}
                  placeName={selectedPlace.name}
                  unit={temperatureUnit}
                />
                <DailyForecast
                  days={forecast.data.daily}
                  placeName={selectedPlace.name}
                  unit={temperatureUnit}
                />
              </>
            ))}
        </>
      )}

      {dialogOpen && (
        <PlaceDialog
          places={places}
          defaultPlaceId={defaultPlaceId}
          onAdd={addPlace}
          onRemove={removePlace}
          onSetDefault={handleSetDefault}
          onClose={() => setDialogOpen(false)}
        />
      )}

      <div
        className={`weather-toast${toast ? ' is-visible' : ''}`}
        role="status"
        aria-live="polite"
      >
        {toast ?? ''}
      </div>
    </div>
  );
}
