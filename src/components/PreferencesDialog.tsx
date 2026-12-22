import { useEffect, useId, useRef, useState } from 'react';
import {
  CircleAlert,
  CircleCheck,
  Download,
  Moon,
  Palette,
  Sun,
  Thermometer,
  Type,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  usePreferences,
  type TemperatureUnit,
  type TextSize,
  type ThemeMode,
} from '../lib/preferences';
import { promptInstall, useInstallState } from '../lib/pwa';
import '../styles/preferences.css';

interface PreferencesDialogProps {
  onClose: () => void;
}

interface TemperatureOption {
  value: TemperatureUnit;
  sample: string;
  name: string;
  description: string;
}

interface ThemeOption {
  value: ThemeMode;
  name: string;
  description: string;
  icon: LucideIcon;
}

interface TextSizeOption {
  value: TextSize;
  name: string;
  description: string;
}

const temperatureOptions: TemperatureOption[] = [
  { value: 'celsius', sample: '20°C', name: 'Celsius', description: '°C · Used in most countries.' },
  {
    value: 'fahrenheit',
    sample: '68°F',
    name: 'Fahrenheit',
    description: '°F · Used in the United States.',
  },
];

const themeOptions: ThemeOption[] = [
  { value: 'light', name: 'Light', description: 'Warm, bright surfaces.', icon: Sun },
  { value: 'dark', name: 'Dark', description: 'Calm, dim surfaces for low light.', icon: Moon },
];

const textSizeOptions: TextSizeOption[] = [
  { value: 'default', name: 'Standard', description: 'The normal text size.' },
  { value: 'large', name: 'Large', description: 'About 19% larger text across the app.' },
];

