import { Droplets, Sunrise, Sunset } from 'lucide-react';
import type { TemperatureUnit } from '../../lib/preferences';
import type { DailyPoint } from './types';
import { getWeatherInfo } from './weatherCodes';
import {
  formatDegrees,
  formatForecastDate,
  formatForecastDay,
  formatSunTime,
  roundTemperature,
  temperatureUnitName,
} from './weatherFormat';

interface DailyForecastProps {
  days: DailyPoint[];
  placeName: string;
  unit: TemperatureUnit;
}

export function DailyForecast({ days, placeName, unit }: DailyForecastProps) {
  const weekMin = Math.min(...days.map((day) => day.tempMin));
  const weekMax = Math.max(...days.map((day) => day.tempMax));
  const span = Math.max(1, weekMax - weekMin);
  const unitName = temperatureUnitName(unit);

  return (
    <section className="weather-daily" aria-labelledby="daily-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">7-day forecast</p>
          <h2 id="daily-title">The week ahead.</h2>
        </div>
        <p>Highs, lows, rain chance, and daylight for {placeName}.</p>
      </div>

      <ol className="daily-list">
        {days.map((day, index) => {
          const info = getWeatherInfo(day.weatherCode, true);
          const Icon = info.Icon;
          const rain = Math.round(day.precipitationProbability);
          const low = roundTemperature(day.tempMin, unit);
          const high = roundTemperature(day.tempMax, unit);
          const left = Math.max(0, Math.min(100, ((day.tempMin - weekMin) / span) * 100));
          const width = Math.max(
            8,
            Math.min(100 - left, ((day.tempMax - day.tempMin) / span) * 100),
          );

          return (
            <li key={day.date} className={`daily-row${index === 0 ? ' is-today' : ''}`}>
              <div className="daily-row__day">
                <strong>{formatForecastDay(day.date, index)}</strong>
                <span>{formatForecastDate(day.date)}</span>
              </div>

              <div className="daily-row__summary">
                <span
                  className={`daily-row__icon daily-row__icon--${info.group}`}
                  aria-hidden="true"
                >
                  <Icon size={23} strokeWidth={1.7} />
                </span>
                <span className="daily-row__desc">{info.label}</span>
              </div>

              <div className="daily-row__rain">
                <Droplets size={13} aria-hidden="true" />
                <span aria-hidden="true">{rain}%</span>
                <span className="sr-only">{rain}% chance of rain</span>
              </div>

              <div className="daily-row__temps">
                <span className="daily-row__low">
                  <span aria-hidden="true">{formatDegrees(day.tempMin, unit)}</span>
                  <span className="sr-only">
                    Low {low} degrees {unitName}
                  </span>
                </span>
                <span className="daily-row__track" aria-hidden="true">
                  <span
                    className="daily-row__bar"
                    style={{ left: `${left}%`, width: `${width}%` }}
                  />
                </span>
                <span className="daily-row__high">
                  <span aria-hidden="true">{formatDegrees(day.tempMax, unit)}</span>
                  <span className="sr-only">
                    High {high} degrees {unitName}
                  </span>
                </span>
              </div>

              <div className="daily-row__sun">
                <span>
                  <Sunrise size={14} aria-hidden="true" />
                  <span className="sr-only">Sunrise </span>
                  {formatSunTime(day.sunrise)}
                </span>
                <span>
                  <Sunset size={14} aria-hidden="true" />
                  <span className="sr-only">Sunset </span>
                  {formatSunTime(day.sunset)}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
