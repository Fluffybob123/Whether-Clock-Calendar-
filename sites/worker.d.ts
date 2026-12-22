/** Types for the Worker module so the Vite config can call its route handlers. */

export function handleCalendarProxy(request: Request): Promise<Response>;

export function handleGoogleRequest(
  request: Request,
  env?: { GOOGLE_CLIENT_SECRET?: string; GOOGLE_SESSION_SECRET?: string },
): Promise<Response>;

declare const worker: {
  fetch(
    request: Request,
    env: { ASSETS: { fetch(request: Request): Promise<Response> } },
  ): Promise<Response>;
};

export default worker;
