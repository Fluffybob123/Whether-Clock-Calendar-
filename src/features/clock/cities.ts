export interface City {
  /** Stable id built from the city name and country, saved on the device. */
  id: string;
  name: string;
  country: string;
  /** IANA time zone name, for example America/New_York. */
  zone: string;
  /** Lower numbers come first as popular choices. */
  featured?: number;
}

type RawCity = [name: string, country: string, zone: string, featured?: number];

const RAW_CITIES: RawCity[] = [
  // Popular cities for quick adding.
  ['Tokyo', 'Japan', 'Asia/Tokyo', 1],
  ['London', 'United Kingdom', 'Europe/London', 2],
  ['New York', 'United States', 'America/New_York', 3],
  ['Paris', 'France', 'Europe/Paris', 4],
  ['Sydney', 'Australia', 'Australia/Sydney', 5],
  ['Los Angeles', 'United States', 'America/Los_Angeles', 6],
  ['Dubai', 'United Arab Emirates', 'Asia/Dubai', 7],
  ['Singapore', 'Singapore', 'Asia/Singapore', 8],
  ['Hong Kong', 'Hong Kong', 'Asia/Hong_Kong', 9],
  ['Mumbai', 'India', 'Asia/Kolkata', 10],
  ['Berlin', 'Germany', 'Europe/Berlin', 11],
  ['Toronto', 'Canada', 'America/Toronto', 12],
  ['São Paulo', 'Brazil', 'America/Sao_Paulo', 13],
  ['Mexico City', 'Mexico', 'America/Mexico_City', 14],
  ['Cairo', 'Egypt', 'Africa/Cairo', 15],
  ['Moscow', 'Russia', 'Europe/Moscow', 16],
  ['Seoul', 'South Korea', 'Asia/Seoul', 17],
  ['Barcelona', 'Spain', 'Europe/Madrid', 18],
  ['Bangkok', 'Thailand', 'Asia/Bangkok', 19],
  ['Cape Town', 'South Africa', 'Africa/Johannesburg', 20],

  // North America and the Caribbean.
  ['Boston', 'United States', 'America/New_York'],
  ['Washington, D.C.', 'United States', 'America/New_York'],
  ['Miami', 'United States', 'America/New_York'],
  ['Atlanta', 'United States', 'America/New_York'],
  ['Chicago', 'United States', 'America/Chicago'],
  ['Houston', 'United States', 'America/Chicago'],
  ['Dallas', 'United States', 'America/Chicago'],
  ['New Orleans', 'United States', 'America/Chicago'],
  ['Denver', 'United States', 'America/Denver'],
  ['Salt Lake City', 'United States', 'America/Denver'],
  ['Phoenix', 'United States', 'America/Phoenix'],
  ['Las Vegas', 'United States', 'America/Los_Angeles'],
  ['San Francisco', 'United States', 'America/Los_Angeles'],
  ['Seattle', 'United States', 'America/Los_Angeles'],
  ['San Diego', 'United States', 'America/Los_Angeles'],
  ['Anchorage', 'United States', 'America/Anchorage'],
  ['Honolulu', 'United States', 'Pacific/Honolulu'],
  ['Montreal', 'Canada', 'America/Toronto'],
  ['Ottawa', 'Canada', 'America/Toronto'],
  ['Quebec City', 'Canada', 'America/Toronto'],
  ['Vancouver', 'Canada', 'America/Vancouver'],
  ['Calgary', 'Canada', 'America/Edmonton'],
  ['Edmonton', 'Canada', 'America/Edmonton'],
  ['Winnipeg', 'Canada', 'America/Winnipeg'],
  ['Halifax', 'Canada', 'America/Halifax'],
  ["St. John's", 'Canada', 'America/St_Johns'],
  ['Nuuk', 'Greenland', 'America/Nuuk'],
  ['Guadalajara', 'Mexico', 'America/Mexico_City'],
  ['Monterrey', 'Mexico', 'America/Monterrey'],
  ['Tijuana', 'Mexico', 'America/Tijuana'],
  ['Havana', 'Cuba', 'America/Havana'],
  ['Kingston', 'Jamaica', 'America/Jamaica'],
  ['Santo Domingo', 'Dominican Republic', 'America/Santo_Domingo'],
  ['San Juan', 'Puerto Rico', 'America/Puerto_Rico'],
  ['Nassau', 'Bahamas', 'America/Nassau'],
  ['Port-au-Prince', 'Haiti', 'America/Port-au-Prince'],
  ['Guatemala City', 'Guatemala', 'America/Guatemala'],
  ['San José', 'Costa Rica', 'America/Costa_Rica'],
  ['Panama City', 'Panama', 'America/Panama'],
  ['San Salvador', 'El Salvador', 'America/El_Salvador'],
  ['Tegucigalpa', 'Honduras', 'America/Tegucigalpa'],
  ['Managua', 'Nicaragua', 'America/Managua'],
  ['Belize City', 'Belize', 'America/Belize'],
  ['Bridgetown', 'Barbados', 'America/Barbados'],
  ['Port of Spain', 'Trinidad and Tobago', 'America/Port_of_Spain'],

  // South America.
  ['Bogotá', 'Colombia', 'America/Bogota'],
  ['Medellín', 'Colombia', 'America/Bogota'],
  ['Lima', 'Peru', 'America/Lima'],
  ['Quito', 'Ecuador', 'America/Guayaquil'],
  ['La Paz', 'Bolivia', 'America/La_Paz'],
  ['Caracas', 'Venezuela', 'America/Caracas'],
  ['Georgetown', 'Guyana', 'America/Guyana'],
  ['Paramaribo', 'Suriname', 'America/Paramaribo'],
  ['Brasília', 'Brazil', 'America/Sao_Paulo'],
  ['Rio de Janeiro', 'Brazil', 'America/Sao_Paulo'],
  ['Belo Horizonte', 'Brazil', 'America/Sao_Paulo'],
  ['Porto Alegre', 'Brazil', 'America/Sao_Paulo'],
  ['Salvador', 'Brazil', 'America/Bahia'],
  ['Recife', 'Brazil', 'America/Recife'],
  ['Fortaleza', 'Brazil', 'America/Fortaleza'],
  ['Manaus', 'Brazil', 'America/Manaus'],
  ['Buenos Aires', 'Argentina', 'America/Argentina/Buenos_Aires'],
  ['Córdoba', 'Argentina', 'America/Argentina/Cordoba'],
  ['Santiago', 'Chile', 'America/Santiago'],
  ['Asunción', 'Paraguay', 'America/Asuncion'],
  ['Montevideo', 'Uruguay', 'America/Montevideo'],

  // Europe.
  ['Dublin', 'Ireland', 'Europe/Dublin'],
  ['Edinburgh', 'United Kingdom', 'Europe/London'],
  ['Manchester', 'United Kingdom', 'Europe/London'],
  ['Lisbon', 'Portugal', 'Europe/Lisbon'],
  ['Porto', 'Portugal', 'Europe/Lisbon'],
  ['Madrid', 'Spain', 'Europe/Madrid'],
  ['Seville', 'Spain', 'Europe/Madrid'],
  ['Valencia', 'Spain', 'Europe/Madrid'],
  ['Málaga', 'Spain', 'Europe/Madrid'],
  ['Rome', 'Italy', 'Europe/Rome'],
  ['Milan', 'Italy', 'Europe/Rome'],
  ['Naples', 'Italy', 'Europe/Rome'],
  ['Turin', 'Italy', 'Europe/Rome'],
  ['Florence', 'Italy', 'Europe/Rome'],
  ['Venice', 'Italy', 'Europe/Rome'],
  ['Amsterdam', 'Netherlands', 'Europe/Amsterdam'],
  ['Brussels', 'Belgium', 'Europe/Brussels'],
  ['Zürich', 'Switzerland', 'Europe/Zurich'],
  ['Geneva', 'Switzerland', 'Europe/Zurich'],
  ['Vienna', 'Austria', 'Europe/Vienna'],
  ['Prague', 'Czechia', 'Europe/Prague'],
  ['Warsaw', 'Poland', 'Europe/Warsaw'],
  ['Kraków', 'Poland', 'Europe/Warsaw'],
  ['Budapest', 'Hungary', 'Europe/Budapest'],
  ['Stockholm', 'Sweden', 'Europe/Stockholm'],
  ['Oslo', 'Norway', 'Europe/Oslo'],
  ['Copenhagen', 'Denmark', 'Europe/Copenhagen'],
  ['Helsinki', 'Finland', 'Europe/Helsinki'],
  ['Reykjavík', 'Iceland', 'Atlantic/Reykjavik'],
  ['Athens', 'Greece', 'Europe/Athens'],
  ['Istanbul', 'Türkiye', 'Europe/Istanbul'],
  ['Ankara', 'Türkiye', 'Europe/Istanbul'],
  ['Kyiv', 'Ukraine', 'Europe/Kyiv'],
  ['Bucharest', 'Romania', 'Europe/Bucharest'],
  ['Sofia', 'Bulgaria', 'Europe/Sofia'],
  ['Belgrade', 'Serbia', 'Europe/Belgrade'],
  ['Zagreb', 'Croatia', 'Europe/Zagreb'],
  ['Ljubljana', 'Slovenia', 'Europe/Ljubljana'],
  ['Sarajevo', 'Bosnia and Herzegovina', 'Europe/Sarajevo'],
  ['Skopje', 'North Macedonia', 'Europe/Skopje'],
  ['Tirana', 'Albania', 'Europe/Tirane'],
  ['Riga', 'Latvia', 'Europe/Riga'],
  ['Tallinn', 'Estonia', 'Europe/Tallinn'],
  ['Vilnius', 'Lithuania', 'Europe/Vilnius'],
  ['Minsk', 'Belarus', 'Europe/Minsk'],
  ['Chișinău', 'Moldova', 'Europe/Chisinau'],
  ['Munich', 'Germany', 'Europe/Berlin'],
  ['Frankfurt', 'Germany', 'Europe/Berlin'],
  ['Hamburg', 'Germany', 'Europe/Berlin'],
  ['Marseille', 'France', 'Europe/Paris'],
  ['Lyon', 'France', 'Europe/Paris'],

  // Africa.
  ['Johannesburg', 'South Africa', 'Africa/Johannesburg'],
  ['Durban', 'South Africa', 'Africa/Johannesburg'],
  ['Nairobi', 'Kenya', 'Africa/Nairobi'],
  ['Lagos', 'Nigeria', 'Africa/Lagos'],
  ['Abuja', 'Nigeria', 'Africa/Lagos'],
  ['Accra', 'Ghana', 'Africa/Accra'],
  ['Abidjan', "Côte d'Ivoire", 'Africa/Abidjan'],
  ['Dakar', 'Senegal', 'Africa/Dakar'],
  ['Casablanca', 'Morocco', 'Africa/Casablanca'],
  ['Marrakesh', 'Morocco', 'Africa/Casablanca'],
  ['Algiers', 'Algeria', 'Africa/Algiers'],
  ['Tunis', 'Tunisia', 'Africa/Tunis'],
  ['Tripoli', 'Libya', 'Africa/Tripoli'],
  ['Addis Ababa', 'Ethiopia', 'Africa/Addis_Ababa'],
  ['Kampala', 'Uganda', 'Africa/Kampala'],
  ['Kigali', 'Rwanda', 'Africa/Kigali'],
  ['Dar es Salaam', 'Tanzania', 'Africa/Dar_es_Salaam'],
  ['Luanda', 'Angola', 'Africa/Luanda'],
  ['Harare', 'Zimbabwe', 'Africa/Harare'],
  ['Maputo', 'Mozambique', 'Africa/Maputo'],
  ['Windhoek', 'Namibia', 'Africa/Windhoek'],
  ['Gaborone', 'Botswana', 'Africa/Gaborone'],
  ['Lusaka', 'Zambia', 'Africa/Lusaka'],
  ['Kinshasa', 'DR Congo', 'Africa/Kinshasa'],
  ['Khartoum', 'Sudan', 'Africa/Khartoum'],
  ['Mogadishu', 'Somalia', 'Africa/Mogadishu'],
  ['Djibouti City', 'Djibouti', 'Africa/Djibouti'],
  ['Port Louis', 'Mauritius', 'Indian/Mauritius'],
  ['Antananarivo', 'Madagascar', 'Indian/Antananarivo'],

  // Middle East and Central Asia.
  ['Abu Dhabi', 'United Arab Emirates', 'Asia/Dubai'],
  ['Doha', 'Qatar', 'Asia/Qatar'],
  ['Riyadh', 'Saudi Arabia', 'Asia/Riyadh'],
  ['Jeddah', 'Saudi Arabia', 'Asia/Riyadh'],
  ['Kuwait City', 'Kuwait', 'Asia/Kuwait'],
  ['Manama', 'Bahrain', 'Asia/Bahrain'],
  ['Muscat', 'Oman', 'Asia/Muscat'],
  ['Tehran', 'Iran', 'Asia/Tehran'],
  ['Baghdad', 'Iraq', 'Asia/Baghdad'],
  ['Amman', 'Jordan', 'Asia/Amman'],
  ['Beirut', 'Lebanon', 'Asia/Beirut'],
  ['Damascus', 'Syria', 'Asia/Damascus'],
  ['Jerusalem', 'Israel', 'Asia/Jerusalem'],
  ['Tel Aviv', 'Israel', 'Asia/Jerusalem'],
  ['Tbilisi', 'Georgia', 'Asia/Tbilisi'],
  ['Yerevan', 'Armenia', 'Asia/Yerevan'],
  ['Baku', 'Azerbaijan', 'Asia/Baku'],
  ['Tashkent', 'Uzbekistan', 'Asia/Tashkent'],
  ['Almaty', 'Kazakhstan', 'Asia/Almaty'],
  ['Astana', 'Kazakhstan', 'Asia/Almaty'],
  ['Bishkek', 'Kyrgyzstan', 'Asia/Bishkek'],
  ['Ulaanbaatar', 'Mongolia', 'Asia/Ulaanbaatar'],

  // South, East, and Southeast Asia.
  ['New Delhi', 'India', 'Asia/Kolkata'],
  ['Bengaluru', 'India', 'Asia/Kolkata'],
  ['Hyderabad', 'India', 'Asia/Kolkata'],
  ['Chennai', 'India', 'Asia/Kolkata'],
  ['Kolkata', 'India', 'Asia/Kolkata'],
  ['Pune', 'India', 'Asia/Kolkata'],
  ['Ahmedabad', 'India', 'Asia/Kolkata'],
  ['Karachi', 'Pakistan', 'Asia/Karachi'],
  ['Lahore', 'Pakistan', 'Asia/Karachi'],
  ['Islamabad', 'Pakistan', 'Asia/Karachi'],
  ['Dhaka', 'Bangladesh', 'Asia/Dhaka'],
  ['Colombo', 'Sri Lanka', 'Asia/Colombo'],
  ['Kathmandu', 'Nepal', 'Asia/Kathmandu'],
  ['Kabul', 'Afghanistan', 'Asia/Kabul'],
  ['Beijing', 'China', 'Asia/Shanghai'],
  ['Shanghai', 'China', 'Asia/Shanghai'],
  ['Shenzhen', 'China', 'Asia/Shanghai'],
  ['Guangzhou', 'China', 'Asia/Shanghai'],
  ['Chengdu', 'China', 'Asia/Shanghai'],
  ['Chongqing', 'China', 'Asia/Shanghai'],
  ["Xi'an", 'China', 'Asia/Shanghai'],
  ['Hangzhou', 'China', 'Asia/Shanghai'],
  ['Wuhan', 'China', 'Asia/Shanghai'],
  ['Macau', 'Macau', 'Asia/Macau'],
  ['Taipei', 'Taiwan', 'Asia/Taipei'],
  ['Kaohsiung', 'Taiwan', 'Asia/Taipei'],
  ['Osaka', 'Japan', 'Asia/Tokyo'],
  ['Kyoto', 'Japan', 'Asia/Tokyo'],
  ['Sapporo', 'Japan', 'Asia/Tokyo'],
  ['Busan', 'South Korea', 'Asia/Seoul'],
  ['Pyongyang', 'North Korea', 'Asia/Pyongyang'],
  ['Chiang Mai', 'Thailand', 'Asia/Bangkok'],
  ['Hanoi', 'Vietnam', 'Asia/Ho_Chi_Minh'],
  ['Ho Chi Minh City', 'Vietnam', 'Asia/Ho_Chi_Minh'],
  ['Phnom Penh', 'Cambodia', 'Asia/Phnom_Penh'],
  ['Vientiane', 'Laos', 'Asia/Vientiane'],
  ['Yangon', 'Myanmar', 'Asia/Yangon'],
  ['Kuala Lumpur', 'Malaysia', 'Asia/Kuala_Lumpur'],
  ['Jakarta', 'Indonesia', 'Asia/Jakarta'],
  ['Denpasar (Bali)', 'Indonesia', 'Asia/Makassar'],
  ['Surabaya', 'Indonesia', 'Asia/Jakarta'],
  ['Manila', 'Philippines', 'Asia/Manila'],
  ['Cebu City', 'Philippines', 'Asia/Manila'],
  ['Bandar Seri Begawan', 'Brunei', 'Asia/Brunei'],

  // Oceania and the Pacific.
  ['Melbourne', 'Australia', 'Australia/Melbourne'],
  ['Brisbane', 'Australia', 'Australia/Brisbane'],
  ['Perth', 'Australia', 'Australia/Perth'],
  ['Adelaide', 'Australia', 'Australia/Adelaide'],
  ['Canberra', 'Australia', 'Australia/Sydney'],
  ['Hobart', 'Australia', 'Australia/Hobart'],
  ['Darwin', 'Australia', 'Australia/Darwin'],
  ['Auckland', 'New Zealand', 'Pacific/Auckland'],
  ['Wellington', 'New Zealand', 'Pacific/Auckland'],
  ['Christchurch', 'New Zealand', 'Pacific/Auckland'],
  ['Port Moresby', 'Papua New Guinea', 'Pacific/Port_Moresby'],
  ['Suva', 'Fiji', 'Pacific/Fiji'],
  ['Nouméa', 'New Caledonia', 'Pacific/Noumea'],
  ['Papeete', 'French Polynesia', 'Pacific/Tahiti'],
  ['Apia', 'Samoa', 'Pacific/Apia'],
  ["Nuku'alofa", 'Tonga', 'Pacific/Tongatapu'],
  ['Port Vila', 'Vanuatu', 'Pacific/Efate'],
  ['Honiara', 'Solomon Islands', 'Pacific/Guadalcanal'],
];

