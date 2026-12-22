import { useEffect, useRef, useState } from 'react';
import type { CalendarEvent, EventDraft, GoogleLink } from './types';
import { createEventId, type CalendarEventsApi } from './useCalendarEvents';
import {
  disconnectGoogleSession,
  fetchGoogleSessionStatus,
  googleAuthErrorMessage,
  googleSignInUrl,
  takeGoogleAuthReturn,
} from './googleAuth';
import {
  GoogleApiError,
  PRIMARY_CALENDAR_ID,
  PULL_DAYS_FUTURE,
  PULL_DAYS_PAST,
  applyDraftToGoogleInstance,
  deleteGoogleEvent,
  friendlyGoogleError,
  fromGoogleEvent,
  getGoogleEvent,
  insertGoogleEvent,
  listGoogleEvents,
  patchGoogleEvent,
  putGoogleEvent,
  toGoogleEventBody,
  type GoogleEvent,
} from './googleApi';
import { sortEvents } from './storage';
import { loadSyncMeta, saveSyncMeta, type GoogleSyncMeta } from './googleSyncStorage';

export type SyncPhase =
  | 'disconnected'
  | 'connecting'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'expired'
  | 'error';

export interface GoogleSyncState {
  phase: SyncPhase;
  /** True while the app is signed in to Google. The server cookie decides if it is still good. */
  connected: boolean;
  accountEmail: string | null;
  lastSyncedAt: string | null;
  /** Detail for an error or a failed sign-in. */
  message: string | null;
}

export interface GoogleSyncApi {
  sync: GoogleSyncState;
  /** Local changes that still have to go to Google. */
  pendingCount: number;
  connect: () => void;
  disconnect: () => void;
  syncNow: () => void;
  saveEvent: (draft: EventDraft, id?: string) => Promise<string | null>;
  deleteEvent: (id: string) => Promise<string | null>;
}

const SYNC_INTERVAL_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING_DELETES_PER_SYNC = 500;

const MISSING_EVENT = 'This event no longer exists. Close the form and try again.';
const CONNECT_TO_EDIT = 'Connect Google Calendar to change this event. It came from Google.';
const CONNECT_TO_DELETE = 'Connect Google Calendar to delete this event. It came from Google.';
const UNEXPECTED_SYNC_ERROR =
  'Sync stopped because of an unexpected problem. Your saved events are still shown. Try again.';
const BAD_REMOTE_ANSWER = 'Google Calendar did not send back the event. Try again in a moment.';
const SIGN_IN_NOT_SET_UP = 'Google sign-in is not set up for this app yet.';
const SIGN_IN_DID_NOT_FINISH = 'Google sign-in did not finish. Try again.';
const SIGN_OUT_FAILED = 'Could not sign out of Google. Check your connection and try again.';

/** Thrown when the user signs out or the connection resets while a sync is running. */
class SyncCancelled extends Error {}

/** Thrown when a sync result could not be saved on this device. */
class SyncStorageError extends Error {}

interface InitialSync {
  meta: GoogleSyncMeta;
  state: GoogleSyncState;
}

function loadInitialSync(): InitialSync {
  const meta = loadSyncMeta();
  if (meta.accountEmail && !meta.signedOut) {
    // The server cookie decides later whether this sign-in is still good.
    return {
      meta,
      state: {
        phase: 'syncing',
        connected: true,
        accountEmail: meta.accountEmail,
        lastSyncedAt: meta.lastSyncedAt,
        message: null,
      },
    };
  }
  return {
    meta,
    state: {
      phase: 'disconnected',
      connected: false,
      accountEmail: meta.accountEmail,
      lastSyncedAt: meta.signedOut ? null : meta.lastSyncedAt,
      message: null,
    },
  };
}

