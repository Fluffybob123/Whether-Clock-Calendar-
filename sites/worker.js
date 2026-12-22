const PROXY_PATH = '/api/calendar-proxy';
const PROXY_HEADER = 'x-whether-proxy';
const PROXY_MARKER = 'x-calendar-proxy';
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_REQUEST_BODY = 64 * 1024;
const TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 4;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

class ProxyError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function jsonError(message, status) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      [PROXY_MARKER]: '1',
    },
  });
}

function isPrivateIpv4(hostname) {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) return false;
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 255)) return true;
  const [first, second, third] = parts;
  if (first === 0 || first === 10 || first === 127) return true;
  if (first === 100 && second >= 64 && second <= 127) return true;
  if (first === 169 && second === 254) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 192 && second === 168) return true;
  if (first === 192 && second === 0 && (third === 0 || third === 2)) return true;
  if (first === 198 && (second === 18 || second === 19)) return true;
  if (first >= 224) return true;
  return false;
}

function isBlockedHostname(hostname) {
  let host = hostname.toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  host = host.replace(/\.$/, '');
  if (!host) return true;

  if (
    host === 'localhost' ||
    host === 'internal' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.home.arpa') ||
    host.endsWith('.lan') ||
    host.endsWith('.localdomain')
  ) {
    return true;
  }

  if (!host.includes('.') && !host.includes(':')) return true;
  if (isPrivateIpv4(host)) return true;

  if (host.includes(':')) {
    if (host.includes('%')) return true;
    if (host === '::' || host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
    if (host.startsWith('::ffff:')) return true;
    const first = host.split(':')[0];
    if (
      first.startsWith('fc') ||
      first.startsWith('fd') ||
      first.startsWith('ff') ||
      first.startsWith('fe8') ||
      first.startsWith('fe9') ||
      first.startsWith('fea') ||
      first.startsWith('feb')
    ) {
      return true;
    }
    const last = host.split(':').pop() ?? '';
    if (/^\d+\.\d+\.\d+\.\d+$/.test(last) && isPrivateIpv4(last)) return true;
  }

  return false;
}

function validateTarget(rawUrl) {
  if (!rawUrl) return { error: 'Add a calendar link.' };
  if (rawUrl.length > 2048) return { error: 'This calendar link is too long.' };

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return { error: 'This calendar link is not a valid web address.' };
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { error: 'Use an http or https calendar link.' };
  }
  if (url.username || url.password) {
    return { error: 'Calendar links with a user name or password are not supported.' };
  }
  if (!url.hostname || isBlockedHostname(url.hostname)) {
    return { error: 'Calendar links to this device or a local network are not supported.' };
  }

  url.hash = '';
  return { url };
}

async function readLimited(response, maxBytes) {
  const lengthHeader = response.headers.get('content-length');
  if (lengthHeader) {
    const expected = Number(lengthHeader);
    if (Number.isFinite(expected) && expected > maxBytes) {
      throw new ProxyError('This calendar file is too large to load (limit 8 MB).', 413);
    }
  }

  if (!response.body) return new Uint8Array(0);

  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        throw new ProxyError('This calendar file is too large to load (limit 8 MB).', 413);
      }
      chunks.push(value);
    }
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // The stream is already closed.
    }
    throw error;
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function fetchUpstream(initialUrl, method, headers, bodyText, signal) {
  let currentUrl = initialUrl;
  let currentMethod = method;
  let currentBody = bodyText;
  let currentHeaders = headers;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const response = await fetch(currentUrl.toString(), {
      method: currentMethod,
      headers: currentHeaders,
      body: currentMethod === 'GET' ? undefined : currentBody,
      redirect: 'manual',
      signal,
    });

    if (!REDIRECT_STATUSES.has(response.status)) return response;

    const location = response.headers.get('location');
    if (!location) return response;
    if (redirects === MAX_REDIRECTS) {
      throw new ProxyError('The calendar link redirected too many times.', 502);
    }

    let nextUrl;
    try {
      nextUrl = new URL(location, currentUrl);
    } catch {
      throw new ProxyError('The calendar link redirected to a bad address.', 502);
    }
    const validation = validateTarget(nextUrl.toString());
    if (validation.error) throw new ProxyError(validation.error, 400);
    currentUrl = validation.url;

    if (
      response.status === 303 ||
      ((response.status === 301 || response.status === 302) && currentMethod === 'REPORT')
    ) {
      currentMethod = 'GET';
      currentBody = undefined;
      currentHeaders = new Headers(currentHeaders);
      currentHeaders.delete('content-type');
    }
  }

  throw new ProxyError('The calendar link redirected too many times.', 502);
}

