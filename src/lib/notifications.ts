import {
  getNativeNotificationState,
  isNativeApp,
  requestNativeNotifications,
} from './nativeNotifications';

export { isNativeApp };

export type NotificationState = NotificationPermission | 'unsupported';

function hasBrowserNotifications(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * The current state. On a phone wrapper this is 'default' until
 * refreshNotificationState() reads the phone's permission.
 */
export function getNotificationState(): NotificationState {
  if (isNativeApp()) return 'default';
  if (!hasBrowserNotifications()) return 'unsupported';
  return Notification.permission;
}

/** Reads the current permission state from the browser or the phone wrapper. */
export async function refreshNotificationState(): Promise<NotificationState> {
  if (isNativeApp()) return getNativeNotificationState();
  return getNotificationState();
}

export async function askForNotifications(): Promise<NotificationState> {
  if (isNativeApp()) return requestNativeNotifications();
  if (!hasBrowserNotifications()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}
