/**
 * Google sign-in runs on the app's server part (the Worker). The browser starts
 * the sign-in at /api/google/start, and Google returns to /api/google/callback.
 * The server keeps the Google refresh token in a private cookie, so Google
 * renews the sign-in without asking you to sign in again each hour.
 */

/** Public OAuth client ID. It is not a secret; there is no client secret in the browser. */
const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim();

const GOOGLE_API_BASE = '/api/google';

const GOOGLE_SIGN_IN_PATH = `${GOOGLE_API_BASE}/start`;
const GOOGLE_STATUS_PATH = `${GOOGLE_API_BASE}/status`;
const GOOGLE_DISCONNECT_PATH = `${GOOGLE_API_BASE}/disconnect`;

const GOOGLE_RETURN_PARAM = 'google';
const GOOGLE_ERROR_PARAM = 'google_error';

type GoogleAuthErrorCode = 'cancelled' | 'scope' | 'not_configured' | 'no_refresh' | 'failed';

const AUTH_ERROR_MESSAGES: Record<GoogleAuthErrorCode, string> = {
  cancelled: 'Google sign-in was cancelled or not allowed. Try again and allow access.',
  scope: 'Calendar access was not allowed. Try again and keep the Google Calendar box ticked.',
  not_configured: 'Google sign-in is not set up for this app yet.',
  no_refresh: 'Google did not allow a lasting sign-in. Try again.',
  failed: 'Google sign-in failed. Try again.',
};

const AUTH_ERROR_CODES = Object.keys(AUTH_ERROR_MESSAGES) as GoogleAuthErrorCode[];

export function googleAuthErrorMessage(code: string | null | undefined): string {
  if (code && (AUTH_ERROR_CODES as string[]).includes(code)) {
    return AUTH_ERROR_MESSAGES[code as GoogleAuthErrorCode];
  }
  return AUTH_ERROR_MESSAGES.failed;
}

interface GoogleSignInReturn {
  connected: boolean;
  error: GoogleAuthErrorCode | null;
}

/**
 * Reads and removes the sign-in result that the server adds to the page address
 * when it sends you back from Google.
 */
export function takeGoogleAuthReturn(): GoogleSignInReturn | null {
  if (typeof window === 'undefined') return null;
  let url: URL;
  try {
    url = new URL(window.location.href);
  } catch {
    return null;
  }
  const result = url.searchParams.get(GOOGLE_RETURN_PARAM);
  const error = url.searchParams.get(GOOGLE_ERROR_PARAM);
  if (result !== 'connected' && error === null) return null;

  url.searchParams.delete(GOOGLE_RETURN_PARAM);
  url.searchParams.delete(GOOGLE_ERROR_PARAM);
  const search = url.searchParams.toString();
  window.history.replaceState(
    window.history.state,
    '',
    `${url.pathname}${search ? `?${search}` : ''}${url.hash}`,
  );

  if (result === 'connected') return { connected: true, error: null };
  const code = error && (AUTH_ERROR_CODES as string[]).includes(error) ? (error as GoogleAuthErrorCode) : 'failed';
  return { connected: false, error: code };
}

/** The address that starts Google sign-in. Null when the app has no client ID. */
export function googleSignInUrl(returnTo = '/calendar'): string | null {
  if (!GOOGLE_CLIENT_ID) return null;
  const params = new URLSearchParams({ client_id: GOOGLE_CLIENT_ID, return_to: returnTo });
  return `${GOOGLE_SIGN_IN_PATH}?${params.toString()}`;
}

interface GoogleSessionStatus {
  connected: boolean;
  email: string | null;
}

type GoogleStatusResult = { ok: true; status: GoogleSessionStatus } | { ok: false };

/** Asks the server whether this browser has a Google sign-in. */
export async function fetchGoogleSessionStatus(): Promise<GoogleStatusResult> {
  try {
    const response = await fetch(GOOGLE_STATUS_PATH, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return { ok: false };
    const data: unknown = await response.json();
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ok: false };
    const record = data as Record<string, unknown>;
    const email = typeof record.email === 'string' && record.email.length > 0 ? record.email : null;
    const connected = record.connected === true && email !== null;
    return { ok: true, status: { connected, email } };
  } catch {
    return { ok: false };
  }
}

/** Sign out of Google on the server. Returns false when the server could not be reached. */
export async function disconnectGoogleSession(): Promise<boolean> {
  try {
    const response = await fetch(GOOGLE_DISCONNECT_PATH, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    return response.ok;
  } catch {
    return false;
  }
}
