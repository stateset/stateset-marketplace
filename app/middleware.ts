import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'ss_marketplace_session';
const CSRF_COOKIE = 'ss_marketplace_csrf';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 180;

function isSessionId(value: string | undefined): value is string {
  return Boolean(value && /^[a-zA-Z0-9-]{24,80}$/.test(value));
}

function appendCookieHeader(current: string | null, name: string, value: string) {
  const nextCookie = `${name}=${value}`;
  return current ? `${current}; ${nextCookie}` : nextCookie;
}

function isCsrfToken(value: string | undefined): value is string {
  return Boolean(value && /^[a-f0-9]{48,96}$/.test(value));
}

function makeCsrfToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function middleware(request: NextRequest) {
  const existing = request.cookies.get(SESSION_COOKIE)?.value;
  const existingCsrf = request.cookies.get(CSRF_COOKIE)?.value;
  const sessionId = isSessionId(existing) ? existing : crypto.randomUUID();
  const csrfToken = isCsrfToken(existingCsrf) ? existingCsrf : makeCsrfToken();
  const hasValidSession = sessionId === existing;
  const hasValidCsrf = csrfToken === existingCsrf;

  const requestHeaders = new Headers(request.headers);
  let nextCookieHeader = request.headers.get('cookie');
  if (!hasValidSession) {
    nextCookieHeader = appendCookieHeader(nextCookieHeader, SESSION_COOKIE, sessionId);
  }
  if (!hasValidCsrf) {
    nextCookieHeader = appendCookieHeader(nextCookieHeader, CSRF_COOKIE, csrfToken);
  }
  if (nextCookieHeader) {
    requestHeaders.set('cookie', nextCookieHeader);
  }

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  const secureCookie =
    request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

  response.cookies.set({
    name: SESSION_COOKIE,
    value: sessionId,
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookie,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  response.cookies.set({
    name: CSRF_COOKIE,
    value: csrfToken,
    httpOnly: false,
    sameSite: 'strict',
    secure: secureCookie,
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
