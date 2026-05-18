import { cookies } from 'next/headers';
import { MarketplaceApiError } from './api-responses';

export const MARKETPLACE_SESSION_COOKIE = 'ss_marketplace_session';
export const MARKETPLACE_CSRF_COOKIE = 'ss_marketplace_csrf';

export interface MarketplaceSession {
  id: string;
  sellerId: string;
  sellerName: string;
}

function isSessionId(value: string | undefined): value is string {
  return Boolean(value && /^[a-zA-Z0-9-]{24,80}$/.test(value));
}

function isCsrfToken(value: string | undefined): value is string {
  return Boolean(value && /^[a-f0-9]{48,96}$/.test(value));
}

function requestHost(request: Request) {
  return request.headers.get('x-forwarded-host') || request.headers.get('host') || '';
}

function assertSameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin) {
    return;
  }

  try {
    if (new URL(origin).host !== requestHost(request)) {
      throw new MarketplaceApiError('Request origin is not allowed', 403);
    }
  } catch (error) {
    if (error instanceof MarketplaceApiError) {
      throw error;
    }
    throw new MarketplaceApiError('Request origin is not allowed', 403);
  }
}

export function getMarketplaceSession(): MarketplaceSession | null {
  const sessionId = cookies().get(MARKETPLACE_SESSION_COOKIE)?.value;
  if (!isSessionId(sessionId)) {
    return null;
  }

  const shortId = sessionId.replaceAll('-', '').slice(0, 10);
  return {
    id: sessionId,
    sellerId: `seller-${shortId}`,
    sellerName: `Marketplace Seller ${shortId.toUpperCase()}`,
  };
}

export function requireMarketplaceSession(): MarketplaceSession {
  const session = getMarketplaceSession();
  if (!session) {
    throw new MarketplaceApiError('Marketplace session is required', 401);
  }
  return session;
}

export function requireMarketplaceMutation(request: Request): MarketplaceSession {
  const session = requireMarketplaceSession();
  assertSameOrigin(request);

  const csrfCookie = cookies().get(MARKETPLACE_CSRF_COOKIE)?.value;
  const csrfHeader = request.headers.get('x-marketplace-csrf') || undefined;
  if (!isCsrfToken(csrfCookie) || csrfCookie !== csrfHeader) {
    throw new MarketplaceApiError('Request verification failed', 403);
  }

  return session;
}
