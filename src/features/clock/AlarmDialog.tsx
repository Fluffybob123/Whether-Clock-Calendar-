import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { CircleAlert, Trash2, X } from 'lucide-react';
import {
  DAY_CHIP_LABELS,
  DAY_NAMES,
  MAX_LABEL_LENGTH,
  getDefaultAlarmTime,
  isValidTimeValue,
  sameDays,
  type Alarm,
} from './timeTools';
import type { AlarmInput } from './ClockToolsProvider';

interface AlarmDialogProps {
  mode: 'add' | 'edit';
  alarm?: Alarm;
  onSave: (input: AlarmInput) => string | null;
  onDelete?: () => string | null;
  onClose: () => void;
}

interface RepeatPreset {
  id: string;
  label: string;
  days: number[];
}

const REPEAT_PRESETS: RepeatPreset[] = [
  { id: 'once', label: 'Once', days: [] },
  { id: 'daily', label: 'Every day', days: [0, 1, 2, 3, 4, 5, 6] },
  { id: 'weekdays', label: 'Weekdays', days: [1, 2, 3, 4, 5] },
  { id: 'weekends', label: 'Weekends', days: [0, 6] },
];

export function AlarmDialog({ mode, alarm, onSave, onDelete, onClose }: AlarmDialogProps) {
  const [time, setTime] = useState(() => alarm?.time ?? getDefaultAlarmTime(Date.now()));
  const [label, setLabel] = useState(alarm?.label ?? '');
  const [days, setDays] = useState<number[]>(() => [...(alarm?.days ?? [])]);
  const [error, setError] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const timeRef = useRef<HTMLInputElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();

    const frame = window.requestAnimationFrame(() => timeRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  function toggleDay(day: number, checked: boolean): void {
    setError(null);
    setDays((current) => {
      const next = checked ? [...current, day] : current.filter((item) => item !== day);
      return [...new Set(next)].sort((first, second) => first - second);
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!isValidTimeValue(time)) {
      setError('Enter a time for this alarm.');
      timeRef.current?.focus();
      return;
    }
    const failure = onSave({ time, label, days });
    if (failure) {
      setError(failure);
      return;
    }
    onClose();
  }

  function handleDelete(): void {
    if (!onDelete) return;
    const failure = onDelete();
    if (failure) {
      setError(failure);
      return;
    }
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      className="clock-dialog alarm-dialog"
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
            <p className="eyebrow">Alarms</p>
            <h2 id={headingId}>{mode === 'add' ? 'Add an alarm' : 'Edit alarm'}</h2>
          </div>
          <button
            type="button"
            className="clock-dialog__close"
            onClick={onClose}
            aria-label="Close alarm form"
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

          <div className="clock-form__row">
            <div className="clock-field clock-field--time">
              <label className="clock-field__label" htmlFor="alarm-time">
                Time
              </label>
              <input
                ref={timeRef}
                id="alarm-time"
                type="time"
                value={time}
                onChange={(changeEvent) => {
                  setTime(changeEvent.target.value);
                  setError(null);
                }}
                required
              />
              <p className="clock-field__hint">Local time, on this device.</p>
            </div>

            <div className="clock-field">
              <label className="clock-field__label" htmlFor="alarm-label">
                Name <span>optional</span>
              </label>
              <input
                id="alarm-label"
                type="text"
                value={label}
                onChange={(changeEvent) => {
                  setLabel(changeEvent.target.value);
                  setError(null);
                }}
                maxLength={MAX_LABEL_LENGTH}
                placeholder="Alarm"
                autoComplete="off"
              />
              <p className="clock-field__hint">For example, “Wake up” or “Take medicine”.</p>
            </div>
          </div>

          <fieldset className="alarm-repeat">
            <legend>Repeat</legend>
            <p className="clock-field__hint">
              Pick days to repeat. Leave all days off for a one-time alarm.
            </p>

            <div className="repeat-presets" role="group" aria-label="Repeat presets">
              {REPEAT_PRESETS.map((preset) => {
                const active = sameDays(days, preset.days);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`repeat-preset${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => {
                      setDays([...preset.days]);
                      setError(null);
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="day-chips" role="group" aria-label="Days of the week">
              {DAY_CHIP_LABELS.map((shortLabel, day) => {
                const checked = days.includes(day);
                return (
                  <label key={DAY_NAMES[day]} className={`day-chip${checked ? ' is-selected' : ''}`}>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={(changeEvent) => toggleDay(day, changeEvent.target.checked)}
                      aria-label={`Repeat on ${DAY_NAMES[day]}`}
                    />
                    <span aria-hidden="true">{shortLabel}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>

        <footer className="clock-dialog__footer">
          {mode === 'edit' && onDelete ? (
            <button type="button" className="button button--danger" onClick={handleDelete}>
              <Trash2 size={16} aria-hidden="true" />
              Delete alarm
            </button>
          ) : (
            <span />
          )}
          <div className="clock-dialog__footer-end">
            <button type="button" className="button button--ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button button--primary">
              {mode === 'add' ? 'Add alarm' : 'Save changes'}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
