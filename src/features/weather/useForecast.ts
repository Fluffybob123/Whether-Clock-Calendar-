import { useEffect, useRef, useState } from 'react';
import {
  fetchForecast,
  getForecastErrorMessage,
} from './openMeteo';
import type { Forecast, Place } from './types';
import { loadCachedForecast, saveCachedForecast } from './weatherStorage';

export type ForecastPhase = 'loading' | 'refreshing' | 'ready' | 'error';

export interface ForecastApi {
  data: Forecast | null;
  phase: ForecastPhase;
  error: string | null;
  refresh: () => void;
}

interface ForecastState {
  placeId: string | null;
  data: Forecast | null;
  phase: ForecastPhase;
  error: string | null;
}

const AUTO_REFRESH_MS = 10 * 60 * 1000;

/**
 * Loads the forecast for the active place. Cached data shows at once, then a
 * fresh request runs. Old data stays on screen if a refresh fails.
 */
export function useForecast(place: Place | null): ForecastApi {
  const [state, setState] = useState<ForecastState>({
    placeId: null,
    data: null,
    phase: 'ready',
    error: null,
  });
  const [refreshIndex, setRefreshIndex] = useState(0);
  const dataRef = useRef<Forecast | null>(null);
  const placeRef = useRef<string | null>(null);

  const placeKey = place ? `${place.id}|${place.latitude}|${place.longitude}` : '';

  useEffect(() => {
    if (!place) {
      dataRef.current = null;
      placeRef.current = null;
      setState({ placeId: null, data: null, phase: 'ready', error: null });
      return;
    }

    const currentPlace = place;
    const samePlace = placeRef.current === currentPlace.id;
    const fallbackData = samePlace ? dataRef.current : loadCachedForecast(currentPlace.id);
    placeRef.current = currentPlace.id;
    dataRef.current = fallbackData;

    setState({
      placeId: currentPlace.id,
      data: fallbackData,
      phase: fallbackData ? 'refreshing' : 'loading',
      error: null,
    });

    const controller = new AbortController();
    fetchForecast(currentPlace, controller.signal)
      .then((forecast) => {
        if (controller.signal.aborted) return;
        dataRef.current = forecast;
        setState({
          placeId: currentPlace.id,
          data: forecast,
          phase: 'ready',
          error: null,
        });
        saveCachedForecast(currentPlace.id, forecast);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        const message = getForecastErrorMessage(caught);
        setState((previous) =>
          previous.placeId !== currentPlace.id
            ? previous
            : {
                placeId: currentPlace.id,
                data: previous.data ?? dataRef.current,
                phase: 'error',
                error: message,
              },
        );
      });

    return () => controller.abort();
    // placeKey carries the place id and coordinates that require a new request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placeKey, refreshIndex]);

  useEffect(() => {
    if (!placeKey) return;
    const refresh = () => setRefreshIndex((value) => value + 1);

    const timer = window.setInterval(refresh, AUTO_REFRESH_MS);
    const handleOnline = () => refresh();
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const lastFetch = dataRef.current?.fetchedAt ?? 0;
      if (Date.now() - lastFetch >= AUTO_REFRESH_MS) refresh();
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [placeKey]);

  const refresh = () => setRefreshIndex((value) => value + 1);

  if (!place) return { data: null, phase: 'ready', error: null, refresh };
  if (state.placeId !== place.id) {
    // The active place changed this render. Show a loading state until the effect catches up.
    return { data: null, phase: 'loading', error: null, refresh };
  }
  return { data: state.data, phase: state.phase, error: state.error, refresh };
}
