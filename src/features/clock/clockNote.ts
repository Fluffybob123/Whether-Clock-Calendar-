import type { NotificationState } from '../../lib/notifications';

type ClockAlertKind = 'alarms' | 'timers';

/** Wording for the notification note under the Alarms or Timers panel. */
export function getClockNotificationNote(
  state: NotificationState,
  nativeApp: boolean,
  kind: ClockAlertKind,
): string {
  if (nativeApp) {
    const subject = kind === 'alarms' ? 'Alarms' : 'Timers';
    const alertName = kind === 'alarms' ? 'alarm' : 'timer';
    const timeWord = kind === 'alarms' ? 'ring' : 'end';
    if (state === 'granted') {
      return `Notifications are on. ${subject} can alert you at the ${timeWord} time, even when Whether is closed.`;
    }
    if (state === 'denied') {
      return `Notifications are blocked for Whether. ${subject} still ring with sound and a pop-up while Whether is open. Allow notifications in phone settings to get alerts when it is closed.`;
    }
    if (state === 'unsupported') return `${subject} ring with sound and a pop-up while Whether is open.`;
    return `${subject} ring with sound and a pop-up while Whether is open. Allow notifications to get ${alertName} alerts when Whether is closed.`;
  }

  if (kind === 'alarms') {
    if (state === 'granted') {
      return 'Notifications are on. Alarms can alert you while Whether runs in the background. They cannot alert you after the app is closed. Open Whether again to hear a recent missed alarm.';
    }
    if (state === 'denied') {
      return 'Notifications are blocked in this browser. Alarms still ring with sound and a pop-up while Whether is open. Allow notifications in browser settings to get alerts while it runs in the background.';
    }
    if (state === 'unsupported') {
      return 'This browser cannot show notifications. Alarms ring with sound and a pop-up while Whether is open. Keep the app open to hear them.';
    }
    return 'Alarms ring with sound and a pop-up while Whether is open. Allow notifications to get alerts while it runs in the background. A closed browser app cannot alert you.';
  }

  if (state === 'granted') {
    return 'Notifications are on. Timers can alert you while Whether runs in the background. They cannot alert you after the app is closed. Open Whether again to hear a timer that finished in the last 24 hours.';
  }
  if (state === 'denied') {
    return 'Notifications are blocked in this browser. Timers still ring with sound and a pop-up while Whether is open. Allow notifications in browser settings to get alerts while it runs in the background.';
  }
  if (state === 'unsupported') {
    return 'This browser cannot show notifications. Timers ring with sound and a pop-up while Whether is open. Keep the app open to hear them.';
  }
  return 'Timers ring with sound and a pop-up while Whether is open. Allow notifications to get alerts while it runs in the background. A closed browser app cannot alert you.';
}
