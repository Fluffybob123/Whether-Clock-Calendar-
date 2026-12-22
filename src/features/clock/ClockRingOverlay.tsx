import { useEffect, useId, useRef } from 'react';
import { BellRing, Hourglass } from 'lucide-react';
import { SNOOZE_MINUTES, describeDuration, type ClockRing } from './timeTools';

interface ClockRingOverlayProps {
  ring: ClockRing;
  queued: number;
  onDismiss: () => void;
  onSnooze: () => void;
  onAddMinute: () => void;
}

/** A modal alert for a ringing alarm or a finished timer. */
export function ClockRingOverlay({
  ring,
  queued,
  onDismiss,
  onSnooze,
  onAddMinute,
}: ClockRingOverlayProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const primaryButtonRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!dialog.open) dialog.showModal();
    const frame = window.requestAnimationFrame(() => primaryButtonRef.current?.focus());

    return () => {
      window.cancelAnimationFrame(frame);
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const isAlarm = ring.kind === 'alarm';
  const heading = isAlarm ? ring.time : "Time's up";
  const name =
    ring.label || (isAlarm ? 'Alarm' : `${describeDuration(ring.durationMs)} timer`);
  const eyebrow = isAlarm ? (ring.snoozed ? 'Snoozed alarm' : 'Alarm') : 'Timer finished';

  return (
    <dialog
      ref={dialogRef}
      className={`ring-dialog ring-dialog--${ring.kind}`}
      aria-labelledby={headingId}
      onCancel={(cancelEvent) => {
        cancelEvent.preventDefault();
        onDismiss();
      }}
    >
      <div className="ring-dialog__shell">
        <span className="ring-dialog__icon" aria-hidden="true">
          {isAlarm ? <BellRing size={30} strokeWidth={1.9} /> : <Hourglass size={30} strokeWidth={1.9} />}
        </span>
        <p className="eyebrow ring-dialog__eyebrow">{eyebrow}</p>
        <h2 id={headingId} className="ring-dialog__heading">
          {heading}
        </h2>
        <p className="ring-dialog__label">{name}</p>
        <p className="ring-dialog__note">
          {isAlarm
            ? 'Your alarm is ringing.'
            : `${describeDuration(ring.durationMs)} timer finished.`}
        </p>
        {queued > 0 && (
          <p className="ring-dialog__queued" role="status">
            {queued === 1 ? '1 more alert is waiting.' : `${queued} more alerts are waiting.`}
          </p>
        )}
        <div className="ring-dialog__actions">
          {isAlarm ? (
            <>
              <button type="button" className="button button--secondary" onClick={onSnooze}>
                Snooze {SNOOZE_MINUTES} min
              </button>
              <button
                ref={primaryButtonRef}
                type="button"
                className="button button--primary"
                onClick={onDismiss}
              >
                Stop alarm
              </button>
            </>
          ) : (
            <>
              <button type="button" className="button button--secondary" onClick={onAddMinute}>
                Add 1 minute
              </button>
              <button
                ref={primaryButtonRef}
                type="button"
                className="button button--primary"
                onClick={onDismiss}
              >
                Stop timer
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
