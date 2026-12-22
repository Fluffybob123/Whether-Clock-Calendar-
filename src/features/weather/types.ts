export interface Place {
  id: string;
  name: string;
  admin1?: string;
  country?: string;
  latitude: number;
  longitude: number;
  timezone?: string;
  source: 'search' | 'location';
}

export interface CurrentWeather {
  time: string;
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  isDay: boolean;
  weatherCode: number;
  windSpeed: number;
  windDirection: number;
}

export interface HourlyPoint {
  time: string;
  temperature: number;
  weatherCode: number;
  precipitationProbability: number;
  isDay: boolean;
}

export interface DailyPoint {
  date: string;
  weatherCode: number;
  tempMax: number;
  tempMin: number;
  precipitationProbability: number;
  sunrise: string;
  sunset: string;
}

/** A compact forecast kept in memory and in the device cache. Times are local to the place. */
export interface Forecast {
  latitude: number;
  longitude: number;
  timezone: string;
  timezoneAbbreviation: string;
  utcOffsetSeconds: number;
  fetchedAt: number;
  current: CurrentWeather;
  /** The next 24 hours, starting with the current hour. */
  hourly: HourlyPoint[];
  /** Seven daily entries, starting with today in the place's time zone. */
  daily: DailyPoint[];
}