function upstreamError(response) {
  const status = response.status;
  if (status === 401 || status === 403) {
    return new ProxyError(
      `The calendar server refused access (status ${status}). Use a public link or a share link.`,
      502,
    );
  }
  if (status === 404 || status === 410) {
    return new ProxyError('The calendar link was not found. Check the address and try again.', 404);
  }
  return new ProxyError(`The calendar server could not load this link (status ${status}).`, 502);
}

export async function handleCalendarProxy(request) {
  const requestUrl = new URL(request.url);
  if (requestUrl.pathname !== PROXY_PATH) {
    return jsonError('Not found.', 404);
  }

  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'REPORT') {
    return jsonError('This request method is not supported.', 405);
  }
  if (request.headers.get(PROXY_HEADER) !== '1') {
    return jsonError('This request is missing the app header.', 403);
  }

  const targetParam = requestUrl.searchParams.get('url');
  const validation = validateTarget(targetParam ?? '');
  if (validation.error) return jsonError(validation.error, 400);
  const targetUrl = validation.url;

  let bodyText;
  if (method === 'REPORT') {
    const lengthHeader = request.headers.get('content-length');
    if (lengthHeader && Number(lengthHeader) > MAX_REQUEST_BODY) {
      return jsonError('The calendar request is too large.', 413);
    }
    bodyText = await request.text();
    if (bodyText.length > MAX_REQUEST_BODY) {
      return jsonError('The calendar request is too large.', 413);
    }
  }

  const headers = new Headers({
    Accept: 'text/calendar, application/calendar+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
  });
  if (method === 'REPORT') {
    const contentType = request.headers.get('content-type') ?? '';
    headers.set(
      'Content-Type',
      contentType.toLowerCase().includes('xml')
        ? contentType
        : 'application/xml; charset=utf-8',
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const upstream = await fetchUpstream(targetUrl, method, headers, bodyText, controller.signal);

    if (!upstream.ok) {
      try {
        await upstream.body?.cancel();
      } catch {
        // The response body is already closed.
      }
      const failure = upstreamError(upstream);
      return jsonError(failure.message, failure.status);
    }

    const bytes = await readLimited(upstream, MAX_RESPONSE_BYTES);
    const upstreamType = (upstream.headers.get('content-type') ?? '').trim();
    const contentType = /^(text\/|application\/(calendar|xml|x-calendar|octet-stream))/i.test(
      upstreamType,
    )
      ? upstreamType
      : 'text/calendar; charset=utf-8';

    const body = upstream.status === 204 || upstream.status === 205 ? null : bytes;
    return new Response(body, {
      status: upstream.status,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        [PROXY_MARKER]: '1',
      },
    });
  } catch (error) {
    if (error instanceof ProxyError) return jsonError(error.message, error.status);
    if (error && error.name === 'AbortError') {
      return jsonError('The calendar server took too long to answer. Try again.', 504);
    }
    return jsonError('The calendar service could not be reached. Check the link and try again.', 502);
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- Google sign-in and Calendar API proxy ---------- */

const GOOGLE_API_PREFIX = '/api/google/';
const GOOGLE_START_PATH = '/api/google/start';
const GOOGLE_CALLBACK_PATH = '/api/google/callback';
const GOOGLE_STATUS_PATH = '/api/google/status';
const GOOGLE_DISCONNECT_PATH = '/api/google/disconnect';
const GOOGLE_CALENDAR_PREFIX = '/api/google/calendar/';
const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const GOOGLE_CALENDAR_API_BASE = 'https://www.googleapis.com/calendar/v3/';
const GOOGLE_AUTH_TIMEOUT_MS = 15_000;
const GOOGLE_SCOPES = ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events'];
const GOOGLE_STATE_COOKIE = 'whether_google_state';
const GOOGLE_SESSION_COOKIE = 'whether_google_session';
const GOOGLE_COOKIE_PATH = '/api/google';
const GOOGLE_STATE_TTL_MS = 10 * 60 * 1000;
const GOOGLE_SESSION_TTL_SECONDS = 180 * 24 * 60 * 60;
const GOOGLE_SESSION_TTL_MS = GOOGLE_SESSION_TTL_SECONDS * 1000;
const GOOGLE_ACCESS_MARGIN_MS = 60 * 1000;
const MAX_GOOGLE_REQUEST_BYTES = 1024 * 1024;

const googleEncoder = new TextEncoder();
const googleDecoder = new TextDecoder();
const googleKeyCache = new Map();

function base64Url(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64Bytes(text) {
  const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

async function googleKey(secret) {
  const cached = googleKeyCache.get(secret);
  if (cached) return cached;
  const digest = await crypto.subtle.digest('SHA-256', googleEncoder.encode(secret));
  const key = await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  if (googleKeyCache.size >= 8) googleKeyCache.clear();
  googleKeyCache.set(secret, key);
  return key;
}

/** Encrypts JSON into a private cookie or state value. Only the server can read it. */
async function sealGoogleData(data, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await googleKey(secret),
    googleEncoder.encode(JSON.stringify(data)),
  );
  return `${base64Url(iv)}.${base64Url(new Uint8Array(encrypted))}`;
}

async function openGoogleData(value, secret) {
  try {
    if (typeof value !== 'string' || value.length === 0 || value.length > 8192) return null;
    const parts = value.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
    const [ivPart, dataPart] = parts;
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64Bytes(ivPart) },
      await googleKey(secret),
      base64Bytes(dataPart),
    );
    const parsed = JSON.parse(googleDecoder.decode(decrypted));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function randomToken() {
  return base64Url(crypto.getRandomValues(new Uint8Array(18)));
}

function sameToken(first, second) {
  if (typeof first !== 'string' || typeof second !== 'string' || first.length !== second.length) {
    return false;
  }
  let diff = 0;
  for (let index = 0; index < first.length; index += 1) {
    diff |= first.charCodeAt(index) ^ second.charCodeAt(index);
  }
  return diff === 0;
}

function googleConfig(env) {
  const clientSecret = typeof env?.GOOGLE_CLIENT_SECRET === 'string' ? env.GOOGLE_CLIENT_SECRET.trim() : '';
  const sessionSecret = typeof env?.GOOGLE_SESSION_SECRET === 'string' ? env.GOOGLE_SESSION_SECRET.trim() : '';
  return {
    configured: clientSecret.length > 0 && sessionSecret.length > 0,
    clientSecret,
    sessionSecret,
  };
}

function cleanReturnPath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) return '/calendar';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/calendar';
  if (!/^\/[A-Za-z0-9\-._~!$&'()*+,;=:@\/%?]*$/.test(value)) return '/calendar';
  return value;
}

function cleanClientId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._-]{8,200}$/.test(value) ? value : '';
}

