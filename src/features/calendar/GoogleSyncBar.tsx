import {
  CircleAlert,
  Cloud,
  LogOut,
  RefreshCw,
  TriangleAlert,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import type { GoogleSyncState } from './googleSync';
import { toLocalDateKey } from './dateUtils';

interface GoogleSyncBarProps {
  sync: GoogleSyncState;
  pendingCount: number;
  onConnect: () => void;
  onDisconnect: () => void;
  onSyncNow: () => void;
}

function formatLastSynced(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(date);
  if (toLocalDateKey(date) === toLocalDateKey(new Date())) return `today at ${time}`;
  const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(date);
  return `on ${day} at ${time}`;
}

export function GoogleSyncBar({
  sync,
  pendingCount,
  onConnect,
  onDisconnect,
  onSyncNow,
}: GoogleSyncBarProps) {
  const { phase, connected, accountEmail, lastSyncedAt, message } = sync;

  let status: string;
  let Icon: LucideIcon = Cloud;
  let spinning = false;

  switch (phase) {
    case 'connecting':
      status = 'Opening Google sign-in…';
      Icon = RefreshCw;
      spinning = true;
      break;
    case 'syncing':
      status = accountEmail ? `Connected as ${accountEmail}. Syncing events…` : 'Syncing events…';
      Icon = RefreshCw;
      spinning = true;
      break;
    case 'synced':
      status = accountEmail ? `Connected as ${accountEmail}. Events are in sync.` : 'Events are in sync.';
      break;
    case 'offline':
      status = 'You are offline. Showing events saved on this device.';
      Icon = WifiOff;
      break;
    case 'expired':
      status = 'Google sign-in ended. Sign in again to sync. Your saved events are still shown.';
      Icon = CircleAlert;
      break;
    case 'error':
      status = message ?? 'Google Calendar sync stopped. Your saved events are still shown.';
      Icon = TriangleAlert;
      break;
    default:
      status = accountEmail
        ? 'Signed out. Events stay on this device.'
        : 'Not connected. Events stay on this device.';
      break;
  }

  const tone =
    phase === 'error'
      ? 'is-error'
      : phase === 'offline' || phase === 'expired'
        ? 'is-warn'
        : connected
          ? 'is-connected'
          : '';

  const metaParts: string[] = [];
  if (lastSyncedAt && phase !== 'disconnected') {
    const when = formatLastSynced(lastSyncedAt);
    if (when) metaParts.push(`Last synced ${when}.`);
  }
  if (accountEmail && pendingCount > 0 && phase !== 'syncing') {
    metaParts.push(
      `${pendingCount} ${pendingCount === 1 ? 'change' : 'changes'} waiting to sync.`,
    );
  }
  const metaLine = metaParts.join(' ');

  const showSignOut = accountEmail !== null && (connected || lastSyncedAt !== null);

  return (
    <section className={`google-bar ${tone}`.trim()} aria-label="Google Calendar sync">
      <span className="google-bar__icon" aria-hidden="true">
        <Icon size={21} strokeWidth={1.9} className={spinning ? 'google-bar__spin' : undefined} />
      </span>

      <div className="google-bar__text">
        <p className="google-bar__title">Google Calendar</p>
        <p
          className="google-bar__status"
          role={phase === 'error' ? 'alert' : 'status'}
          aria-live="polite"
        >
          {status}
        </p>
        {metaLine && <p className="google-bar__meta">{metaLine}</p>}
      </div>

      <div className="google-bar__actions">
        {phase === 'connecting' ? (
          <button type="button" className="button button--primary" disabled>
            <RefreshCw size={15} aria-hidden="true" className="google-bar__spin" />
            Signing in…
          </button>
        ) : !connected ? (
          <button type="button" className="button button--primary" onClick={onConnect}>
            {accountEmail ? 'Sign in again' : 'Connect Google Calendar'}
          </button>
        ) : (
          <button
            type="button"
            className="button button--secondary"
            onClick={onSyncNow}
            disabled={phase === 'syncing'}
          >
            <RefreshCw
              size={15}
              aria-hidden="true"
              className={phase === 'syncing' ? 'google-bar__spin' : undefined}
            />
            {phase === 'syncing' ? 'Syncing…' : 'Sync now'}
          </button>
        )}

        {showSignOut && phase !== 'connecting' && (
          <button type="button" className="button google-bar__quiet" onClick={onDisconnect}>
            <LogOut size={15} aria-hidden="true" />
            Sign out
          </button>
        )}
      </div>
    </section>
  );
}
