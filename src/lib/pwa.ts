import { useSyncExternalStore } from 'react';
import { isNativeApp } from './nativeNotifications';

type InstallState = 'installed' | 'prompt' | 'unavailable';
type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

let deferredPrompt: InstallPromptEvent | null = null;
let installed = false;
let initialized = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function isStandaloneDisplay(): boolean {
  const displayStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return displayStandalone || iosStandalone;
}

/** Call once before the app renders so the browser install prompt is kept. */
export function initInstallPrompt(): void {
  if (initialized || isNativeApp()) return;
  initialized = true;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event as InstallPromptEvent;
    emit();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installed = true;
    emit();
  });
}

function getInstallState(): InstallState {
  if (isNativeApp() || installed || isStandaloneDisplay()) return 'installed';
  return deferredPrompt ? 'prompt' : 'unavailable';
}

function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribeInstall, getInstallState);
}

/** Opens the browser install prompt when one is ready. */
export async function promptInstall(): Promise<InstallOutcome> {
  const promptEvent = deferredPrompt;
  if (!promptEvent) return 'unavailable';
  deferredPrompt = null;

  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      installed = true;
      return 'accepted';
    }
    return 'dismissed';
  } catch {
    return 'unavailable';
  } finally {
    emit();
  }
}

/** Registers the offline service worker in production builds only. */
export function registerServiceWorker(): void {
  // The phone wrapper serves the built files from the app itself and needs no offline worker.
  if (!import.meta.env.PROD || isNativeApp() || !('serviceWorker' in navigator)) return;

  const register = () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline support is optional. The app still works online without it.
    });
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