function returnWithParam(path, name, value) {
  return `${path}${path.includes('?') ? '&' : '?'}${encodeURIComponent(name)}=${encodeURIComponent(value)}`;
}

function scopeHasCalendar(scope) {
  const granted = String(scope || '').split(/\s+/).filter(Boolean);
  return granted.some(
    (item) =>
      item === 'https://www.googleapis.com/auth/calendar.events' ||
      item === 'https://www.googleapis.com/auth/calendar',
  );
}

function readCookie(request, name) {
  const header = request.headers.get('cookie');
  if (!header) return '';
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    const index = trimmed.indexOf('=');
    if (index <= 0 || trimmed.slice(0, index) !== name) continue;
    try {
      return decodeURIComponent(trimmed.slice(index + 1));
    } catch {
      return '';
    }
  }
  return '';
}

function cookieHeader(url, name, value, maxAgeSeconds) {
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${name}=${encodeURIComponent(value)}; Path=${GOOGLE_COOKIE_PATH}; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax${secure}`;
}

function clearCookieHeader(url, name) {
  return cookieHeader(url, name, '', 0);
}

function googleJson(data, status = 200, cookies = []) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(JSON.stringify(data), { status, headers });
}

function googleRedirect(location, cookies = []) {
  const headers = new Headers({ Location: location, 'Cache-Control': 'no-store' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
}

async function googleFetchTimed(url, init, timeoutMs = GOOGLE_AUTH_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function requestGoogleToken(config, params) {
  const response = await googleFetchTimed(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams(params).toString(),
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { response, data };
}

async function revokeGoogleGrant(token) {
  if (!token) return;
  try {
    await googleFetchTimed(
      GOOGLE_REVOKE_URL,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token }).toString(),
      },
      5000,
    );
  } catch {
    // Signing out locally still works when Google cannot be reached.
  }
}

async function refreshGoogleSession(session, config) {
  try {
    const { response, data } = await requestGoogleToken(config, {
      client_id: session.c,
      client_secret: config.clientSecret,
      refresh_token: session.rt,
      grant_type: 'refresh_token',
    });
    if (!response.ok || !data || typeof data.access_token !== 'string' || data.access_token.length === 0) {
      const errorCode = data && typeof data.error === 'string' ? data.error : '';
      if (errorCode === 'invalid_client' || errorCode === 'unauthorized_client') {
        return { ok: false, kind: 'config' };
      }
      if (response.status === 400 || response.status === 401 || response.status === 403) {
        return { ok: false, kind: 'auth' };
      }
      return { ok: false, kind: 'server' };
    }
    const expiresIn = Number(data.expires_in);
    const lifetimeMs = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn * 1000 : 3600 * 1000;
    const nowMs = Date.now();
    return {
      ok: true,
      session: {
        ...session,
        at: data.access_token,
        ae: nowMs + lifetimeMs,
        iat: nowMs,
        ...(typeof data.refresh_token === 'string' && data.refresh_token.length > 0
          ? { rt: data.refresh_token }
          : {}),
      },
    };
  } catch {
    return { ok: false, kind: 'network' };
  }
}

async function readGoogleSession(request, config) {
  if (!config.configured) return null;
  const sealed = readCookie(request, GOOGLE_SESSION_COOKIE);
  if (!sealed) return null;
  const data = await openGoogleData(sealed, config.sessionSecret);
  if (!data || data.t !== 'session') return null;
  const issuedAt = data.iat;
  const nowMs = Date.now();
  if (
    typeof issuedAt !== 'number' ||
    !Number.isFinite(issuedAt) ||
    nowMs - issuedAt > GOOGLE_SESSION_TTL_MS ||
    issuedAt - nowMs > 60_000
  ) {
    return null;
  }
  if (typeof data.c !== 'string' || typeof data.e !== 'string' || typeof data.rt !== 'string' || data.rt.length === 0) {
    return null;
  }
  return data;
}

function googleFailure(kind, url, cookies = []) {
  if (kind === 'auth') {
    const others = cookies.filter((cookie) => !cookie.startsWith(`${GOOGLE_SESSION_COOKIE}=`));
    return googleJson({ error: 'auth' }, 401, [...others, clearCookieHeader(url, GOOGLE_SESSION_COOKIE)]);
  }
  if (kind === 'config') {
    return googleJson(
      { error: 'not_configured', message: 'Google sign-in is not set up for this app yet.' },
      503,
      cookies,
    );
  }
  if (kind === 'timeout') {
    return googleJson(
      { error: 'timeout', message: 'Google Calendar took too long to answer. Try again.' },
      504,
      cookies,
    );
  }
  return googleJson(
    { error: 'network', message: 'Google Calendar could not be reached. Check your connection.' },
    502,
    cookies,
  );
}

async function handleGoogleStart(request, url, config) {
  if (request.method !== 'GET') return googleJson({ error: 'This request method is not supported.' }, 405);
  const returnTo = cleanReturnPath(url.searchParams.get('return_to'));
  if (!config.configured) {
    return googleRedirect(returnWithParam(returnTo, 'google_error', 'not_configured'), [
      clearCookieHeader(url, GOOGLE_STATE_COOKIE),
    ]);
  }
  const clientId = cleanClientId(url.searchParams.get('client_id'));
  if (!clientId) return googleRedirect(returnWithParam(returnTo, 'google_error', 'failed'));

  const nonce = randomToken();
  const state = await sealGoogleData(
    { t: 'state', n: nonce, c: clientId, r: returnTo, e: Date.now() + GOOGLE_STATE_TTL_MS },
    config.sessionSecret,
  );
  const authUrl = new URL(GOOGLE_AUTH_URL);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', `${url.origin}${GOOGLE_CALLBACK_PATH}`);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', GOOGLE_SCOPES.join(' '));
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'select_account consent');
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('state', state);
  return googleRedirect(authUrl.toString(), [
    cookieHeader(url, GOOGLE_STATE_COOKIE, nonce, Math.floor(GOOGLE_STATE_TTL_MS / 1000)),
  ]);
}

async function handleGoogleCallback(request, url, config) {
  if (request.method !== 'GET') return googleJson({ error: 'This request method is not supported.' }, 405);
  const clearState = clearCookieHeader(url, GOOGLE_STATE_COOKIE);
  const opened = config.configured
    ? await openGoogleData(url.searchParams.get('state') || '', config.sessionSecret)
    : null;
  const returnTo = cleanReturnPath(opened && typeof opened.r === 'string' ? opened.r : '');
  const fail = (code) => googleRedirect(returnWithParam(returnTo, 'google_error', code), [clearState]);

  if (url.searchParams.get('error')) {
    return fail(url.searchParams.get('error') === 'access_denied' ? 'cancelled' : 'failed');
  }
  if (!config.configured) return fail('not_configured');

  const stateOk = Boolean(
    opened &&
      opened.t === 'state' &&
      typeof opened.n === 'string' &&
      typeof opened.e === 'number' &&
      opened.e > Date.now() &&
      cleanClientId(opened.c),
  );
  const nonce = readCookie(request, GOOGLE_STATE_COOKIE);
  if (!stateOk || !nonce || !sameToken(nonce, opened.n)) return fail('failed');
  const code = url.searchParams.get('code') || '';
  if (!code) return fail('failed');

  let tokenResult;
  try {
    tokenResult = await requestGoogleToken(config, {
      code,
      client_id: opened.c,
      client_secret: config.clientSecret,
      redirect_uri: `${url.origin}${GOOGLE_CALLBACK_PATH}`,
      grant_type: 'authorization_code',
    });
  } catch {
    return fail('failed');
  }
  const { response, data } = tokenResult;
  if (!response.ok || !data || typeof data.access_token !== 'string' || data.access_token.length === 0) {
    const errorCode = data && typeof data.error === 'string' ? data.error : '';
    if (
      errorCode === 'invalid_client' ||
      errorCode === 'unauthorized_client' ||
      errorCode === 'redirect_uri_mismatch' ||
      errorCode === 'invalid_grant'
    ) {
      return fail(errorCode === 'invalid_grant' ? 'failed' : 'not_configured');
    }
    return fail('failed');
  }

  const scope = typeof data.scope === 'string' ? data.scope : '';
  if (!scopeHasCalendar(scope)) {
    await revokeGoogleGrant(typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : data.access_token);
    return fail('scope');
  }
  if (typeof data.refresh_token !== 'string' || data.refresh_token.length === 0) {
    await revokeGoogleGrant(data.access_token);
    return fail('no_refresh');
  }

  let email = '';
  try {
    const userResponse = await googleFetchTimed(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${data.access_token}`, Accept: 'application/json' },
    });
    if (userResponse.ok) {
      const info = await userResponse.json();
      if (info && typeof info.email === 'string' && info.email.length > 0) email = info.email;
    }
  } catch {
    email = '';
  }
  if (!email) {
    await revokeGoogleGrant(data.refresh_token);
    return fail('failed');
  }

  const expiresIn = Number(data.expires_in);
  const lifetimeMs = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn * 1000 : 3600 * 1000;
  const nowMs = Date.now();
  const sealedSession = await sealGoogleData(
    {
      t: 'session',
      c: opened.c,
      e: email,
      rt: data.refresh_token,
      at: data.access_token,
      ae: nowMs + lifetimeMs,
      iat: nowMs,
    },
    config.sessionSecret,
  );
  return googleRedirect(returnWithParam(returnTo, 'google', 'connected'), [
    clearState,
    cookieHeader(url, GOOGLE_SESSION_COOKIE, sealedSession, GOOGLE_SESSION_TTL_SECONDS),
  ]);
}

