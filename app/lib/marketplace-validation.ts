import { MarketplaceApiError } from './api-responses';

export function requiredString(value: unknown, field: string, maxLength = 200): string {
  if (typeof value !== 'string') {
    throw new MarketplaceApiError(`${field} is required`, 400);
  }

  const cleaned = value.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    throw new MarketplaceApiError(`${field} is required`, 400);
  }

  return cleaned.slice(0, maxLength);
}

export function optionalString(value: unknown, maxLength = 1000): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const cleaned = value.trim().replace(/\s+/g, ' ');
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}

export function requiredSku(value: unknown): string {
  const sku = requiredString(value, 'sku', 64).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._-]{2,63}$/.test(sku)) {
    throw new MarketplaceApiError('sku must be 3-64 characters using letters, numbers, dashes, underscores, or dots', 400);
  }
  return sku;
}

export function requiredEmail(value: unknown): string {
  const email = requiredString(value, 'email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new MarketplaceApiError('email must be a valid address', 400);
  }
  return email;
}

export function requiredPrice(value: unknown, field = 'price'): number {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new MarketplaceApiError(`${field} must be greater than zero`, 400);
  }
  return Math.round(amount * 100) / 100;
}

export function requiredInteger(value: unknown, field: string, min: number, max: number): number {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) {
    throw new MarketplaceApiError(`${field} must be a number`, 400);
  }

  const integer = Math.floor(numberValue);
  if (integer < min || integer > max) {
    throw new MarketplaceApiError(`${field} must be between ${min} and ${max}`, 400);
  }

  return integer;
}

export function requiredRating(value: unknown): number {
  return requiredInteger(value, 'rating', 1, 5);
}

export function requiredStateCode(value: unknown): string {
  const state = requiredString(value, 'state', 24).toUpperCase();
  if (!/^[A-Z]{2,24}$/.test(state)) {
    throw new MarketplaceApiError('state must use letters only', 400);
  }
  return state;
}

export function requiredPostalCode(value: unknown): string {
  const postalCode = requiredString(value, 'postalCode', 16).toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9 -]{2,15}$/.test(postalCode)) {
    throw new MarketplaceApiError('postalCode is invalid', 400);
  }
  return postalCode;
}
