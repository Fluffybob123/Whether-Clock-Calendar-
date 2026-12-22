import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Check,
  CircleAlert,
  LoaderCircle,
  LocateFixed,
  MapPin,
  Plus,
  RefreshCw,
  Search,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  createLocationPlace,
  getSearchErrorMessage,
  placeFromSearchResult,
  searchPlaces,
  type PlaceSearchResult,
} from './openMeteo';
import type { Place } from './types';
import { formatPlaceLabel, formatPlaceRegion } from './weatherFormat';
import { MAX_WEATHER_PLACES } from './weatherStorage';

interface PlaceDialogProps {
  places: Place[];
  /** The place that opens on Today and when Weather opens. Shown with a Default tag. */
  defaultPlaceId?: string | null;
  onAdd: (place: Place) => string | null;
  onRemove: (placeId: string) => string | null;
  onSetDefault?: (placeId: string) => string | null;
  onClose: () => void;
}

type SearchState = 'idle' | 'loading' | 'success' | 'error';

function locationErrorMessage(error: GeolocationPositionError): string {
  if (error.code === 1) {
    return 'Location access is blocked. Allow location access for Whether in your browser or phone settings, then try again.';
  }
  if (error.code === 2) {
    return 'Your location is not available right now. Try again, or search for a city.';
  }
  if (error.code === 3) {
    return 'Finding your location took too long. Try again, or search for a city.';
  }
  return 'Your location could not be found. Try again, or search for a city.';
}

