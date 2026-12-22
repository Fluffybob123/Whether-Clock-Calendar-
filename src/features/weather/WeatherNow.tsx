import {
  Droplets,
  LoaderCircle,
  MapPin,
  RefreshCw,
  Thermometer,
  Trash2,
  TriangleAlert,
  Umbrella,
  Wind,
} from 'lucide-react';
import type { TemperatureUnit } from '../../lib/preferences';
import type { ForecastPhase } from './useForecast';
import type { Forecast, Place } from './types';
import { getWeatherInfo } from './weatherCodes';
import {
  formatDegrees,
  formatPlaceRegion,
  formatTemperature,
  formatUpdatedLabel,
  getWindDirection,
  roundTemperature,
  temperatureUnitSymbol,
} from './weatherFormat';

interface WeatherNowProps {
  place: Place;
  forecast: Forecast;
  phase: ForecastPhase;
  error: string | null;
  unit: TemperatureUnit;
  onRefresh: () => void;
  onRemove: () => void;
}

export function WeatherNow({
  place,
  forecast,
  phase,
  error,
  unit,
  onRefresh,
  onRemove,
}: WeatherNowProps) {
  const { current, daily } = forecast;
  const info = getWeatherInfo(current.weatherCode, current.isDay);
  const WeatherIcon = info.Icon;
  const today = daily[0];
  const theme = `weather-now weather-now--${current.isDay ? 'day' : 'night'} weather-now--${info.group}`;
  const isRefreshing = phase === 'refreshing';

  return (
    <section className={theme} aria-labelledby="weather-place-title" aria-busy={isRefreshing}>
      <header className="weather-now__top">
        <div className="weather-now__place">
          <span className="weather-now__pin" aria-hidden="true">
            <MapPin size={18} />
          </span>
          <div className="weather-now__names">
            <p className="weather-now__kicker">Right now</p>
            <h2 id="weather-place-title">{place.name}</h2>
            <p className="weather-now__region">{formatPlaceRegion(place)}</p>
          </div>
        </div>
        <div className="weather-now__actions">
          <button
            type="button"
            className="weather-now__action"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label={`Refresh weather for ${place.name}`}
            title="Refresh weather"
          >
            <RefreshCw
              size={18}
              className={isRefreshing ? 'weather-spin' : undefined}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            className="weather-now__action"
            onClick={onRemove}
            aria-label={`Remove ${place.name}`}
            title={`Remove ${place.name}`}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      {error && (
        <div className="weather-now__notice" role="alert">
          <TriangleAlert size={17} aria-hidden="true" />
          <p>{error} Showing the last saved update.</p>
          <button type="button" className="weather-now__retry" onClick={onRefresh}>
            Try again
          </button>
        </div>
      )}

      <div className="weather-now__main">
        <div className="weather-now__reading">
          <span className="weather-now__icon" aria-hidden="true">
            <WeatherIcon size={72} strokeWidth={1.5} />
          </span>
          <div className="weather-now__reading-text">
            <p className="weather-now__temp">
              <span>{roundTemperature(current.temperature, unit)}</span>
              <span className="weather-now__unit">{temperatureUnitSymbol(unit)}</span>
            </p>
            <p className="weather-now__condition">{info.label}</p>
            <p className="weather-now__range">
              High {formatDegrees(today.tempMax, unit)} <span aria-hidden="true">·</span> Low{' '}
              {formatDegrees(today.tempMin, unit)}
            </p>
          </div>
        </div>

        <dl className="weather-now__details">
          <div className="weather-now__detail">
            <dt>
              <Thermometer size={15} aria-hidden="true" />
              Feels like
            </dt>
            <dd>{formatTemperature(current.apparentTemperature, unit)}</dd>
          </div>
          <div className="weather-now__detail">
            <dt>
              <Wind size={15} aria-hidden="true" />
              Wind
            </dt>
            <dd>
              {Math.round(current.windSpeed)} km/h {getWindDirection(current.windDirection)}
            </dd>
          </div>
          <div className="weather-now__detail">
            <dt>
              <Droplets size={15} aria-hidden="true" />
              Humidity
            </dt>
            <dd>{Math.round(current.humidity)}%</dd>
          </div>
          <div className="weather-now__detail">
            <dt>
              <Umbrella size={15} aria-hidden="true" />
              Rain chance
            </dt>
            <dd>{Math.round(today.precipitationProbability)}%</dd>
          </div>
        </dl>
      </div>

      <footer className="weather-now__footer">
        <span className="weather-now__status" role="status">
          {isRefreshing ? (
            <>
              <LoaderCircle size={14} className="weather-spin" aria-hidden="true" />
              Updating forecast…
            </>
          ) : (
            formatUpdatedLabel(forecast.fetchedAt)
          )}
        </span>
        <span className="weather-now__credit">
          Times are local to {place.name} · Weather data by{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">
            Open-Meteo.com
          </a>
        </span>
      </footer>
    </section>
  );
}
