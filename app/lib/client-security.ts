export function getMarketplaceCsrfToken(): string {
  if (typeof document === 'undefined') {
    return '';
  }

  const cookie = document.cookie
    .split('; ')
    .find((entry) => entry.startsWith('ss_marketplace_csrf='));
  return cookie ? decodeURIComponent(cookie.split('=').slice(1).join('=')) : '';
}

export function marketplaceJsonHeaders(): HeadersInit {
  return {
    'Content-Type': 'application/json',
    'x-marketplace-csrf': getMarketplaceCsrfToken(),
  };
}
