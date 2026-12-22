import { useState } from 'react';
import { AlarmClock, Bell, CalendarCheck, CalendarPlus, Link2, Pencil, Plus, X } from 'lucide-react';
import { isNativeApp } from '../../lib/notifications';
import { useNow } from '../../lib/useNow';
import { useCalendarLinks } from '../links/CalendarLinksProvider';
import { useClockTools } from './ClockToolsProvider';
import { AlarmDialog } from './AlarmDialog';
import { getClockNotificationNote } from './clockNote';
import { describeAlarmNext, formatAlarmRepeat } from './timeTools';

type DialogState = { mode: 'add' } | { mode: 'edit'; alarmId: string } | null;

export function AlarmsPanel() {
  const {
    alarms,
    addAlarm,
    updateAlarm,
    deleteAlarm,
    toggleAlarm,
    notificationState,
    requestNotifications,
  } = useClockTools();
  const links = useCalendarLinks();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const now = useNow(10_000);
  const nativeApp = isNativeApp();

  function toggleOnCalendar(alarmId: string, show: boolean): void {
    setLinkError(links.setAlarmShownOnCalendar(alarmId, show));
  }

  const editingAlarm =
    dialog?.mode === 'edit' ? alarms.find((alarm) => alarm.id === dialog.alarmId) : undefined;

  return (
    <div className="alarm-panel">
      <div className="tool-head">
        <div>
          <h3>Alarms</h3>
          <p>
            {nativeApp
              ? 'Set one-time or repeating alarms. They ring with sound and a pop-up while Whether is open, and send a phone notification when it is closed.'
              : 'Set one-time or repeating alarms. They ring with sound and a pop-up while Whether is open, and can alert you when it runs in the background.'}
          </p>
        </div>
        <button
          type="button"
          className="button button--primary tool-head__action"
          onClick={() => setDialog({ mode: 'add' })}
        >
          <Plus size={17} aria-hidden="true" />
          Add alarm
        </button>
      </div>

      {linkError ? (
        <p className="alarm-link-error" role="alert">
          {linkError}
        </p>
      ) : null}

      {alarms.length === 0 ? (
        <div className="tool-empty">
          <span className="tool-empty__icon" aria-hidden="true">
            <AlarmClock size={26} strokeWidth={1.8} />
          </span>
          <h4>No alarms set.</h4>
          <p>
            Add an alarm for a one-time wake-up, or repeat it on the days you choose. Each alarm
            keeps its own name and schedule.
          </p>
          <button
            type="button"
            className="button button--primary"
            onClick={() => setDialog({ mode: 'add' })}
          >
            <Plus size={17} aria-hidden="true" />
            Add alarm
          </button>
        </div>
      ) : (
        <ul className="alarm-list" aria-label="Saved alarms">
          {alarms.map((alarm) => (
            <li
              key={alarm.id}
              className={`alarm-card${alarm.enabled ? '' : ' is-off'}${
                alarm.enabled && alarm.snoozed ? ' is-snoozed' : ''
              }`}
            >
              <div className="alarm-card__main">
                <p className="alarm-card__time">{alarm.time}</p>
                <div className="alarm-card__text">
                  <h4>{alarm.label}</h4>
                  <p className="alarm-card__repeat">{formatAlarmRepeat(alarm.days)}</p>
                  <p className="alarm-card__next">{describeAlarmNext(alarm, now.getTime())}</p>
                  {alarm.calendarEventId ? (
                    <p className="alarm-card__link">
                      <Link2 size={13} aria-hidden="true" />
                      On calendar
                    </p>
                  ) : null}
                  {alarm.calendarLinkNote ? (
                    <p className="alarm-card__link-note" role="status">
                      <Link2 size={13} aria-hidden="true" />
                      <span>{alarm.calendarLinkNote}</span>
                      <button
                        type="button"
                        className="alarm-card__note-dismiss"
                        onClick={() => links.dismissLinkNote('alarm', alarm.id)}
                        aria-label={`Dismiss calendar note for alarm ${alarm.time}`}
                      >
                        <X size={13} aria-hidden="true" />
                      </button>
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="alarm-card__actions">
                <button
                  type="button"
                  className={`icon-button alarm-card__calendar${alarm.calendarEventId ? ' is-active' : ''}`}
                  onClick={() => toggleOnCalendar(alarm.id, !alarm.calendarEventId)}
                  aria-label={
                    alarm.calendarEventId
                      ? `Hide alarm ${alarm.time}, ${alarm.label} from calendar`
                      : `Show alarm ${alarm.time}, ${alarm.label} on calendar`
                  }
                  aria-pressed={Boolean(alarm.calendarEventId)}
                  title={alarm.calendarEventId ? 'Hide from calendar' : 'Show on calendar'}
                >
                  {alarm.calendarEventId ? (
                    <CalendarCheck size={17} aria-hidden="true" />
                  ) : (
                    <CalendarPlus size={17} aria-hidden="true" />
                  )}
                </button>
                <label className="switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={alarm.enabled}
                    onChange={(changeEvent) => toggleAlarm(alarm.id, changeEvent.target.checked)}
                    aria-label={`Turn ${alarm.enabled ? 'off' : 'on'} alarm ${alarm.time}, ${alarm.label}`}
                  />
                  <span className="switch__track" aria-hidden="true">
                    <span className="switch__thumb" />
                  </span>
                </label>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setDialog({ mode: 'edit', alarmId: alarm.id })}
                  aria-label={`Edit alarm ${alarm.time}, ${alarm.label}`}
                >
                  <Pencil size={17} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="tool-note">
        <Bell size={16} aria-hidden="true" />
        <p>{getClockNotificationNote(notificationState, nativeApp, 'alarms')}</p>
        {notificationState === 'default' && (
          <button type="button" className="tool-note__button" onClick={requestNotifications}>
            Enable notifications
          </button>
        )}
      </div>

      {dialog?.mode === 'add' && (
        <AlarmDialog mode="add" onSave={addAlarm} onClose={() => setDialog(null)} />
      )}

      {dialog?.mode === 'edit' && editingAlarm && (
        <AlarmDialog
          mode="edit"
          alarm={editingAlarm}
          onSave={(input) => updateAlarm(editingAlarm.id, input)}
          onDelete={() => deleteAlarm(editingAlarm.id)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