const COUNTRY_ALIASES: Record<string, string> = {
  'United States': 'USA US America',
  'United Kingdom': 'UK Britain Great Britain England Scotland Wales',
  'United Arab Emirates': 'UAE',
  'South Korea': 'Korea Republic of Korea',
  'North Korea': 'DPRK',
  Czechia: 'Czech Republic',
  Türkiye: 'Turkey',
  "Côte d'Ivoire": 'Ivory Coast',
  'DR Congo': 'Democratic Republic of the Congo DRC',
  Russia: 'Russian Federation',
  Vietnam: 'Viet Nam',
  Syria: 'Syrian Arab Republic',
  Taiwan: 'Chinese Taipei',
  'Hong Kong': 'HK',
  Macau: 'Macao',
  Moldova: 'Republic of Moldova',
  'North Macedonia': 'Macedonia',
};

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const CITIES: City[] = RAW_CITIES.map(([name, country, zone, featured]) => ({
  id: `${slugify(name)}-${slugify(country)}`,
  name,
  country,
  zone,
  ...(featured !== undefined ? { featured } : {}),
}));

export const CITY_BY_ID = new Map(CITIES.map((city) => [city.id, city]));

export const FEATURED_CITIES: City[] = CITIES.filter(
  (city) => city.featured !== undefined,
).sort((first, second) => (first.featured ?? 0) - (second.featured ?? 0));

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SEARCH_INDEX = CITIES.map((city) => {
  const name = normalizeSearch(city.name);
  const text = normalizeSearch(
    `${city.name} ${city.country} ${COUNTRY_ALIASES[city.country] ?? ''} ${city.zone}`,
  );
  return {
    city,
    name,
    compactName: name.replace(/ /g, ''),
    text,
    compact: text.replace(/ /g, ''),
  };
});