export function PreferencesDialog({ onClose }: PreferencesDialogProps) {
  const { preferences, setTemperatureUnit, setTheme, setTextSize } = usePreferences();
  const installState = useInstallState();
  const [error, setError] = useState<string | null>(null);
  const [installNote, setInstallNote] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();

    const frame = window.requestAnimationFrame(() => {
      const selected = dialog.querySelector<HTMLInputElement>('input[type="radio"]:checked');
      const fallback = dialog.querySelector<HTMLElement>('button');
      (selected ?? fallback)?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  function chooseTemperature(unit: TemperatureUnit): void {
    setError(setTemperatureUnit(unit));
  }

  function chooseTheme(theme: ThemeMode): void {
    setError(setTheme(theme));
  }

  function chooseTextSize(textSize: TextSize): void {
    setError(setTextSize(textSize));
  }

  async function handleInstall(): Promise<void> {
    setInstallNote(null);
    const outcome = await promptInstall();
    if (outcome === 'dismissed') {
      setInstallNote('The install was cancelled. You can try again from the browser menu.');
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="preferences-dialog"
      aria-labelledby={headingId}
      onCancel={(cancelEvent) => {
        cancelEvent.preventDefault();
        onClose();
      }}
      onClick={(clickEvent) => {
        if (clickEvent.target === dialogRef.current) onClose();
      }}
    >
      <div className="preferences-dialog__shell">
        <header className="preferences-dialog__header">
          <div>
            <p className="eyebrow">Settings</p>
            <h2 id={headingId}>Preferences</h2>
            <p className="preferences-dialog__lead">
              Choose how Whether shows temperatures, colors, and text size. Changes apply at
              once and stay on this device.
            </p>
          </div>
          <button
            type="button"
            className="preferences-dialog__close"
            onClick={onClose}
            aria-label="Close preferences"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="preferences-dialog__body">
          <section className="pref-group" aria-labelledby="pref-temperature-title">
            <div className="pref-group__head">
              <span className="pref-group__icon" aria-hidden="true">
                <Thermometer size={19} />
              </span>
              <div>
                <h3 id="pref-temperature-title">Temperature</h3>
                <p id="pref-temperature-desc">Used for current conditions and forecasts.</p>
              </div>
            </div>

            <div
              className="pref-options"
              role="radiogroup"
              aria-labelledby="pref-temperature-title"
              aria-describedby="pref-temperature-desc"
            >
              {temperatureOptions.map((option) => {
                const selected = preferences.temperatureUnit === option.value;
                return (
                  <label
                    key={option.value}
                    className={`pref-option${selected ? ' is-selected' : ''}`}
                  >
                    <input
                      type="radio"
                      name="temperature-unit"
                      value={option.value}
                      checked={selected}
                      onChange={() => chooseTemperature(option.value)}
                    />
                    <span className="pref-option__top">
                      <span className="pref-option__sample" aria-hidden="true">
                        {option.sample}
                      </span>
                      <span className="pref-radio" aria-hidden="true" />
                    </span>
                    <span className="pref-option__name">{option.name}</span>
                    <span className="pref-option__desc">{option.description}</span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="pref-group" aria-labelledby="pref-theme-title">
            <div className="pref-group__head">
              <span className="pref-group__icon" aria-hidden="true">
                <Palette size={19} />
              </span>
              <div>
                <h3 id="pref-theme-title">Appearance</h3>
                <p id="pref-theme-desc">Pick the colors that feel best in your light.</p>
              </div>
            </div>

            <div
              className="pref-options"
              role="radiogroup"
              aria-labelledby="pref-theme-title"
              aria-describedby="pref-theme-desc"
            >
              {themeOptions.map(({ value, name, description, icon: Icon }) => {
                const selected = preferences.theme === value;
                return (
                  <label key={value} className={`pref-option${selected ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="theme-mode"
                      value={value}
                      checked={selected}
                      onChange={() => chooseTheme(value)}
                    />
                    <span className="pref-option__top">
                      <span
                        className="pref-option__sample pref-option__sample--icon"
                        aria-hidden="true"
                      >
                        <Icon size={23} strokeWidth={1.8} />
                      </span>
                      <span className="pref-radio" aria-hidden="true" />
                    </span>
                    <span className="pref-option__name">{name} mode</span>
                    <span className="pref-option__desc">{description}</span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="pref-group" aria-labelledby="pref-text-title">
            <div className="pref-group__head">
              <span className="pref-group__icon" aria-hidden="true">
                <Type size={19} />
              </span>
              <div>
                <h3 id="pref-text-title">Text size</h3>
                <p id="pref-text-desc">Make text easier to read across every screen.</p>
              </div>
            </div>

            <div
              className="pref-options"
              role="radiogroup"
              aria-labelledby="pref-text-title"
              aria-describedby="pref-text-desc"
            >
              {textSizeOptions.map((option) => {
                const selected = preferences.textSize === option.value;
                return (
                  <label key={option.value} className={`pref-option${selected ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="text-size"
                      value={option.value}
                      checked={selected}
                      onChange={() => chooseTextSize(option.value)}
                    />
                    <span className="pref-option__top">
                      <span
                        className={`pref-option__sample pref-option__sample--text${option.value === 'large' ? ' pref-option__sample--text-large' : ''}`}
                        aria-hidden="true"
                      >
                        Aa
                      </span>
                      <span className="pref-radio" aria-hidden="true" />
                    </span>
                    <span className="pref-option__name">{option.name}</span>
                    <span className="pref-option__desc">{option.description}</span>
                  </label>
                );
              })}
            </div>
          </section>

          <section className="pref-group" aria-labelledby="pref-app-title">
            <div className="pref-group__head">
              <span className="pref-group__icon" aria-hidden="true">
                <Download size={19} />
              </span>
              <div>
                <h3 id="pref-app-title">App</h3>
                <p>Install Whether and open it without a connection.</p>
              </div>
            </div>

            <div className="pref-app">
              {installState === 'installed' ? (
                <>
                  <p className="pref-app__status">
                    <CircleCheck size={18} aria-hidden="true" />
                    Whether is installed on this device.
                  </p>
                  <p className="pref-app__hint">
                    It opens in its own window. Its files are saved on this device.
                  </p>
                </>
              ) : installState === 'prompt' ? (
                <>
                  <p className="pref-app__status">Install Whether as an app.</p>
                  <p className="pref-app__hint">
                    It opens in its own window. Saved data stays on this device.
                  </p>
                  <button
                    type="button"
                    className="button button--primary pref-app__button"
                    onClick={() => {
                      void handleInstall();
                    }}
                  >
                    <Download size={16} aria-hidden="true" />
                    Install Whether
                  </button>
                </>
              ) : (
                <>
                  <p className="pref-app__status">Install from your browser menu.</p>
                  <p className="pref-app__hint">
                    On a computer, open the browser menu and choose <strong>Install app</strong>{' '}
                    or <strong>Install Whether</strong>. On a phone, choose{' '}
                    <strong>Add to Home Screen</strong>.
                  </p>
                </>
              )}
              {installState === 'unavailable' && installNote && (
                <p className="pref-app__note" role="status">
                  {installNote}
                </p>
              )}
            </div>
          </section>
        </div>

        <footer className="preferences-dialog__footer">
          {error ? (
            <p className="preferences-dialog__error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span>{error}</span>
            </p>
          ) : (
            <p className="preferences-dialog__note">Saved on this device only.</p>
          )}
          <button type="button" className="button button--primary" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </dialog>
  );
}
