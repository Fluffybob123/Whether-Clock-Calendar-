import {
  Droplets,
  ShieldCheck,
  Snowflake,
  ThermometerSnowflake,
  ThermometerSun,
  TriangleAlert,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import type { WeatherAlert, WeatherAlertId } from './weatherAlerts';

const ALERT_ICONS: Record<WeatherAlertId, LucideIcon> = {
  thunderstorm: TriangleAlert,
  'snow-ice': Snowflake,
  rain: Droplets,
  heat: ThermometerSun,
  freeze: ThermometerSnowflake,
  wind: Wind,
};

interface WeatherAlertsProps {
  alerts: WeatherAlert[];
  placeName: string;
}

/**
 * Shows forecast-based notices for the selected place. These are not official
 * weather warnings, and the section says so.
 */
export function WeatherAlerts({ alerts, placeName }: WeatherAlertsProps) {
  if (alerts.length === 0) {
    return (
      <section className="weather-notices weather-notices--calm" aria-label="Weather notices">
        <span className="weather-notices__calm-icon" aria-hidden="true">
          <ShieldCheck size={16} />
        </span>
        <p>No weather notices for this place right now.</p>
      </section>
    );
  }

  return (
    <section className="weather-notices" aria-labelledby="weather-notices-title">
      <header className="weather-notices__head">
        <span className="weather-notices__icon" aria-hidden="true">
          <TriangleAlert size={20} />
        </span>
        <div className="weather-notices__heading">
          <p className="eyebrow">Open-Meteo forecast</p>
          <h2 id="weather-notices-title">Weather notices for {placeName}</h2>
        </div>
      </header>

      <ul className="weather-notices__list">
        {alerts.map((alert) => {
          const Icon = ALERT_ICONS[alert.id];
          return (
            <li key={alert.id} className={`weather-notice weather-notice--${alert.severity}`}>
              <span className="weather-notice__icon" aria-hidden="true">
                <Icon size={19} />
              </span>
              <div className="weather-notice__body">
                <div className="weather-notice__top">
                  <h3>{alert.title}</h3>
                  <span className="weather-notice__level">
                    {alert.severity === 'high' ? 'High priority' : 'Medium priority'}
                  </span>
                </div>
                <p>{alert.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <p className="weather-notices__source">
        Based on the Open-Meteo forecast, not an official weather warning.
      </p>
    </section>
  );
}
