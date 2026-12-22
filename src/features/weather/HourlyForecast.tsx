import { Droplets } from 'lucide-react';
import type { TemperatureUnit } from '../../lib/preferences';
import type { HourlyPoint } from './types';
import { getWeatherInfo } from './weatherCodes';
import { formatDegrees, formatHour } from './weatherFormat';

interface HourlyForecastProps {
  hours: HourlyPoint[];
  placeName: string;
  unit: TemperatureUnit;
}

export function HourlyForecast({ hours, placeName, unit }: HourlyForecastProps) {
  return (
    <section className="weather-hourly" aria-labelledby="hourly-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Hourly</p>
          <h2 id="hourly-title">The next 24 hours.</h2>
        </div>
        <p>Local time in {placeName}. Scroll sideways for later hours.</p>
      </div>

      <ol
        className="hourly-strip"
        tabIndex={0}
        aria-label={`Hourly forecast for ${placeName}, next 24 hours. Scroll or use the arrow keys for later hours.`}
      >
        {hours.map((hour, index) => {
          const info = getWeatherInfo(hour.weatherCode, hour.isDay);
          const Icon = info.Icon;
          const rain = Math.round(hour.precipitationProbability);
          return (
            <li key={hour.time} className={`hour-card${index === 0 ? ' is-now' : ''}`}>
              <span className="hour-card__time">{index === 0 ? 'Now' : formatHour(hour.time)}</span>
              <span
                className={`hour-card__icon hour-card__icon--${info.group}${hour.isDay ? '' : ' hour-card__icon--night'}`}
                aria-hidden="true"
              >
                <Icon size={24} strokeWidth={1.7} />
              </span>
              <span className="hour-card__temp">{formatDegrees(hour.temperature, unit)}</span>
              <span className="hour-card__rain">
                <Droplets size={12} aria-hidden="true" />
                {rain}%
              </span>
              <span className="sr-only">{info.label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
