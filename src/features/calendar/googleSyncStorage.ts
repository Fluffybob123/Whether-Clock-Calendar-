import type { GoogleLink } from './types';

export const SYNC_META_KEY = 'whether.google.sync.v1';

export interface GoogleSyncMeta {
  /** The last Google account connected on this device. */
  accountEmail: string | null;
  /** True after a sign-out, so a reload shows "Not connected" instead of "Sign in again". */
  signedOut: boolean;
  lastSyncedAt: string | null;
  /** Google copies that must be deleted when sync next runs. */
  pendingDeletes: GoogleLink[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseLink(value: unknown): GoogleLink | null {
  if (!isRecord(value)) return null;
  const { calendarId, eventId, htmlLink, recurringEventId } = value;
  if (typeof calendarId !== 'string' || calendarId.length === 0) return null;
  if (typeof eventId !== 'string' || eventId.length === 0) return null;

  const link: GoogleLink = { calendarId, eventId };
  if (typeof htmlLink === 'string' && htmlLink.length > 0) link.htmlLink = htmlLink;
  if (typeof recurringEventId === 'string' && recurringEventId.length > 0) {
    link.recurringEventId = recurringEventId;
  }
  return link;
}

export function loadSyncMeta(): GoogleSyncMeta {
  const empty: GoogleSyncMeta = {
    accountEmail: null,
    signedOut: false,
    lastSyncedAt: null,
    pendingDeletes: [],
  };
  try {
    const raw = window.localStorage.getItem(SYNC_META_KEY);
    if (!raw) return empty;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return empty;

    const pendingDeletes = Array.isArray(parsed.pendingDeletes)
      ? parsed.pendingDeletes
          .map(parseLink)
          .filter((link): link is GoogleLink => link !== null)
      : [];

    return {
      accountEmail:
        typeof parsed.accountEmail === 'string' && parsed.accountEmail.length > 0
          ? parsed.accountEmail
          : null,
      signedOut: parsed.signedOut === true,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
      pendingDeletes,
    };
  } catch {
    return empty;
  }
}

export function saveSyncMeta(meta: GoogleSyncMeta): boolean {
  try {
    window.localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
    return true;
  } catch {
    return false;
  }
}