/** Finds cities by name, country, common country alias, or time zone. */
export function searchCities(query: string, limit = 40): City[] {
  const normalized = normalizeSearch(query);
  if (!normalized) return FEATURED_CITIES.slice(0, limit);

  const tokens = normalized.split(' ');
  const compactQuery = normalized.replace(/ /g, '');
  // Joined matching handles punctuation gaps such as "washington dc" for "Washington, D.C.".
  // Keep it to multi-word searches so short words like "usa" do not match inside other names.
  const useCompact = tokens.length > 1 && compactQuery.length >= 5;

  function relevance(entry: (typeof SEARCH_INDEX)[number]): number | null {
    const words = entry.text.split(' ');
    const nameWords = entry.name.split(' ');
    const compactMatch = useCompact && entry.compact.includes(compactQuery);
    const wordMatch = tokens.every((token) => words.some((word) => word.startsWith(token)));
    if (!wordMatch && !compactMatch) return null;
    if (entry.name === normalized || (useCompact && entry.compactName === compactQuery)) return 0;
    if (entry.name.startsWith(normalized) || (useCompact && entry.compactName.startsWith(compactQuery))) return 1;
    if (entry.name.includes(normalized) || (useCompact && entry.compactName.includes(compactQuery))) return 2;
    if (tokens.every((token) => nameWords.some((word) => word.startsWith(token)))) return 3;
    // Whole-word matches in the country, alias, or zone beat prefix matches (UK beats Ukraine).
    return tokens.every((token) => words.includes(token)) ? 4 : 5;
  }

  const matches: Array<{ city: City; score: number }> = [];
  for (const entry of SEARCH_INDEX) {
    const score = relevance(entry);
    if (score !== null) matches.push({ city: entry.city, score });
  }

  matches.sort((first, second) => {
    const scoreDelta = first.score - second.score;
    if (scoreDelta !== 0) return scoreDelta;
    const firstRank = first.city.featured ?? Number.MAX_SAFE_INTEGER;
    const secondRank = second.city.featured ?? Number.MAX_SAFE_INTEGER;
    return firstRank - secondRank || first.city.name.localeCompare(second.city.name);
  });

  return matches.slice(0, limit).map((match) => match.city);
}
