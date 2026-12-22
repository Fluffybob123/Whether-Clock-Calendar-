import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, CircleAlert, Globe2, Plus, Search, X } from 'lucide-react';
import { searchCities, type City } from './cities';
import { getZoneSnapshot } from './worldTime';
import { MAX_WORLD_CLOCKS } from './worldClockStorage';

interface CityPickerDialogProps {
  savedIds: string[];
  now: Date;
  onAdd: (cityId: string) => string | null;
  onRemove: (cityId: string) => string | null;
  onClose: () => void;
}

export function CityPickerDialog({
  savedIds,
  now,
  onAdd,
  onRemove,
  onClose,
}: CityPickerDialogProps) {
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const headingId = useId();

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);
  const results = useMemo(() => searchCities(query), [query]);
  const trimmedQuery = query.trim();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();

    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  function toggleCity(city: City): void {
    setError(null);
    const failure = savedSet.has(city.id) ? onRemove(city.id) : onAdd(city.id);
    if (failure) setError(failure);
  }

  return (
    <dialog
      ref={dialogRef}
      className="city-dialog"
      aria-labelledby={headingId}
      onCancel={(cancelEvent) => {
        cancelEvent.preventDefault();
        onClose();
      }}
      onClick={(clickEvent) => {
        if (clickEvent.target === dialogRef.current) onClose();
      }}
    >
      <div className="city-dialog__shell">
        <header className="city-dialog__header">
          <div>
            <p className="eyebrow">World clocks</p>
            <h2 id={headingId}>Add a city</h2>
          </div>
          <button
            type="button"
            className="city-dialog__close"
            onClick={onClose}
            aria-label="Close city list"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="city-dialog__search">
          <div className="city-dialog__search-field">
            <Search size={18} aria-hidden="true" />
            <label className="sr-only" htmlFor="city-search">
              Search cities
            </label>
            <input
              ref={searchRef}
              id="city-search"
              type="search"
              value={query}
              onChange={(changeEvent) => {
                setQuery(changeEvent.target.value);
                setError(null);
              }}
              placeholder="City, country, or time zone"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            {query && (
              <button
                type="button"
                className="city-dialog__clear"
                onClick={() => {
                  setQuery('');
                  setError(null);
                  searchRef.current?.focus();
                }}
                aria-label="Clear search"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="city-dialog__body">
          <p className="city-dialog__count" role="status" aria-live="polite">
            {trimmedQuery
              ? results.length === 0
                ? 'No cities match your search.'
                : `${results.length} ${results.length === 1 ? 'city' : 'cities'} found`
              : 'Popular cities'}
          </p>

          {results.length === 0 ? (
            <div className="city-dialog__empty">
              <Globe2 size={24} aria-hidden="true" />
              <p>
                No cities match &ldquo;{trimmedQuery}&rdquo;. Try a city name, country, or time
                zone, such as &ldquo;Tokyo&rdquo; or &ldquo;Asia/Tokyo&rdquo;.
              </p>
            </div>
          ) : (
            <ul className="city-results">
              {results.map((city) => {
                const saved = savedSet.has(city.id);
                const snapshot = getZoneSnapshot(now, city.zone);
                return (
                  <li key={city.id}>
                    <button
                      type="button"
                      className={`city-option${saved ? ' is-saved' : ''}`}
                      onClick={() => toggleCity(city)}
                      aria-pressed={saved}
                      aria-label={
                        saved
                          ? `Remove ${city.name}, ${city.country} from saved cities`
                          : `Save ${city.name}, ${city.country}`
                      }
                    >
                      <span className="city-option__icon" aria-hidden="true">
                        <Globe2 size={17} />
                      </span>
                      <span className="city-option__text">
                        <span className="city-option__name">
                          {city.name}
                          <span className="city-option__country">{city.country}</span>
                        </span>
                        <span className="city-option__meta">
                          {snapshot.zoneText} · {snapshot.time} local
                        </span>
                      </span>
                      <span className="city-option__action">
                        {saved ? (
                          <>
                            <Check size={13} aria-hidden="true" />
                            Saved
                          </>
                        ) : (
                          <>
                            <Plus size={13} aria-hidden="true" />
                            Add
                          </>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {error && (
          <p className="city-dialog__error" role="alert">
            <CircleAlert size={17} aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        <footer className="city-dialog__footer">
          <p className="city-dialog__summary">
            {savedIds.length === 0
              ? 'No cities saved yet.'
              : `${savedIds.length} of ${MAX_WORLD_CLOCKS} cities saved.`}
          </p>
          <button
            type="button"
            className="button button--primary city-dialog__done"
            onClick={onClose}
          >
            Done
          </button>
        </footer>
      </div>
    </dialog>
  );
}