async function handleGoogleStatus(request, url, config) {
  if (request.method !== 'GET') return googleJson({ error: 'This request method is not supported.' }, 405);
  const cookies = [];
  const cookiePresent = readCookie(request, GOOGLE_SESSION_COOKIE) !== '';
  const session = await readGoogleSession(request, config);
  if (!session) {
    if (cookiePresent) cookies.push(clearCookieHeader(url, GOOGLE_SESSION_COOKIE));
    return googleJson({ connected: false, email: null }, 200, cookies);
  }
  return googleJson({ connected: true, email: session.e });
}

async function handleGoogleDisconnect(request, url, config) {
  if (request.method !== 'POST') return googleJson({ error: 'This request method is not supported.' }, 405);
  const session = await readGoogleSession(request, config);
  if (session) await revokeGoogleGrant(session.rt);
  return googleJson({ ok: true }, 200, [
    clearCookieHeader(url, GOOGLE_SESSION_COOKIE),
    clearCookieHeader(url, GOOGLE_STATE_COOKIE),
  ]);
}

async function handleGoogleCalendarProxy(request, url, config) {
  const method = request.method.toUpperCase();
  if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    return googleJson({ error: 'This request method is not supported.' }, 405);
  }
  if (!config.configured) {
    return googleJson(
      { error: 'not_configured', message: 'Google sign-in is not set up for this app yet.' },
      503,
    );
  }
  const cookiePresent = readCookie(request, GOOGLE_SESSION_COOKIE) !== '';
  const session = await readGoogleSession(request, config);
  if (!session) {
    return googleJson(
      { error: 'auth' },
      401,
      cookiePresent ? [clearCookieHeader(url, GOOGLE_SESSION_COOKIE)] : [],
    );
  }

  const rawPath = url.pathname.slice(GOOGLE_CALENDAR_PREFIX.length);
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(rawPath);
  } catch {
    return googleJson({ error: 'bad', message: 'Not found.' }, 404);
  }
  if (
    !rawPath.startsWith('calendars/') ||
    rawPath.length > 1024 ||
    rawPath.includes('//') ||
    rawPath.includes('\\') ||
    decodedPath.includes('\\') ||
    decodedPath.split('/').includes('..')
  ) {
    return googleJson({ error: 'bad', message: 'Not found.' }, 404);
  }
  let target;
  try {
    target = new URL(`${GOOGLE_CALENDAR_API_BASE}${rawPath}`);
  } catch {
    return googleJson({ error: 'bad', message: 'Not found.' }, 404);
  }
  target.search = url.search;

  let bodyText;
  if (method !== 'GET' && method !== 'DELETE') {
    const lengthHeader = request.headers.get('content-length');
    if (lengthHeader && Number(lengthHeader) > MAX_GOOGLE_REQUEST_BYTES) {
      return googleJson({ error: 'bad', message: 'The request is too large.' }, 413);
    }
    bodyText = await request.text();
    if (bodyText.length > MAX_GOOGLE_REQUEST_BYTES) {
      return googleJson({ error: 'bad', message: 'The request is too large.' }, 413);
    }
  }

  const setCookies = [];
  async function send(sessionData, forceRefresh) {
    let working = sessionData;
    const accessValid =
      typeof working.at === 'string' &&
      working.at.length > 0 &&
      typeof working.ae === 'number' &&
      working.ae - GOOGLE_ACCESS_MARGIN_MS > Date.now();
    if (forceRefresh || !accessValid) {
      const refreshed = await refreshGoogleSession(working, config);
      if (!refreshed.ok) return { failure: refreshed.kind };
      working = refreshed.session;
      const sealed = await sealGoogleData(working, config.sessionSecret);
      setCookies.push(cookieHeader(url, GOOGLE_SESSION_COOKIE, sealed, GOOGLE_SESSION_TTL_SECONDS));
    }
    const headers = { Authorization: `Bearer ${working.at}`, Accept: 'application/json' };
    if (bodyText !== undefined) headers['Content-Type'] = 'application/json';
    try {
      const upstream = await googleFetchTimed(
        target.toString(),
        { method, headers, body: bodyText },
        TIMEOUT_MS,
      );
      return { upstream, session: working };
    } catch (error) {
      if (error && error.name === 'AbortError') return { failure: 'timeout' };
      return { failure: 'network' };
    }
  }

  let result = await send(session, false);
  if (result.failure) return googleFailure(result.failure, url, setCookies);
  if (result.upstream.status === 401) {
    // The access token may have ended early or been revoked. Try one refresh.
    try {
      await result.upstream.body?.cancel();
    } catch {
      // The response body is already closed.
    }
    setCookies.length = 0;
    result = await send(result.session, true);
    if (result.failure) return googleFailure(result.failure, url, setCookies);
    if (result.upstream.status === 401) {
      try {
        await result.upstream.body?.cancel();
      } catch {
        // The response body is already closed.
      }
      return googleFailure('auth', url, setCookies);
    }
  }

  const headers = new Headers({
    'Content-Type': result.upstream.headers.get('content-type') ?? 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const cookie of setCookies) headers.append('Set-Cookie', cookie);
  const empty = result.upstream.status === 204 || result.upstream.status === 205;
  const body = empty ? null : await result.upstream.arrayBuffer();
  return new Response(body, { status: result.upstream.status, headers });
}

export async function handleGoogleRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith(GOOGLE_API_PREFIX)) return googleJson({ error: 'Not found.' }, 404);
  const config = googleConfig(env);
  if (path === GOOGLE_START_PATH) return handleGoogleStart(request, url, config);
  if (path === GOOGLE_CALLBACK_PATH) return handleGoogleCallback(request, url, config);
  if (path === GOOGLE_STATUS_PATH) return handleGoogleStatus(request, url, config);
  if (path === GOOGLE_DISCONNECT_PATH) return handleGoogleDisconnect(request, url, config);
  if (path.startsWith(GOOGLE_CALENDAR_PREFIX)) return handleGoogleCalendarProxy(request, url, config);
  return googleJson({ error: 'Not found.' }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === PROXY_PATH) {
      return handleCalendarProxy(request);
    }
    if (url.pathname.startsWith(GOOGLE_API_PREFIX)) {
      return handleGoogleRequest(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