function linkFromRemote(remote: GoogleEvent, calendarId: string, previous?: GoogleLink): GoogleLink | null {
  const eventId = typeof remote.id === 'string' && remote.id.length > 0 ? remote.id : previous?.eventId;
  if (!eventId) return null;
  const link: GoogleLink = { calendarId, eventId };
  if (typeof remote.htmlLink === 'string' && remote.htmlLink.length > 0) link.htmlLink = remote.htmlLink;
  else if (previous?.htmlLink) link.htmlLink = previous.htmlLink;
  if (previous?.recurringEventId) link.recurringEventId = previous.recurringEventId;
  return link;
}

/**
 * Two-way sync between the on-device events and the primary Google Calendar.
 *
 * - App events are saved on the device first, then sent to Google in the background.
 * - Google events are cached on the device. Changes to them go to Google first.
 * - When a sync fails, saved events stay visible and the sync bar shows what happened.
 */
export function useGoogleCalendarSync(eventsApi: CalendarEventsApi): GoogleSyncApi {
  const apiRef = useRef(eventsApi);
  apiRef.current = eventsApi;

  const [initial] = useState<InitialSync>(loadInitialSync);
  const metaRef = useRef<GoogleSyncMeta>(initial.meta);
  const [state, setState] = useState<GoogleSyncState>(initial.state);
  const stateRef = useRef<GoogleSyncState>(initial.state);
  /** Changes when the connected account or sign-in changes, so old sync work can stop. */
  const connectionRef = useRef(0);
  const runningRef = useRef(false);
  const queuedRef = useRef(false);
  const connectingRef = useRef(false);
  const disconnectingRef = useRef(false);
  const didStartRef = useRef(false);

  function updateState(next: GoogleSyncState): void {
    stateRef.current = next;
    setState(next);
  }

  function commitMeta(next: GoogleSyncMeta): void {
    metaRef.current = next;
    saveSyncMeta(next);
  }

  function stateFromMeta(phase: SyncPhase, connected: boolean, message: string | null = null): GoogleSyncState {
    return {
      phase,
      connected,
      accountEmail: metaRef.current.accountEmail,
      lastSyncedAt: metaRef.current.lastSyncedAt,
      message,
    };
  }

  function markExpired(): void {
    connectionRef.current += 1;
    updateState(stateFromMeta('expired', false));
  }

  function handleSyncError(error: unknown, connection: number): void {
    if (connection !== connectionRef.current) return; // The result is stale because the user signed out.
    if (error instanceof GoogleApiError && error.kind === 'auth') {
      markExpired();
      return;
    }
    if (error instanceof GoogleApiError && error.kind === 'network') {
      updateState(stateFromMeta('offline', true));
      return;
    }
    if (error instanceof GoogleApiError || error instanceof SyncStorageError) {
      updateState(stateFromMeta('error', true, error.message));
      return;
    }
    updateState(stateFromMeta('error', true, UNEXPECTED_SYNC_ERROR));
  }

  /** Deletes a Google copy. A single date of a repeating event is cancelled, as Google asks. */
  async function deleteRemote(link: GoogleLink): Promise<void> {
    if (link.recurringEventId) {
      try {
        const existing = await getGoogleEvent(link.calendarId, link.eventId);
        await putGoogleEvent(link.calendarId, link.eventId, {
          ...existing,
          status: 'cancelled',
        });
      } catch (error) {
        if (error instanceof GoogleApiError && error.kind === 'notFound') return;
        throw error;
      }
      return;
    }
    await deleteGoogleEvent(link.calendarId, link.eventId);
  }

  async function performSync(connection: number): Promise<void> {
    const ensureActive = () => {
      if (connectionRef.current !== connection) throw new SyncCancelled();
    };

    // 1. Send new and changed app events to Google.
    const pushList = apiRef.current
      .getEvents()
      .filter((event) => event.source === 'local' && (!event.google || event.syncState === 'pending'));

    for (const snapshot of pushList) {
      ensureActive();
      const api = apiRef.current;
      const latest = api.getEvents().find((event) => event.id === snapshot.id);
      if (!latest || latest.source !== 'local') continue;
      if (latest.google && latest.syncState !== 'pending') continue;

      const calendarId = latest.google?.calendarId ?? PRIMARY_CALENDAR_ID;
      const body = toGoogleEventBody(latest);
      let remote: GoogleEvent;
      if (latest.google) {
        try {
          remote = await patchGoogleEvent(calendarId, latest.google.eventId, body);
        } catch (error) {
          if (error instanceof GoogleApiError && error.kind === 'notFound') {
            // The Google copy was deleted elsewhere. Add it again so the event is not lost.
            remote = await insertGoogleEvent(calendarId, body);
          } else {
            throw error;
          }
        }
      } else {
        remote = await insertGoogleEvent(calendarId, body);
      }

      const link = linkFromRemote(remote, calendarId, latest.google);
      if (!link) throw new SyncStorageError(BAD_REMOTE_ANSWER);

      const current = api.getEvents();
      if (!current.some((event) => event.id === latest.id)) {
        // The event was deleted on this device while it was being sent.
        await deleteRemote(link);
        ensureActive();
        continue;
      }

      const next = current.map((event): CalendarEvent => {
        if (event.id !== latest.id) return event;
        const changedMeanwhile = event.updatedAt !== latest.updatedAt;
        return {
          ...event,
          google: link,
          syncState: event.source === 'local' ? (changedMeanwhile ? 'pending' : 'synced') : event.syncState,
        };
      });
      const saveError = api.applyEvents(next);
      if (saveError) throw new SyncStorageError(saveError);
      ensureActive();
    }

    // 2. Delete Google copies of events that were removed on this device.
    let deleted = 0;
    while (metaRef.current.pendingDeletes.length > 0) {
      ensureActive();
      if (deleted >= MAX_PENDING_DELETES_PER_SYNC) break;
      const [link, ...rest] = metaRef.current.pendingDeletes;
      await deleteRemote(link);
      commitMeta({ ...metaRef.current, pendingDeletes: rest });
      deleted += 1;
    }

    // 3. Read Google events in the sync window and merge them into the saved list.
    ensureActive();
    const nowMs = Date.now();
    const timeMin = new Date(nowMs - PULL_DAYS_PAST * DAY_MS).toISOString();
    const timeMax = new Date(nowMs + PULL_DAYS_FUTURE * DAY_MS).toISOString();
    const { items, complete } = await listGoogleEvents(
      PRIMARY_CALENDAR_ID,
      timeMin,
      timeMax,
    );
    ensureActive();

    const api = apiRef.current;
    const current = api.getEvents();
    const queuedDeleteIds = new Set(metaRef.current.pendingDeletes.map((link) => link.eventId));
    const ownSeriesIds = new Set<string>(queuedDeleteIds);
    const byGoogleId = new Map<string, CalendarEvent>();
    for (const event of current) {
      if (!event.google || event.google.calendarId !== PRIMARY_CALENDAR_ID) continue;
      if (event.source === 'local') ownSeriesIds.add(event.google.eventId);
      byGoogleId.set(event.google.eventId, event);
    }

    const next: CalendarEvent[] = [...current];
    const indexById = new Map<string, number>();
    next.forEach((event, index) => indexById.set(event.id, index));
    const seenIds = new Set<string>();
    const timestamp = new Date().toISOString();

    for (const item of items) {
      if (typeof item.id !== 'string' || item.id.length === 0) continue;
      if (item.status === 'cancelled') continue;
      // Instances of a series that this app owns are already shown through the app event.
      if (typeof item.recurringEventId === 'string' && ownSeriesIds.has(item.recurringEventId)) continue;
      // A Google copy that is waiting to be deleted must not come back as a new event.
      if (queuedDeleteIds.has(item.id)) continue;
      seenIds.add(item.id);

      const parsed = fromGoogleEvent(item, PRIMARY_CALENDAR_ID);
      if (!parsed) continue;
      const existing = byGoogleId.get(item.id);

      if (!existing) {
        const created: CalendarEvent = {
          id: createEventId(),
          ...parsed.fields,
          repeat: 'none',
          source: 'google',
          syncState: 'synced',
          google: parsed.link,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        byGoogleId.set(item.id, created);
        indexById.set(created.id, next.length);
        next.push(created);
        continue;
      }

      // An app change that is still on its way to Google must not be overwritten.
      if (existing.source === 'local' && existing.syncState === 'pending') continue;

      const index = indexById.get(existing.id);
      if (index === undefined) continue;
      next[index] = {
        ...existing,
        ...parsed.fields,
        repeat: existing.repeat,
        syncState: 'synced',
        google: parsed.link,
      };
    }

    const merged: CalendarEvent[] = complete
      ? next.filter((event) => {
          if (event.source !== 'google') return true;
          if (!event.google || event.google.calendarId !== PRIMARY_CALENDAR_ID) return true;
          return seenIds.has(event.google.eventId);
        })
      : next;

    const sorted = sortEvents(merged);
    if (JSON.stringify(sorted) !== JSON.stringify(current)) {
      const saveError = api.applyEvents(sorted);
      if (saveError) throw new SyncStorageError(saveError);
    }
  }

  async function runSync(): Promise<void> {
    if (runningRef.current) {
      queuedRef.current = true;
      return;
    }
    if (!stateRef.current.connected) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      updateState(stateFromMeta('offline', true));
      return;
    }

    const connection = connectionRef.current;
    runningRef.current = true;
    updateState(stateFromMeta('syncing', true));
    try {
      await performSync(connection);
      if (connection !== connectionRef.current) return;
      commitMeta({ ...metaRef.current, lastSyncedAt: new Date().toISOString() });
      updateState(stateFromMeta('synced', true));
    } catch (error) {
      if (error instanceof SyncCancelled) return;
      handleSyncError(error, connection);
    } finally {
      runningRef.current = false;
      if (queuedRef.current) {
        queuedRef.current = false;
        window.setTimeout(() => {
          void runSyncRef.current();
        }, 0);
      }
    }
  }

  const runSyncRef = useRef(runSync);
  runSyncRef.current = runSync;

  function requestSync(): void {
    void runSyncRef.current();
  }

  /** Saves a Google account that the server reports as connected. */
  function applyConnectedAccount(email: string): boolean {
    const meta = metaRef.current;
    const switchingAccount =
      meta.accountEmail !== null && meta.accountEmail.toLowerCase() !== email.toLowerCase();
    let saveError: string | null = null;

    if (switchingAccount) {
      // Google events from the old account are dropped. Local events are kept and
      // sent to the new account instead, so nothing the user typed is lost.
      const api = apiRef.current;
      const next = api
        .getEvents()
        .filter((event) => event.source !== 'google')
        .map((event): CalendarEvent =>
          event.google
            ? { ...event, google: undefined, syncState: event.source === 'local' ? 'pending' : event.syncState }
            : event,
        );
      saveError = api.applyEvents(next);
    }

    commitMeta({
      accountEmail: email,
      signedOut: false,
      lastSyncedAt: switchingAccount ? null : meta.lastSyncedAt,
      pendingDeletes: switchingAccount ? [] : meta.pendingDeletes,
    });
    connectionRef.current += 1;
    if (saveError) {
      updateState(stateFromMeta('error', true, saveError));
      return false;
    }
    updateState(stateFromMeta('syncing', true));
    return true;
  }

  async function startUp(): Promise<void> {
    const returned = takeGoogleAuthReturn();
    if (returned && !returned.connected) {
      updateState({
        phase: 'error',
        connected: false,
        accountEmail: metaRef.current.accountEmail,
        lastSyncedAt: metaRef.current.lastSyncedAt,
        message: googleAuthErrorMessage(returned.error),
      });
      return;
    }

    const result = await fetchGoogleSessionStatus();
    if (!result.ok) {
      if (returned) {
        updateState({
          phase: 'error',
          connected: false,
          accountEmail: metaRef.current.accountEmail,
          lastSyncedAt: metaRef.current.lastSyncedAt,
          message: 'Google sign-in did not finish. Check your connection and try again.',
        });
      } else if (stateRef.current.connected) {
        updateState(stateFromMeta('offline', true));
      }
      return;
    }

    const status = result.status;
    const meta = metaRef.current;
    if (returned) {
      if (status.connected && status.email) {
        if (applyConnectedAccount(status.email)) void runSyncRef.current();
      } else {
        updateState({
          phase: 'error',
          connected: false,
          accountEmail: meta.accountEmail,
          lastSyncedAt: meta.lastSyncedAt,
          message: SIGN_IN_DID_NOT_FINISH,
        });
      }
      return;
    }

    if (status.connected && status.email) {
      const sameAccount =
        meta.accountEmail !== null && meta.accountEmail.toLowerCase() === status.email.toLowerCase();
      if (!sameAccount || meta.signedOut) {
        if (applyConnectedAccount(status.email)) void runSyncRef.current();
        return;
      }
      if (!stateRef.current.connected) {
        connectionRef.current += 1;
        updateState(stateFromMeta('syncing', true));
      }
      void runSyncRef.current();
      return;
    }

    // The server has no Google sign-in for this browser.
    if (meta.accountEmail && !meta.signedOut) {
      connectionRef.current += 1;
      updateState(stateFromMeta('expired', false));
    } else if (stateRef.current.connected) {
      connectionRef.current += 1;
      updateState(stateFromMeta('disconnected', false));
    }
  }

  function connect(): void {
    if (connectingRef.current || disconnectingRef.current || stateRef.current.connected) return;
    const signInUrl = googleSignInUrl('/calendar');
    if (!signInUrl) {
      updateState({
        phase: 'error',
        connected: false,
        accountEmail: metaRef.current.accountEmail,
        lastSyncedAt: metaRef.current.lastSyncedAt,
        message: SIGN_IN_NOT_SET_UP,
      });
      return;
    }
    connectingRef.current = true;
    updateState({
      phase: 'connecting',
      connected: false,
      accountEmail: metaRef.current.accountEmail,
      lastSyncedAt: metaRef.current.lastSyncedAt,
      message: null,
    });
    window.location.assign(signInUrl);
  }

  async function disconnect(): Promise<void> {
    if (disconnectingRef.current || connectingRef.current) return;
    disconnectingRef.current = true;
    connectionRef.current += 1;
    const cleared = await disconnectGoogleSession();
    disconnectingRef.current = false;
    if (!cleared) {
      updateState(stateFromMeta('error', stateRef.current.connected, SIGN_OUT_FAILED));
      return;
    }
    queuedRef.current = false;

    // Google events were only cached on this device. App events stay, with their links,
    // so signing in to the same account again does not create copies.
    const api = apiRef.current;
    const current = api.getEvents();
    const next = current.filter((event) => event.source !== 'google');
    if (next.length !== current.length) {
      const saveError = api.applyEvents(next);
      if (saveError) {
        updateState({
          phase: 'error',
          connected: false,
          accountEmail: metaRef.current.accountEmail,
          lastSyncedAt: metaRef.current.lastSyncedAt,
          message: saveError,
        });
        return;
      }
    }
    commitMeta({ ...metaRef.current, signedOut: true, lastSyncedAt: null });
    updateState(stateFromMeta('disconnected', false));
  }

  function syncNow(): void {
    requestSync();
  }

  async function saveEvent(draft: EventDraft, id?: string): Promise<string | null> {
    const api = apiRef.current;

    if (!id) {
      const saveError = api.addEvent(draft);
      if (saveError) return saveError;
      requestSync();
      return null;
    }

    const event = api.getEvents().find((item) => item.id === id);
    if (!event) return MISSING_EVENT;

    if (event.source === 'local') {
      const saveError = api.updateEvent(id, draft);
      if (saveError) return saveError;
      requestSync();
      return null;
    }

    // A Google event is changed in Google first, so the device never shows a change that failed.
    if (!stateRef.current.connected) return CONNECT_TO_EDIT;
    const link = event.google;
    if (!link) return CONNECT_TO_EDIT;
    const connection = connectionRef.current;

    try {
      let remote: GoogleEvent;
      if (link.recurringEventId) {
        const existing = await getGoogleEvent(link.calendarId, link.eventId);
        remote = await putGoogleEvent(
          link.calendarId,
          link.eventId,
          applyDraftToGoogleInstance(existing, draft),
        );
      } else {
        remote = await patchGoogleEvent(
          link.calendarId,
          link.eventId,
          toGoogleEventBody({ ...event, ...draft }, { includeRecurrence: false }),
        );
      }

      const parsed = fromGoogleEvent(remote, link.calendarId);
      const current = apiRef.current.getEvents();
      if (current.some((item) => item.id === id)) {
        const next = current.map((item): CalendarEvent => {
          if (item.id !== id) return item;
          return {
            ...item,
            ...(parsed ? parsed.fields : draft),
            repeat: item.repeat,
            syncState: 'synced',
            google: parsed ? parsed.link : link,
            updatedAt: new Date().toISOString(),
          };
        });
        const saveError = apiRef.current.applyEvents(next);
        if (saveError) return saveError;
      }
      return null;
    } catch (error) {
      handleSyncError(error, connection);
      if (error instanceof GoogleApiError && error.kind === 'notFound' && connectionRef.current === connection) {
        // Refresh the saved list so the event that disappeared in Google is removed.
        void runSyncRef.current();
      }
      return friendlyGoogleError(error);
    }
  }

  async function deleteEvent(id: string): Promise<string | null> {
    const api = apiRef.current;
    const event = api.getEvents().find((item) => item.id === id);
    if (!event) return MISSING_EVENT;

    if (event.source === 'local') {
      const link = event.google;
      const saveError = api.deleteEvent(id);
      if (saveError) return saveError;
      if (link) {
        const meta = metaRef.current;
        const alreadyQueued = meta.pendingDeletes.some(
          (item) => item.calendarId === link.calendarId && item.eventId === link.eventId,
        );
        if (!alreadyQueued) {
          commitMeta({ ...meta, pendingDeletes: [...meta.pendingDeletes, { ...link }] });
        }
      }
      requestSync();
      return null;
    }

    if (!stateRef.current.connected) return CONNECT_TO_DELETE;
    const link = event.google;
    if (!link) return CONNECT_TO_DELETE;
    const connection = connectionRef.current;

    try {
      if (link.recurringEventId) {
        const existing = await getGoogleEvent(link.calendarId, link.eventId);
        await putGoogleEvent(link.calendarId, link.eventId, {
          ...existing,
          status: 'cancelled',
        });
      } else {
        await deleteGoogleEvent(link.calendarId, link.eventId);
      }
    } catch (error) {
      // An event that is already gone from Google can be removed from this device.
      const alreadyGone = error instanceof GoogleApiError && error.kind === 'notFound';
      if (!alreadyGone) {
        handleSyncError(error, connection);
        return friendlyGoogleError(error);
      }
    }

    return apiRef.current.deleteEvent(id);
  }

  // Check the saved sign-in at start, then sync on a timer, when the connection
  // returns, and when the tab becomes visible again.
  useEffect(() => {
    if (!didStartRef.current) {
      didStartRef.current = true;
      void startUp();
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void runSyncRef.current();
    }, SYNC_INTERVAL_MS);
    const handleOnline = () => {
      void runSyncRef.current();
    };
    const handleOffline = () => {
      if (stateRef.current.connected) updateState(stateFromMeta('offline', true));
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void runSyncRef.current();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
    // The listeners only use refs and stable state setters, so one setup is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendingCount =
    eventsApi.events.filter(
      (event) => event.source === 'local' && (!event.google || event.syncState === 'pending'),
    ).length + metaRef.current.pendingDeletes.length;

  return {
    sync: state,
    pendingCount,
    connect,
    disconnect: () => {
      void disconnect();
    },
    syncNow,
    saveEvent,
    deleteEvent,
  };
}
