import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { pwaPlugin } from './sites/pwa.js';
import { handleCalendarProxy, handleGoogleRequest } from './sites/worker.js';

const PROXY_PATH = '/api/calendar-proxy';
const GOOGLE_API_PREFIX = '/api/google/';

interface ProxyRequest {
  url?: string;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { encrypted?: boolean };
}

interface ProxyResponse {
  statusCode: number;
  headersSent: boolean;
  setHeader(name: string, value: string | string[]): void;
  end(body?: Uint8Array | string): void;
}

interface ProxyMiddlewares {
  use(handler: (req: ProxyRequest, res: ProxyResponse, next: () => void) => void): void;
}

interface GoogleEnv {
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_SESSION_SECRET?: string;
}

function firstHeader(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

/**
 * The public host of a dev request. A cloud preview proxy can replace the Host
 * header with an internal IP address, so for those requests the first public
 * hostname that Vite allows is used instead.
 */
function publicHost(req: ProxyRequest, proto: string): string {
  const host = firstHeader(req.headers.host) || 'localhost';
  const forwarded = firstHeader(req.headers['x-forwarded-host']).split(',')[0]?.trim();
  if (forwarded) return forwarded;

  let hostname: string;
  try {
    hostname = new URL(`${proto}://${host}`).hostname.toLowerCase();
  } catch {
    return host;
  }
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname === '[::1]') {
    return host;
  }
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) || hostname.includes(':');
  if (!isIp) return host;

  const allowed = (process.env.__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return (
    allowed.find(
      (item) =>
        item !== 'localhost' &&
        !/^\d{1,3}(\.\d{1,3}){3}$/.test(item) &&
        /^[A-Za-z0-9.-]+(:\d+)?$/.test(item),
    ) ?? host
  );
}

function attachApiRoutes(middlewares: ProxyMiddlewares, googleEnv: GoogleEnv): void {
  middlewares.use((req, res, next) => {
    const rawUrl = req.url ?? '';
    const pathname = rawUrl.split('?')[0];
    const isCalendarProxy = pathname === PROXY_PATH;
    const isGoogleApi = pathname.startsWith(GOOGLE_API_PREFIX);
    if (!isCalendarProxy && !isGoogleApi) {
      next();
      return;
    }

    void (async () => {
      try {
        const method = req.method ?? 'GET';
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) {
          if (typeof value === 'string') headers.set(key, value);
          else if (Array.isArray(value)) headers.set(key, value.join(', '));
        }

        let body: string | undefined;
        if (method !== 'GET' && method !== 'HEAD') {
          const decoder = new TextDecoder();
          let text = '';
          for await (const chunk of req as unknown as AsyncIterable<Uint8Array | string>) {
            text += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
          }
          text += decoder.decode();
          body = text;
        }

        // Behind a proxy the public address uses https even when the local server uses http.
        const forwardedProto = firstHeader(req.headers['x-forwarded-proto']).split(',')[0].trim();
        const socketProto = req.socket?.encrypted ? 'https' : 'http';
        const proto = forwardedProto === 'https' || forwardedProto === 'http' ? forwardedProto : socketProto;
        const host = publicHost(req, proto);
        const request = new Request(`${proto}://${host}${rawUrl}`, {
          method,
          headers,
          ...(body !== undefined ? { body } : {}),
        });
        const response = isCalendarProxy
          ? await handleCalendarProxy(request)
          : await handleGoogleRequest(request, googleEnv);

        res.statusCode = response.status;
        response.headers.forEach((value, key) => {
          if (key !== 'set-cookie') res.setHeader(key, value);
        });
        const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
        if (cookies.length > 0) res.setHeader('Set-Cookie', cookies);
        const buffer = await response.arrayBuffer();
        res.end(buffer.byteLength > 0 ? new Uint8Array(buffer) : undefined);
      } catch {
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          if (isCalendarProxy) res.setHeader('X-Calendar-Proxy', '1');
        }
        res.end(
          JSON.stringify({
            error: isCalendarProxy ? 'The calendar service could not load this link.' : 'server',
          }),
        );
      }
    })();
  });
}

function googleEnvFor(mode: string, root: string): GoogleEnv {
  const all = loadEnv(mode, root, '');
  return {
    GOOGLE_CLIENT_SECRET: all.GOOGLE_CLIENT_SECRET ?? '',
    GOOGLE_SESSION_SECRET: all.GOOGLE_SESSION_SECRET ?? '',
  };
}

function calendarProxyPlugin(): Plugin {
  return {
    name: 'whether-calendar-proxy',
    configureServer(server) {
      attachApiRoutes(
        server.middlewares as unknown as ProxyMiddlewares,
        googleEnvFor(server.config.mode, server.config.root),
      );
    },
    configurePreviewServer(server) {
      attachApiRoutes(
        server.middlewares as unknown as ProxyMiddlewares,
        googleEnvFor(server.config.mode, server.config.root),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), calendarProxyPlugin(), pwaPlugin()],
});
