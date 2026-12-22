import { useState } from 'react';
import { Bell, Hourglass, Pause, Play, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { isNativeApp } from '../../lib/notifications';
import { useNow } from '../../lib/useNow';
import { useClockTools } from './ClockToolsProvider';
import { TimerDialog } from './TimerDialog';
import { getClockNotificationNote } from './clockNote';
import {
  MINUTE_MS,
  describeDuration,
  formatTimerRemaining,
  getTimerProgress,
  getTimerRemaining,
  pad2,
  sortTimers,
} from './timeTools';

const QUICK_TIMERS = [1, 5, 10, 15] as const;

function formatEndTime(endsAt: number): string {
  const date = new Date(endsAt);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function TimersPanel() {
  const {
    timers,
    addTimer,
    toggleTimer,
    resetTimer,
    extendTimer,
    deleteTimer,
    notificationState,
    requestNotifications,
  } = useClockTools();
  const [dialogOpen, setDialogOpen] = useState(false);
  const now = useNow(250);
  const nowMs = now.getTime();
  const sortedTimers = sortTimers(timers);
  const nativeApp = isNativeApp();

  return (
    <div className="timer-panel">
      <div className="tool-head">
        <div>
          <h3>Timers</h3>
          <p>
            Run several named timers at once. They keep counting down when you switch apps or
            reload the page.
          </p>
        </div>
        <button
          type="button"
          className="button button--primary tool-head__action"
          onClick={() => setDialogOpen(true)}
        >
          <Plus size={17} aria-hidden="true" />
          New timer
        </button>
      </div>

      {timers.length === 0 ? (
        <div className="tool-empty">
          <span className="tool-empty__icon tool-empty__icon--amber" aria-hidden="true">
            <Hourglass size={26} strokeWidth={1.8} />
          </span>
          <h4>No timers running.</h4>
          <p>
            Set a timer for a few minutes or a few hours. You can pause it, add a minute, or run
            more than one at the same time.
          </p>
          <button
            type="button"
            className="button button--primary"
            onClick={() => setDialogOpen(true)}
          >
            <Plus size={17} aria-hidden="true" />
            New timer
          </button>
          <div className="tool-quick" role="group" aria-label="Quick timers">
            <span className="tool-quick__label">Quick start</span>
            {QUICK_TIMERS.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className="tool-quick__button"
                onClick={() => addTimer({ label: '', durationMs: minutes * MINUTE_MS })}
                aria-label={`Start a ${minutes} minute timer`}
              >
                <Play size={13} aria-hidden="true" />
                {minutes} min
              </button>
            ))}
          </div>
        </div>
      ) : (
        <ul className="timer-grid" aria-label="Timers">
          {sortedTimers.map((timer) => {
            const remaining = getTimerRemaining(timer, nowMs);
            const progress = getTimerProgress(timer, nowMs);
            const isDone = timer.status === 'done';
            const display = isDone ? '00:00' : formatTimerRemaining(remaining);
            const pausedAtFull = timer.status === 'paused' && timer.remainingMs >= timer.durationMs;
            const statusLabel = isDone ? 'Done' : timer.status === 'running' ? 'Running' : 'Paused';
            const metaText = isDone
              ? `Finished · ${describeDuration(timer.durationMs)} timer`
              : timer.status === 'running' && timer.endsAt !== null
                ? `Ends at ${formatEndTime(timer.endsAt)} · ${describeDuration(timer.durationMs)} set`
                : `Paused · ${describeDuration(timer.durationMs)} set`;

            return (
              <li key={timer.id} className={`timer-card timer-card--${timer.status}`}>
                <div className="timer-card__top">
                  <h4>{timer.label}</h4>
                  <span className="timer-card__badge">{statusLabel}</span>
                </div>
                <p
                  className="timer-card__time"
                  role="timer"
                  aria-live="off"
                  aria-label={isDone ? `${timer.label}, finished` : `${display} left on ${timer.label}`}
                >
                  {display}
                </p>
                <div className="timer-card__bar" aria-hidden="true">
                  <span style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
                <p className="timer-card__meta">{metaText}</p>
                <div className="timer-card__actions">
                  {isDone ? (
                    <button
                      type="button"
                      className="button button--primary"
                      onClick={() => toggleTimer(timer.id)}
                    >
                      <Play size={15} aria-hidden="true" />
                      Start again
                    </button>
                  ) : timer.status === 'running' ? (
                    <button
                      type="button"
                      className="button button--primary"
                      onClick={() => toggleTimer(timer.id)}
                    >
                      <Pause size={15} aria-hidden="true" />
                      Pause
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="button button--primary"
                      onClick={() => toggleTimer(timer.id)}
                    >
                      <Play size={15} aria-hidden="true" />
                      {pausedAtFull ? 'Start' : 'Resume'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button button--secondary"
                    onClick={() => extendTimer(timer.id)}
                    aria-label={`Add 1 minute to ${timer.label}`}
                  >
                    <Plus size={15} aria-hidden="true" />
                    1 min
                  </button>
                  {(timer.status === 'running' || (timer.status === 'paused' && !pausedAtFull)) && (
                    <button
                      type="button"
                      className="button button--secondary"
                      onClick={() => resetTimer(timer.id)}
                      aria-label={`Reset ${timer.label} to its full length`}
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-button icon-button--danger timer-card__delete"
                    onClick={() => deleteTimer(timer.id)}
                    aria-label={`Delete ${timer.label}`}
                  >
                    <Trash2 size={17} aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="tool-note">
        <Bell size={16} aria-hidden="true" />
        <p>{getClockNotificationNote(notificationState, nativeApp, 'timers')}</p>
        {notificationState === 'default' && (
          <button type="button" className="tool-note__button" onClick={requestNotifications}>
            Enable notifications
          </button>
        )}
      </div>

      {dialogOpen && <TimerDialog onSave={addTimer} onClose={() => setDialogOpen(false)} />}
    </div>
  );
}
