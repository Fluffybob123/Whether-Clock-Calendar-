import { useEffect, useState } from 'react';
import { Flag, Pause, Play, RotateCcw } from 'lucide-react';
import { useClockTools } from './ClockToolsProvider';
import { formatStopwatch, getStopwatchElapsed, MAX_LAPS } from './timeTools';

export function StopwatchPanel() {
  const { stopwatch, stopwatchStart, stopwatchPause, stopwatchLap, stopwatchReset } =
    useClockTools();
  const [frameNow, setFrameNow] = useState(() => Date.now());

  useEffect(() => {
    if (!stopwatch.running) return;
    let frame = 0;
    const step = () => {
      setFrameNow(Date.now());
      frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [stopwatch.running]);

  const elapsed = stopwatch.running
    ? getStopwatchElapsed(stopwatch, Math.max(frameNow, stopwatch.startedAt ?? 0))
    : stopwatch.accumulatedMs;
  const [core, centis] = formatStopwatch(elapsed).split('.');
  const lapLimitReached = stopwatch.laps.length >= MAX_LAPS;
  const lastLapTotal = stopwatch.laps[stopwatch.laps.length - 1] ?? 0;
  const currentLap = stopwatch.laps.length + 1;
  const currentSplit = Math.max(0, elapsed - lastLapTotal);
  const isEmpty = !stopwatch.running && stopwatch.accumulatedMs === 0 && stopwatch.laps.length === 0;

  const statusText = stopwatch.running
    ? `Lap ${currentLap} · ${formatStopwatch(currentSplit)}`
    : elapsed > 0
      ? `Paused at ${formatStopwatch(elapsed)}`
      : 'Ready when you are.';

  const lapRows = stopwatch.laps
    .map((total, index) => ({
      number: index + 1,
      total,
      split: total - (index === 0 ? 0 : stopwatch.laps[index - 1]),
    }))
    .reverse();

  return (
    <div className="stopwatch">
      <div className="stopwatch__main">
        <div className="stopwatch__display">
          <p className="stopwatch__label">Stopwatch</p>
          <p className="stopwatch__time" role="timer" aria-live="off" aria-label="Elapsed time">
            <span>{core}</span>
            <span className="stopwatch__centis">.{centis}</span>
          </p>
          <p className="stopwatch__status">{statusText}</p>
        </div>

        <div className="stopwatch__actions">
          {stopwatch.running ? (
            <button
              type="button"
              className="button button--primary stopwatch__main-button"
              onClick={stopwatchPause}
            >
              <Pause size={17} aria-hidden="true" />
              Pause
            </button>
          ) : (
            <button
              type="button"
              className="button button--primary stopwatch__main-button"
              onClick={stopwatchStart}
            >
              <Play size={17} aria-hidden="true" />
              {elapsed > 0 ? 'Resume' : 'Start'}
            </button>
          )}
          <button
            type="button"
            className="button button--secondary"
            onClick={stopwatchLap}
            disabled={!stopwatch.running || lapLimitReached}
          >
            <Flag size={16} aria-hidden="true" />
            Lap
          </button>
          <button
            type="button"
            className="button button--ghost"
            onClick={stopwatchReset}
            disabled={isEmpty}
          >
            <RotateCcw size={16} aria-hidden="true" />
            Reset
          </button>
        </div>

        <p className="stopwatch__hint">
          Laps record the split time and the total time. The stopwatch keeps running when you
          switch tabs or reload the page.
        </p>
      </div>

      <div className="stopwatch__laps">
        <div className="stopwatch__laps-head">
          <h4>Laps</h4>
          <span>
            {stopwatch.laps.length === 0
              ? 'No laps yet'
              : `${stopwatch.laps.length} of ${MAX_LAPS} ${stopwatch.laps.length === 1 ? 'lap' : 'laps'}`}
          </span>
        </div>

        {lapRows.length === 0 ? (
          <div className="stopwatch__laps-empty">
            <span aria-hidden="true">
              <Flag size={20} />
            </span>
            <p>Press Lap while the stopwatch runs to record a lap.</p>
          </div>
        ) : (
          <ol className="lap-list" aria-label="Recorded laps, newest first">
            {lapRows.map((lap) => (
              <li
                key={lap.number}
                className={`lap-item${lap.number === stopwatch.laps.length ? ' is-latest' : ''}`}
              >
                <span className="lap-item__num">Lap {lap.number}</span>
                <span className="lap-item__split">{formatStopwatch(lap.split)}</span>
                <span className="lap-item__total">{formatStopwatch(lap.total)}</span>
              </li>
            ))}
          </ol>
        )}
        {lapRows.length > 0 && (
          <p className="stopwatch__laps-note">
            {lapLimitReached
              ? 'You reached 500 laps. Reset the stopwatch to start a new set.'
              : 'Split time is the current lap. The last column is the total time.'}
          </p>
        )}
      </div>
    </div>
  );
}
