import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CircleAlert, X } from 'lucide-react';
import { MAX_LABEL_LENGTH, MAX_TIMER_MINUTES, MAX_TIMER_MS } from './timeTools';
import type { TimerInput } from './ClockToolsProvider';

interface TimerDialogProps {
  onSave: (input: TimerInput) => string | null;
  onClose: () => void;
}

const PRESETS = [
  { minutes: 1, label: '1 min' },
  { minutes: 5, label: '5 min' },
  { minutes: 10, label: '10 min' },
  { minutes: 15, label: '15 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hr' },
];

export function TimerDialog({ onSave, onClose }: TimerDialogProps) {
  const [label, setLabel] = useState('');
  const [minutes, setMinutes] = useState('5');
  const [seconds, setSeconds] = useState('0');
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const minutesRef = useRef<HTMLInputElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();

    const frame = window.requestAnimationFrame(() => minutesRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  function choosePreset(value: number): void {
    setMinutes(String(value));
    setSeconds('0');
    setError(null);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const mins = minutes.trim() === '' ? 0 : Number(minutes);
    const secs = seconds.trim() === '' ? 0 : Number(seconds);

    if (!Number.isInteger(mins) || mins < 0 || mins > MAX_TIMER_MINUTES) {
      setError(`Enter minutes from 0 to ${MAX_TIMER_MINUTES}.`);
      minutesRef.current?.focus();
      return;
    }
    if (!Number.isInteger(secs) || secs < 0 || secs > 59) {
      setError('Enter seconds from 0 to 59.');
      return;
    }
    const durationMs = (mins * 60 + secs) * 1000;
    if (durationMs <= 0) {
      setError('Enter a time longer than zero seconds.');
      minutesRef.current?.focus();
      return;
    }
    if (durationMs > MAX_TIMER_MS) {
      setError(`Timers can be up to ${MAX_TIMER_MINUTES / 60} hours long.`);
      return;
    }

    const failure = onSave({ label, durationMs });
    if (failure) {
      setError(failure);
      return;
    }
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="clock-dialog timer-dialog"
      aria-labelledby={headingId}
      onCancel={(cancelEvent) => {
        cancelEvent.preventDefault();
        onClose();
      }}
      onClick={(clickEvent) => {
        if (clickEvent.target === dialogRef.current) onClose();
      }}
    >
      <form className="clock-dialog__shell" onSubmit={handleSubmit} noValidate>
        <header className="clock-dialog__header">
          <div>
            <p className="eyebrow">Timers</p>
            <h2 id={headingId}>New timer</h2>
          </div>
          <button
            type="button"
            className="clock-dialog__close"
            onClick={onClose}
            aria-label="Close timer form"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>

        <div className="clock-dialog__body">
          {error && (
            <p className="clock-dialog__error" role="alert">
              <CircleAlert size={17} aria-hidden="true" />
              <span>{error}</span>
            </p>
          )}

          <div className="clock-field">
            <label className="clock-field__label" htmlFor="timer-label">
              Name <span>optional</span>
            </label>
            <input
              id="timer-label"
              type="text"
              value={label}
              onChange={(changeEvent) => {
                setLabel(changeEvent.target.value);
                setError(null);
              }}
              maxLength={MAX_LABEL_LENGTH}
              placeholder="Timer name"
              autoComplete="off"
            />
            <p className="clock-field__hint">
              Leave this blank to use the length, such as “5 min timer”.
            </p>
          </div>

          <div className="clock-field">
            <span className="clock-field__label" id="timer-length-label">
              Length
            </span>
            <div className="timer-length" role="group" aria-labelledby="timer-length-label">
              <label className="timer-length__part">
                <span>Minutes</span>
                <input
                  ref={minutesRef}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={MAX_TIMER_MINUTES}
                  step={1}
                  value={minutes}
                  onChange={(changeEvent) => {
                    setMinutes(changeEvent.target.value);
                    setError(null);
                  }}
                  aria-label="Minutes"
                />
              </label>
              <span className="timer-length__colon" aria-hidden="true">
                :
              </span>
              <label className="timer-length__part">
                <span>Seconds</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={59}
                  step={1}
                  value={seconds}
                  onChange={(changeEvent) => {
                    setSeconds(changeEvent.target.value);
                    setError(null);
                  }}
                  aria-label="Seconds"
                />
              </label>
            </div>
          </div>

          <div className="timer-presets" role="group" aria-label="Quick lengths">
            <span className="clock-field__label">Quick lengths</span>
            <div className="timer-presets__buttons">
              {PRESETS.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  className="repeat-preset"
                  onClick={() => choosePreset(preset.minutes)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <p className="clock-field__hint">
            Timers start at once. You can pause, add a minute, or run more than one timer.
          </p>
        </div>

        <footer className="clock-dialog__footer">
          <span />
          <div className="clock-dialog__footer-end">
            <button type="button" className="button button--ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button--primary">
              Start timer
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