export function PlaceDialog({
  places,
  defaultPlaceId = null,
  onAdd,
  onRemove,
  onSetDefault,
  onClose,
}: PlaceDialogProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [searchState, setSearchState] = useState<SearchState>('idle');
  const [searchError, setSearchError] = useState<string | null>(null);
  const [retryIndex, setRetryIndex] = useState(0);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const headingId = useId();

  const savedSet = useMemo(() => new Set(places.map((place) => place.id)), [places]);
  const trimmedQuery = query.trim();
  const canLocate = typeof navigator !== 'undefined' && 'geolocation' in navigator;

  useEffect(() => {
    mountedRef.current = true;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();

    const frame = window.requestAnimationFrame(() => searchRef.current?.focus());

    return () => {
      mountedRef.current = false;
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    if (trimmedQuery.length < 2) {
      setResults([]);
      setSearchState('idle');
      setSearchError(null);
      return;
    }

    setSearchState('loading');
    setSearchError(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchPlaces(trimmedQuery, controller.signal)
        .then((found) => {
          if (controller.signal.aborted) return;
          setResults(found);
          setSearchState('success');
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          setResults([]);
          setSearchError(getSearchErrorMessage(caught));
          setSearchState('error');
        });
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery, retryIndex]);

  function toggleResult(result: PlaceSearchResult): void {
    setError(null);
    const place = placeFromSearchResult(result);
    const failure = savedSet.has(place.id) ? onRemove(place.id) : onAdd(place);
    if (failure) setError(failure);
  }

  function removeSaved(place: Place): void {
    setError(null);
    const failure = onRemove(place.id);
    if (failure) setError(failure);
  }

  function locateMe(): void {
    setError(null);
    if (!canLocate) {
      setError('This device cannot share your location. Search for a city instead.');
      return;
    }
    setLocating(true);
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          if (!mountedRef.current) return;
          setLocating(false);
          const place = createLocationPlace(position.coords.latitude, position.coords.longitude);
          const failure = onAdd(place);
          if (failure) {
            setError(failure);
            return;
          }
          onClose();
        },
        (geoError) => {
          if (!mountedRef.current) return;
          setLocating(false);
          setError(locationErrorMessage(geoError));
        },
        { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
      );
    } catch {
      setLocating(false);
      setError('Your location could not be found. Try again, or search for a city.');
    }
  }

  const locatingLabel = locating
    ? 'Finding your location…'
    : canLocate
      ? 'Use my location'
      : 'Location is not available here';
  const locatingHint = locating
    ? 'Allow location access when asked.'
    : canLocate
      ? 'Save the weather where you are now.'
      : 'Search for a city instead.';

  return (
    <dialog
      ref={dialogRef}
      className="place-dialog"
      aria-labelledby={headingId}
      onCancel={(cancelEvent) => {
        cancelEvent.preventDefault();
        onClose();
      }}
      onClick={(clickEvent) => {
        if (clickEvent.target === dialogRef.current) onClose();
      }}
    >
      <div className="place-dialog__shell">
        <header className="place-dialog__header">
          <div>
            <p className="eyebrow">Weather</p>
            <h2 id={headingId}>Add a place</h2>
          </div>
          <button
            type="button"
            className="place-dialog__close"
            onClick={onClose}
            aria-label="Close place search"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="place-dialog__search">
          <div className="place-dialog__search-field">
            <Search size={18} aria-hidden="true" />
            <label className="sr-only" htmlFor="place-search">
              Search for a city
            </label>
            <input
              ref={searchRef}
              id="place-search"
              type="search"
              value={query}
              onChange={(changeEvent) => {
                setQuery(changeEvent.target.value);
                setError(null);
              }}
              placeholder="Search for a city"
              autoComplete="off"
              autoCapitalize="words"
              spellCheck={false}
              maxLength={80}
            />
            {query && (
              <button
                type="button"
                className="place-dialog__clear"
                onClick={() => {
                  setQuery('');
                  setResults([]);
                  setSearchState('idle');
                  setSearchError(null);
                  setError(null);
                  searchRef.current?.focus();
                }}
                aria-label="Clear search"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            className="place-locate"
            onClick={locateMe}
            disabled={locating || !canLocate}
          >
            <span className="place-locate__icon" aria-hidden="true">
              {locating ? (
                <LoaderCircle size={19} className="weather-spin" />
              ) : (
                <LocateFixed size={19} />
              )}
            </span>
            <span className="place-locate__text">
              <strong>{locatingLabel}</strong>
              <small>{locatingHint}</small>
            </span>
          </button>
        </div>

        <div className="place-dialog__body">
          {trimmedQuery.length < 2 ? (
            places.length > 0 ? (
              <>
                <p className="place-dialog__count">Saved places</p>
                <ul className="place-results">
                  {places.map((place) => (
                    <li key={place.id} className="place-saved-row">
                      <button
                        type="button"
                        className="place-option is-saved"
                        onClick={() => removeSaved(place)}
                        aria-pressed="true"
                        aria-label={
                          place.id === defaultPlaceId
                            ? `Default place. Remove ${formatPlaceLabel(place)} from saved places`
                            : `Remove ${formatPlaceLabel(place)} from saved places`
                        }
                      >
                        <span className="place-option__icon" aria-hidden="true">
                          {place.source === 'location' ? (
                            <LocateFixed size={17} />
                          ) : (
                            <MapPin size={17} />
                          )}
                        </span>
                        <span className="place-option__text">
                          <span className="place-option__name">
                            {place.name}
                            {place.id === defaultPlaceId && (
                              <span className="place-option__default">Default</span>
                            )}
                          </span>
                          <span className="place-option__meta">{formatPlaceRegion(place)}</span>
                        </span>
                        <span className="place-option__action">
                          <Check size={13} aria-hidden="true" />
                          Saved
                        </span>
                      </button>
                      {place.id !== defaultPlaceId && onSetDefault && (
                        <button
                          type="button"
                          className="place-default-button"
                          onClick={() => setError(onSetDefault(place.id))}
                          aria-label={`Make ${formatPlaceLabel(place)} the default place`}
                        >
                          Make default
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="place-dialog__hint-text">
                  The default place opens on Today and when Weather opens. Choose Make
                  default to change it. Choose a saved place to remove it, or type two or
                  more letters to find a new city.
                </p>
              </>
            ) : (
              <div className="place-dialog__hint">
                <span className="place-dialog__hint-icon" aria-hidden="true">
                  <Search size={22} />
                </span>
                <p>
                  Search for a city by name. Add a country or region after a comma to narrow
                  the list, for example &ldquo;Paris, France&rdquo;.
                </p>
              </div>
            )
          ) : searchState === 'loading' ? (
            <div className="place-dialog__loading" role="status" aria-live="polite">
              <LoaderCircle size={19} className="weather-spin" aria-hidden="true" />
              <span>Searching cities…</span>
            </div>
          ) : searchState === 'error' ? (
            <div className="place-dialog__failure" role="alert">
              <TriangleAlert size={22} aria-hidden="true" />
              <p>{searchError}</p>
              <button
                type="button"
                className="button button--secondary place-dialog__retry"
                onClick={() => setRetryIndex((value) => value + 1)}
              >
                <RefreshCw size={15} aria-hidden="true" />
                Try again
              </button>
            </div>
          ) : (
            <>
              <p className="place-dialog__count" role="status" aria-live="polite">
                {results.length === 0
                  ? 'No places found.'
                  : `${results.length} ${results.length === 1 ? 'place' : 'places'} found`}
              </p>
              {results.length === 0 ? (
                <div className="place-dialog__failure place-dialog__failure--empty">
                  <MapPin size={22} aria-hidden="true" />
                  <p>
                    No places match &ldquo;{trimmedQuery}&rdquo;. Try a shorter name, or add a
                    country or region after a comma.
                  </p>
                </div>
              ) : (
                <ul className="place-results">
                  {results.map((result) => {
                    const place = placeFromSearchResult(result);
                    const saved = savedSet.has(place.id);
                    const label = formatPlaceLabel(place);
                    const metaParts = [
                      result.admin1,
                      result.timezone?.replace(/_/g, ' '),
                    ].filter(Boolean);
                    return (
                      <li key={place.id}>
                        <button
                          type="button"
                          className={`place-option${saved ? ' is-saved' : ''}`}
                          onClick={() => toggleResult(result)}
                          aria-pressed={saved}
                          aria-label={
                            saved ? `Remove ${label} from saved places` : `Save ${label}`
                          }
                        >
                          <span className="place-option__icon" aria-hidden="true">
                            <MapPin size={17} />
                          </span>
                          <span className="place-option__text">
                            <span className="place-option__name">
                              {result.name}
                              {result.country && (
                                <span className="place-option__country">{result.country}</span>
                              )}
                            </span>
                            {metaParts.length > 0 && (
                              <span className="place-option__meta">
                                {metaParts.join(' · ')}
                              </span>
                            )}
                          </span>
                          <span className="place-option__action">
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
            </>
          )}
        </div>

        {error && (
          <p className="place-dialog__error" role="alert">
            <CircleAlert size={17} aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        <footer className="place-dialog__footer">
          <p className="place-dialog__summary">
            {places.length === 0
              ? 'No places saved yet.'
              : `${places.length} of ${MAX_WEATHER_PLACES} places saved.`}
          </p>
          <button
            type="button"
            className="button button--primary place-dialog__done"
            onClick={onClose}
          >
            Done
          </button>
        </footer>
      </div>
    </dialog>
  );
}
