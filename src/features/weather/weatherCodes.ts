import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudHail,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudRainWind,
  CloudSnow,
  CloudSun,
  Moon,
  Sun,
  type LucideIcon,
} from 'lucide-react';

export type WeatherGroup = 'clear' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';

export interface WeatherInfo {
  /** Plain-English description of the WMO weather code. */
  label: string;
  /** Group used for colors and icons. */
  group: WeatherGroup;
  Icon: LucideIcon;
}

/**
 * Turns Open-Meteo WMO weather codes into a short label, a color group,
 * and an icon. Clear and cloudy skies use a sun or moon icon at night.
 */
export function getWeatherInfo(code: number, isDay: boolean): WeatherInfo {
  switch (code) {
    case 0:
      return { label: 'Clear sky', group: 'clear', Icon: isDay ? Sun : Moon };
    case 1:
      return { label: 'Mainly clear', group: 'clear', Icon: isDay ? CloudSun : CloudMoon };
    case 2:
      return { label: 'Partly cloudy', group: 'cloud', Icon: isDay ? CloudSun : CloudMoon };
    case 3:
      return { label: 'Overcast', group: 'cloud', Icon: Cloud };
    case 45:
      return { label: 'Fog', group: 'fog', Icon: CloudFog };
    case 48:
      return { label: 'Freezing fog', group: 'fog', Icon: CloudFog };
    case 51:
      return { label: 'Light drizzle', group: 'rain', Icon: CloudDrizzle };
    case 53:
      return { label: 'Drizzle', group: 'rain', Icon: CloudDrizzle };
    case 55:
      return { label: 'Heavy drizzle', group: 'rain', Icon: CloudDrizzle };
    case 56:
    case 57:
      return { label: 'Freezing drizzle', group: 'rain', Icon: CloudHail };
    case 61:
      return { label: 'Light rain', group: 'rain', Icon: CloudRain };
    case 63:
      return { label: 'Rain', group: 'rain', Icon: CloudRain };
    case 65:
      return { label: 'Heavy rain', group: 'rain', Icon: CloudRain };
    case 66:
    case 67:
      return { label: 'Freezing rain', group: 'rain', Icon: CloudHail };
    case 71:
      return { label: 'Light snow', group: 'snow', Icon: CloudSnow };
    case 73:
      return { label: 'Snow', group: 'snow', Icon: CloudSnow };
    case 75:
      return { label: 'Heavy snow', group: 'snow', Icon: CloudSnow };
    case 77:
      return { label: 'Snow grains', group: 'snow', Icon: CloudSnow };
    case 80:
      return { label: 'Light rain showers', group: 'rain', Icon: CloudRainWind };
    case 81:
      return { label: 'Rain showers', group: 'rain', Icon: CloudRainWind };
    case 82:
      return { label: 'Heavy rain showers', group: 'rain', Icon: CloudRainWind };
    case 85:
      return { label: 'Light snow showers', group: 'snow', Icon: CloudSnow };
    case 86:
      return { label: 'Snow showers', group: 'snow', Icon: CloudSnow };
    case 95:
      return { label: 'Thunderstorm', group: 'storm', Icon: CloudLightning };
    case 96:
      return { label: 'Thunderstorm with light hail', group: 'storm', Icon: CloudLightning };
    case 99:
      return { label: 'Thunderstorm with heavy hail', group: 'storm', Icon: CloudLightning };
    default:
      return { label: 'Unsettled', group: 'cloud', Icon: Cloud };
  }
}
