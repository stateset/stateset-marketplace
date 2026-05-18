import { mkdirSync } from 'fs';
import { readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { MarketplaceApiError } from './api-responses';

const MARKETPLACE_DB_PATH =
  process.env.STATESET_MARKETPLACE_DB_PATH || path.join(process.cwd(), 'data', 'marketplace.db');
const PAYMENT_STORE_PATH = path.join(path.dirname(MARKETPLACE_DB_PATH), 'marketplace-payments.json');

export interface PaymentAuthorization {
  id: string;
  cartId: string;
  orderId?: string;
  sessionId: string;
  email: string;
  amount: number;
  currency: string;
  provider: 'simulated_usdc';
  status: 'authorized' | 'captured' | 'voided';
  createdAt: string;
  capturedAt?: string;
  voidedAt?: string;
}

interface PaymentStore {
  authorizations: PaymentAuthorization[];
}

let paymentQueue: Promise<unknown> = Promise.resolve();

function withPaymentLock<T>(operation: () => Promise<T>): Promise<T> {
  const next = paymentQueue.then(operation, operation);
  paymentQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function readStore(): Promise<PaymentStore> {
  try {
    const raw = await readFile(PAYMENT_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PaymentStore>;
    return {
      authorizations: Array.isArray(parsed.authorizations) ? parsed.authorizations : [],
    };
  } catch {
    return { authorizations: [] };
  }
}

async function writeStore(store: PaymentStore): Promise<void> {
  mkdirSync(path.dirname(PAYMENT_STORE_PATH), { recursive: true });
  const tempPath = `${PAYMENT_STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(store, null, 2)}\n`);
  await rename(tempPath, PAYMENT_STORE_PATH);
}

function paymentId() {
  return `payauth_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function authorizePayment(input: {
  cartId: string;
  sessionId: string;
  email: string;
  amount: number;
  currency: string;
}): Promise<PaymentAuthorization> {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new MarketplaceApiError('Payment amount must be greater than zero', 400);
  }

  return withPaymentLock(async () => {
    const store = await readStore();
    const now = new Date().toISOString();
    for (const authorization of store.authorizations) {
      if (
        authorization.cartId === input.cartId &&
        authorization.sessionId === input.sessionId &&
        authorization.status === 'authorized'
      ) {
        authorization.email = input.email;
        authorization.amount = Math.round(input.amount * 100) / 100;
        authorization.currency = input.currency;
        await writeStore(store);
        return authorization;
      }
    }

    const authorization: PaymentAuthorization = {
      id: paymentId(),
      cartId: input.cartId,
      sessionId: input.sessionId,
      email: input.email,
      amount: Math.round(input.amount * 100) / 100,
      currency: input.currency,
      provider: 'simulated_usdc',
      status: 'authorized',
      createdAt: now,
    };
    store.authorizations.push(authorization);
    await writeStore(store);
    return authorization;
  });
}

export async function capturePayment(authorizationId: string, orderId: string): Promise<PaymentAuthorization> {
  return withPaymentLock(async () => {
    const store = await readStore();
    const authorization = store.authorizations.find((entry) => entry.id === authorizationId);
    if (!authorization || authorization.status !== 'authorized') {
      throw new MarketplaceApiError('Payment authorization is not capturable', 400);
    }

    authorization.orderId = orderId;
    authorization.status = 'captured';
    authorization.capturedAt = new Date().toISOString();
    await writeStore(store);
    return authorization;
  });
}

export async function voidPayment(authorizationId: string): Promise<void> {
  await withPaymentLock(async () => {
    const store = await readStore();
    const authorization = store.authorizations.find((entry) => entry.id === authorizationId);
    if (authorization && authorization.status === 'authorized') {
      authorization.status = 'voided';
      authorization.voidedAt = new Date().toISOString();
      await writeStore(store);
    }
  });
}

export async function getPaymentAuthorizationForOrder(orderId: string): Promise<PaymentAuthorization | null> {
  const store = await readStore();
  return store.authorizations.find((entry) => entry.orderId === orderId) || null;
}
