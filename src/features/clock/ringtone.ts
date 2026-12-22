import { isNativeApp } from '../../lib/notifications';
import type { ClockRing } from './timeTools';

export {
  askForNotifications,
  getNotificationState,
  refreshNotificationState,
  type NotificationState,
} from '../../lib/notifications';

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audioContext) return audioContext;
  const Ctor =
    window.AudioContext ??
    (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    audioContext = new Ctor();
    return audioContext;
  } catch {
    return null;
  }
}

/** Call from a user gesture so ring sounds can play later. */
export function unlockRingAudio(): void {
  const context = getAudioContext();
  if (context && context.state === 'suspended') {
    void context.resume().catch(() => {});
  }
}

function scheduleTone(
  context: AudioContext,
  frequency: number,
  startTime: number,
  duration: number,
  volume: number,
): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(frequency, startTime);
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration + 0.04);
}

/**
 * Plays a gentle repeating ring pattern with the Web Audio API. Returns a
 * function that stops the sound. Sound stops by itself after one minute; the
 * on-screen alert stays until it is dismissed.
 */
export function startRingTone(kind: ClockRing['kind']): () => void {
  const context = getAudioContext();
  if (!context) return () => {};

  let stopped = false;

  function playPattern(): void {
    if (stopped || !context || context.state !== 'running') return;
    const start = context.currentTime + 0.04;
    if (kind === 'alarm') {
      scheduleTone(context, 784, start, 0.2, 0.16);
      scheduleTone(context, 988, start + 0.26, 0.2, 0.16);
      scheduleTone(context, 1175, start + 0.52, 0.28, 0.18);
    } else {
      scheduleTone(context, 988, start, 0.16, 0.15);
      scheduleTone(context, 1319, start + 0.22, 0.16, 0.15);
      scheduleTone(context, 1319, start + 0.52, 0.24, 0.17);
    }
  }

  if (context.state === 'suspended') {
    void context
      .resume()
      .then(() => playPattern())
      .catch(() => {});
  } else {
    playPattern();
  }

  const interval = window.setInterval(playPattern, kind === 'alarm' ? 1700 : 1400);

  function stop(): void {
    if (stopped) return;
    stopped = true;
    window.clearInterval(interval);
    window.clearTimeout(maxStop);
  }

  const maxStop = window.setTimeout(stop, 60_000);
  return stop;
}

/** True while the ring sound can play. When false, a background notification should make its own sound. */
export function isRingToneRunning(): boolean {
  return audioContext?.state === 'running';
}

const NOTIFICATION_ICON = '/icons/icon-192.png';

/**
 * Shows a system notification when the app is in the background and the user
 * has allowed notifications. An installed web app gets the notification through
 * the offline service worker, because Android and iOS do not allow page-created
 * notifications. Errors are ignored because the in-app alert still works.
 */
export function notifyRing(ring: ClockRing): void {
  if (isNativeApp() || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  if (document.visibilityState !== 'hidden') return;

  const title = ring.kind === 'alarm' ? `Alarm · ${ring.time}` : 'Timer finished';
  const body =
    ring.kind === 'alarm'
      ? ring.label || 'Alarm'
      : `${ring.label || 'Timer'} · Whether`;
  // One tag per alarm or timer, so a later alert replaces an old one in the tray.
  const tag =
    ring.kind === 'alarm' ? `whether-alarm-${ring.alarmId}` : `whether-timer-${ring.timerId}`;
  const options: NotificationOptions = {
    body,
    tag,
    icon: NOTIFICATION_ICON,
    silent: isRingToneRunning(),
    data: { whether: true },
  };

  const showFromPage = (): void => {
    try {
      const notification = new Notification(title, options);
      notification.onclick = () => {
        window.focus();
        notification.close();
      };
    } catch {
      // Some browsers block page-created notifications. The in-app alert still works.
    }
  };

  if (!('serviceWorker' in navigator)) {
    showFromPage();
    return;
  }
  navigator.serviceWorker
    .getRegistration()
    .then((registration) => {
      if (!registration) {
        showFromPage();
        return;
      }
      return registration.showNotification(title, options);
    })
    .catch(() => {
      showFromPage();
    });
}
