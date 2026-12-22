import { Globe2, Moon, Sun, Sunset, X, type LucideIcon } from 'lucide-react';
import type { City } from './cities';
import { getZoneSnapshot, type DayPhase } from './worldTime';

interface WorldClockCardProps {
  city: City;
  now: Date;
  onRemove: (city: City) => void;
}

const PHASE_ICONS: Record<DayPhase, LucideIcon> = {
  day: Sun,
  dusk: Sunset,
  night: Moon,
};

export function WorldClockCard({ city, now, onRemove }: WorldClockCardProps) {
  const snapshot = getZoneSnapshot(now, city.zone);
  const PhaseIcon = PHASE_ICONS[snapshot.phase];

  return (
    <article
      className={`world-card world-card--${snapshot.phase}`}
      aria-labelledby={`world-city-${city.id}`}
    >
      <header className="world-card__header">
        <div className="world-card__place">
          <span className="world-card__badge" aria-hidden="true">
            <PhaseIcon size={19} strokeWidth={1.9} />
          </span>
          <div className="world-card__names">
            <h3 id={`world-city-${city.id}`}>{city.name}</h3>
            <p>{city.country}</p>
          </div>
        </div>
        <button
          type="button"
          className="world-card__remove"
          onClick={() => onRemove(city)}
          aria-label={`Remove ${city.name}`}
          title={`Remove ${city.name}`}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </header>

      <p className="world-card__time">
        <time
          dateTime={now.toISOString()}
          aria-label={`${city.name} local time ${snapshot.time}, ${snapshot.dateText}`}
        >
          <span>{snapshot.time}</span>
          <span className="world-card__seconds" aria-hidden="true">
            {snapshot.seconds}
          </span>
        </time>
      </p>

      <p className="world-card__date">
        <span>{snapshot.dateText}</span>
        {snapshot.dayTag && <span className="world-card__day">{snapshot.dayTag}</span>}
      </p>

      <p className="world-card__diff">{snapshot.diffText}</p>

      <div className="world-card__meta">
        <span className="world-card__zone" title="Time zone">
          <Globe2 size={14} aria-hidden="true" />
          {snapshot.zoneText}
        </span>
        <span className="world-card__offset" title="Time zone offset">
          {snapshot.offsetLabel}
        </span>
      </div>
    </article>
  );
}
