import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type TemperatureUnit = 'celsius' | 'fahrenheit';
export type ThemeMode = 'light' | 'dark';
export type TextSize = 'default' | 'large';
export interface Preferences {
  temperatureUnit: TemperatureUnit;
  theme: ThemeMode;
  textSize: TextSize;
}

export const PREFERENCES_STORAGE_KEY = 'whether.preferences.v1';

export const DEFAULT_PREFERENCES: Preferences = {
  temperatureUnit: 'celsius',
  theme: 'light',
  textSize: 'default',
};

export const PREFERENCES_SAVE_ERROR =
  'Your preferences could not be saved on this device. Check that site storage is not full or blocked, then try again.';

function isTemperatureUnit(value: unknown): value is TemperatureUnit {
  return value === 'celsius' || value === 'fahrenheit';
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark';
}

function isTextSize(value: unknown): value is TextSize {
  return value === 'default' || value === 'large';
}

/** Read saved preferences. Bad or blocked storage falls back to the defaults. */
export function loadPreferences(): Preferences {
  if (typeof window === 'undefined') return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_PREFERENCES;
    }
    const record = parsed as Record<string, unknown>;
    return {
      temperatureUnit: isTemperatureUnit(record.temperatureUnit)
        ? record.temperatureUnit
        : DEFAULT_PREFERENCES.temperatureUnit,
      theme: isThemeMode(record.theme) ? record.theme : DEFAULT_PREFERENCES.theme,
      textSize: isTextSize(record.textSize) ? record.textSize : DEFAULT_PREFERENCES.textSize,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/** Save preferences. Throws when the browser refuses to store them. */
export function savePreferences(preferences: Preferences): void {
  window.localStorage.setItem(
    PREFERENCES_STORAGE_KEY,
    JSON.stringify({ version: 1, ...preferences }),
  );
}

/** Put the chosen theme on the page and keep the browser bar color in step. */

export function applyTheme(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0e1512' : '#f3f1e9');
}

/** Scale all rem-based text up when the large text setting is on. */
export function applyTextSize(textSize: TextSize): void {
  if (typeof document === 'undefined') return;
  if (textSize === 'large') {
    document.documentElement.dataset.textSize = 'large';
  } else {
    delete document.documentElement.dataset.textSize;
  }
}

interface PreferencesContextValue {
  preferences: Preferences;
  setTemperatureUnit: (unit: TemperatureUnit) => string | null;
  setTheme: (theme: ThemeMode) => string | null;
  setTextSize: (textSize: TextSize) => string | null;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

/**
 * Keeps preferences in one place. A change applies only after it is saved,
 * so the screen and stored settings stay together.
 */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [initial] = useState<Preferences>(loadPreferences);
  const [preferences, setPreferences] = useState<Preferences>(initial);
  const latestRef = useRef(initial);

  useEffect(() => {
    applyTheme(preferences.theme);
    applyTextSize(preferences.textSize);
  }, [preferences.theme, preferences.textSize]);

  function commit(next: Preferences): string | null {
    if (
      next.temperatureUnit === latestRef.current.temperatureUnit &&
      next.theme === latestRef.current.theme &&
      next.textSize === latestRef.current.textSize
    ) {
      return null;
    }
    try {
      savePreferences(next);
      latestRef.current = next;
      setPreferences(next);
      applyTheme(next.theme);
      applyTextSize(next.textSize);
      return null;
    } catch {
      return PREFERENCES_SAVE_ERROR;
    }
  }

  return (
    <PreferencesContext.Provider
      value={{
        preferences,
        setTemperatureUnit: (unit) => commit({ ...latestRef.current, temperatureUnit: unit }),
        setTheme: (theme) => commit({ ...latestRef.current, theme }),
        setTextSize: (textSize) => commit({ ...latestRef.current, textSize }),
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences must be used inside PreferencesProvider.');
  return context;
}
