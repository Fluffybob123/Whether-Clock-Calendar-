import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, CloudSun, MapPin } from 'lucide-react';
import { usePreferences } from '../../lib/preferences';
import type { Forecast, Place } from './types';
import { useForecast } from './useForecast';
import { useWeatherPlaces } from './WeatherPlacesProvider';
import { getWeatherInfo } from './weatherCodes';
import { loadCachedForecast } from './weatherStorage';
import {
  formatDegrees,
  formatPlaceRegion,
  formatTemperature,
  formatUpdatedLabel,
} from './weatherFormat';
import './weather.css';

interface TodayWeatherProps {
  /** Local time of the Today page, used for the "Updated …" line. */
  now?: Date;
}

interface SavedCard {
  place: Place;
  cached: Forecast | null;
}

/**
 * Weather on the Today page: the default place with live or cached data, and a
 * small card for each other saved place with its last saved reading.
 */
export function TodayWeather({ now = new Date() }: TodayWeatherProps) {
  const { places, defaultPlace: selectedPlace } = useWeatherPlaces();
  const forecast = useForecast(selectedPlace);
  const { preferences } = usePreferences();
  const unit = preferences.temperatureUnit;

  const cachedAt = forecast.data?.fetchedAt ?? 0;
  const savedCards = useMemo<SavedCard[]>(() => {
    const cards: SavedCard[] = [];
    for (const place of places) {
      if (place.id === selectedPlace?.id) continue;
      cards.push({ place, cached: loadCachedForecast(place.id) });
    }
    return cards;
  }, [places, selectedPlace?.id, cachedAt]);

  const data = forecast.data;
  const info = data ? getWeatherInfo(data.current.weatherCode, data.current.isDay) : null;
  const WeatherIcon = info?.Icon ?? null;
  const today = data?.daily[0];

  return (
    <section className="today-weather" aria-labelledby="today-weather-title">
      <div className="section-heading today-weather__heading">
        <div>
          <p className="eyebrow">Weather</p>
          <h2 id="today-weather-title">Weather now</h2>
        </div>
        <Link to="/weather" className="today-weather__link">
          Open weather
          <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>

      {!selectedPlace ? (
        <div className="today-weather__empty">
          <span className="today-weather__empty-icon" aria-hidden="true">
            <CloudSun size={21} strokeWidth={1.9} />
          </span>
          <p>
            No places saved yet. <Link to="/weather">Open Weather</Link> to add a place and
            see its weather here.
          </p>
        </div>
      ) : (
        <div className="today-weather__grid">
          <Link to="/weather" className="today-weather__tile today-weather__tile--default">
            <div className="today-weather__tile-top">
              <span className="today-weather__place">
                <MapPin size={14} aria-hidden="true" />
                {selectedPlace.name}
              </span>
              <span className="today-weather__tag">Default</span>
            </div>
            <p className="today-weather__region">{formatPlaceRegion(selectedPlace)}</p>

            {data && info && WeatherIcon && today ? (
              <>
                <div className="today-weather__reading">
                  <span className="today-weather__icon" aria-hidden="true">
                    <WeatherIcon size={40} strokeWidth={1.6} />
                  </span>
                  <div>
                    <p className="today-weather__temp">
                      {formatTemperature(data.current.temperature, unit)}
                    </p>
                    <p className="today-weather__condition">{info.label}</p>
                  </div>
                </div>
                <p className="today-weather__range">
                  High {formatDegrees(today.tempMax, unit)}
                  <span aria-hidden="true"> · </span>
                  <span className="sr-only">, </span>
                  Low {formatDegrees(today.tempMin, unit)}
                  <span className="today-weather__updated">
                    {formatUpdatedLabel(data.fetchedAt, now.getTime())}
                  </span>
                </p>
                {forecast.error ? (
                  <p className="today-weather__note" role="status">
                    {forecast.error} Showing the last saved update.
                  </p>
                ) : null}
              </>
            ) : forecast.phase === 'error' ? (
              <p className="today-weather__note" role="status">
                {forecast.error ?? 'Weather is not available right now.'} Open Weather to try
                again.
              </p>
            ) : (
              <p className="today-weather__note" role="status">
                Loading weather for {selectedPlace.name}…
              </p>
            )}
          </Link>

          {savedCards.map(({ place, cached }) => {
            const cachedInfo = cached
              ? getWeatherInfo(cached.current.weatherCode, cached.current.isDay)
              : null;
            const cachedToday = cached?.daily[0];
            return (
              <Link key={place.id} to="/weather" className="today-weather__tile today-weather__tile--saved">
                <span className="today-weather__place today-weather__place--small">
                  <MapPin size={13} aria-hidden="true" />
                  {place.name}
                </span>
                {cached && cachedInfo && cachedToday ? (
                  <>
                    <p className="today-weather__saved-temp">
                      {formatTemperature(cached.current.temperature, unit)}
                    </p>
                    <p className="today-weather__saved-condition">{cachedInfo.label}</p>
                    <p className="today-weather__range">
                      High {formatDegrees(cachedToday.tempMax, unit)}
                      <span aria-hidden="true"> · </span>
                      <span className="sr-only">, </span>
                      Low {formatDegrees(cachedToday.tempMin, unit)}
                    </p>
                  </>
                ) : (
                  <p className="today-weather__note">Open to load the weather.</p>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
