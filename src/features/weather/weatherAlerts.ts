import type { TemperatureUnit } from '../../lib/preferences';
import type { Forecast } from './types';
import { formatHour, formatTemperature } from './weatherFormat';

/**
 * Forecast-based weather notices. Open-Meteo does not provide official
 * government warnings, so these come only from the forecast data the app
 * already loads. They are not official weather warnings.
 */

export type WeatherAlertSeverity = 'high' | 'medium';

export type WeatherAlertId = 'thunderstorm' | 'snow-ice' | 'rain' | 'heat' | 'freeze' | 'wind';

export interface WeatherAlert {
  id: WeatherAlertId;
  severity: WeatherAlertSeverity;
  title: string;
  detail: string;
}

const THUNDER_CODES: readonly number[] = [95, 96, 99];
const SNOW_ICE_CODES: ReadonlySet<number> = new Set([56, 57, 66, 67, 71, 73, 75, 77, 85, 86]);
const RAIN_LOOKAHEAD_HOURS = 12;
const RAIN_CHANCE_PERCENT = 70;
const HEAT_CELSIUS = 35;
const FREEZE_CELSIUS = -10;
const WIND_KMH = 50;

function hasThunder(code: number): boolean {
  return THUNDER_CODES.includes(code);
}

/**
 * Returns short, plain notices for one place. Thunderstorms take priority over
 * rain, and snow or ice also replaces the rain notice. Thresholds are checked
 * in Celsius (the stored unit); temperatures in the text use the chosen unit.
 */
export function getWeatherAlerts(
  forecast: Forecast,
  unit: TemperatureUnit = 'celsius',
): WeatherAlert[] {
  const alerts: WeatherAlert[] = [];
  const today = forecast.daily[0];
  const hours = forecast.hourly;

  const stormHour = hours.find((hour) => hasThunder(hour.weatherCode));
  const stormToday = today !== undefined && hasThunder(today.weatherCode);
  const hasStorm = stormHour !== undefined || stormToday;
  if (hasStorm) {
    alerts.push({
      id: 'thunderstorm',
      severity: 'high',
      title: 'Thunderstorms possible',
      detail: stormHour
        ? `The forecast shows thunderstorms in the next 24 hours, starting around ${formatHour(stormHour.time)}. Stay indoors when you hear thunder.`
        : 'The forecast shows thunderstorms today. Stay indoors when you hear thunder.',
    });
  }

  const iceHour = hours.find((hour) => SNOW_ICE_CODES.has(hour.weatherCode));
  const iceToday = today !== undefined && SNOW_ICE_CODES.has(today.weatherCode);
  const hasIce = iceHour !== undefined || iceToday;
  if (hasIce) {
    alerts.push({
      id: 'snow-ice',
      severity: 'medium',
      title: 'Snow or ice possible',
      detail: iceHour
        ? `The forecast shows snow or ice around ${formatHour(iceHour.time)}. Roads and paths may be slippery.`
        : 'The forecast shows snow or ice today. Roads and paths may be slippery.',
    });
  }

  // Rain is left out when a thunderstorm or snow notice already covers it.
  if (!hasStorm && !hasIce) {
    const wetHour = hours
      .slice(0, RAIN_LOOKAHEAD_HOURS)
      .find((hour) => hour.precipitationProbability >= RAIN_CHANCE_PERCENT);
    if (wetHour) {
      alerts.push({
        id: 'rain',
        severity: 'medium',
        title: 'Rain likely',
        detail: `The chance of rain is ${Math.round(wetHour.precipitationProbability)}% around ${formatHour(wetHour.time)}. Bring rain gear.`,
      });
    } else if (today && today.precipitationProbability >= RAIN_CHANCE_PERCENT) {
      alerts.push({
        id: 'rain',
        severity: 'medium',
        title: 'Rain likely',
        detail: `Today's chance of rain is ${Math.round(today.precipitationProbability)}%. Bring rain gear.`,
      });
    }
  }

  if (today && today.tempMax >= HEAT_CELSIUS) {
    alerts.push({
      id: 'heat',
      severity: 'medium',
      title: 'High heat',
      detail: `The high today is ${formatTemperature(today.tempMax, unit)}. Stay cool and drink water.`,
    });
  }

  if (today && today.tempMin <= FREEZE_CELSIUS) {
    alerts.push({
      id: 'freeze',
      severity: 'medium',
      title: 'Hard freeze',
      detail: `The low today is ${formatTemperature(today.tempMin, unit)}. Protect pipes, plants, and pets.`,
    });
  }

  if (forecast.current.windSpeed >= WIND_KMH) {
    alerts.push({
      id: 'wind',
      severity: 'medium',
      title: 'Strong wind now',
      detail: `Wind is ${Math.round(forecast.current.windSpeed)} km/h right now. Secure loose items outdoors.`,
    });
  }

  return alerts;
}
