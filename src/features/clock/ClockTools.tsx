import { useRef, useState, type KeyboardEvent } from 'react';
import {
  AlarmClock,
  Hourglass,
  Timer,
  TriangleAlert,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useClockTools } from './ClockToolsProvider';
import { AlarmsPanel } from './AlarmsPanel';
import { TimersPanel } from './TimersPanel';
import { StopwatchPanel } from './StopwatchPanel';
import type { ToolTab } from './timeTools';
import './timeTools.css';

interface TabDefinition {
  id: ToolTab;
  label: string;
  icon: LucideIcon;
}

const TABS: TabDefinition[] = [
  { id: 'alarms', label: 'Alarms', icon: AlarmClock },
  { id: 'timers', label: 'Timers', icon: Hourglass },
  { id: 'stopwatch', label: 'Stopwatch', icon: Timer },
];

export function ClockTools() {
  const { alarms, timers, stopwatch, storageError, dismissStorageError } = useClockTools();
  const [tab, setTab] = useState<ToolTab>('alarms');
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const activeCounts: Record<ToolTab, number> = {
    alarms: alarms.filter((alarm) => alarm.enabled).length,
    timers: timers.filter((timer) => timer.status === 'running').length,
    stopwatch: stopwatch.running ? 1 : 0,
  };
  const countDetails: Record<ToolTab, string> = {
    alarms: `${activeCounts.alarms} on`,
    timers: `${activeCounts.timers} running`,
    stopwatch: 'running',
  };

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number): void {
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = TABS.length - 1;
    else return;
    event.preventDefault();
    setTab(TABS[nextIndex].id);
    tabRefs.current[nextIndex]?.focus();
  }

  return (
    <section className="clock-tools" aria-labelledby="clock-tools-title">
      <div className="section-heading">
        <div>
          <p className="eyebrow">Time tools</p>
          <h2 id="clock-tools-title">Alarms, timers &amp; stopwatch.</h2>
        </div>
        <p>Set an alarm, run a few timers, or time laps. Your choices stay on this device.</p>
      </div>

      <div className="clock-tools__card">
        {storageError && (
          <div className="world-alert" role="alert">
            <TriangleAlert size={18} aria-hidden="true" />
            <p>{storageError}</p>
            <button
              type="button"
              className="world-alert__dismiss"
              onClick={dismissStorageError}
              aria-label="Dismiss clock tools message"
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="clock-tabs" role="tablist" aria-label="Clock tools">
          {TABS.map(({ id, label, icon: Icon }, index) => {
            const active = tab === id;
            const count = activeCounts[id];
            return (
              <button
                key={id}
                ref={(element) => {
                  tabRefs.current[index] = element;
                }}
                type="button"
                role="tab"
                id={`clock-tab-${id}`}
                className={`clock-tab${active ? ' is-active' : ''}`}
                aria-selected={active}
                aria-controls="clock-panel"
                tabIndex={active ? 0 : -1}
                onClick={() => setTab(id)}
                onKeyDown={(keyEvent) => handleTabKeyDown(keyEvent, index)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
                {count > 0 && (
                  <>
                    <span className="sr-only">, {countDetails[id]}</span>
                    {!active && <span className="clock-tab__dot" aria-hidden="true" />}
                  </>
                )}
              </button>
            );
          })}
        </div>

        <div
          className="clock-panel"
          role="tabpanel"
          id="clock-panel"
          aria-labelledby={`clock-tab-${tab}`}
          tabIndex={0}
        >
          {tab === 'alarms' && <AlarmsPanel />}
          {tab === 'timers' && <TimersPanel />}
          {tab === 'stopwatch' && <StopwatchPanel />}
        </div>
      </div>
    </section>
  );
}
