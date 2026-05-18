import { mkdirSync } from 'fs';
import { readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { MarketplaceApiError } from './api-responses';

const MARKETPLACE_DB_PATH =
  process.env.STATESET_MARKETPLACE_DB_PATH || path.join(process.cwd(), 'data', 'marketplace.db');
const OWNERSHIP_STORE_PATH = path.join(path.dirname(MARKETPLACE_DB_PATH), 'marketplace-ownership.json');

export type CartMode = 'standard' | 'buy_now';

interface CartOwnership {
  cartId: string;
  sessionId: string;
  mode: CartMode;
  status: 'active' | 'checked_out' | 'abandoned';
  createdAt: string;
  updatedAt: string;
}

interface OrderOwnership {
  orderId: string;
  orderNumber?: string;
  cartId: string;
  sessionId: string;
  email: string;
  createdAt: string;
}

interface ListingOwnership {
  sku: string;
  productId?: string;
  sellerId: string;
  sessionId: string;
  createdAt: string;
}

interface OwnershipStore {
  carts: CartOwnership[];
  orders: OrderOwnership[];
  listings: ListingOwnership[];
}

const emptyStore = (): OwnershipStore => ({
  carts: [],
  orders: [],
  listings: [],
});

let storeQueue: Promise<unknown> = Promise.resolve();

function withStoreLock<T>(operation: () => Promise<T>): Promise<T> {
  const next = storeQueue.then(operation, operation);
  storeQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

async function readStore(): Promise<OwnershipStore> {
  try {
    const raw = await readFile(OWNERSHIP_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<OwnershipStore>;
    return {
      carts: Array.isArray(parsed.carts) ? parsed.carts : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      listings: Array.isArray(parsed.listings) ? parsed.listings : [],
    };
  } catch {
    return emptyStore();
  }
}

async function writeStore(store: OwnershipStore): Promise<void> {
  mkdirSync(path.dirname(OWNERSHIP_STORE_PATH), { recursive: true });
  const tempPath = `${OWNERSHIP_STORE_PATH}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(store, null, 2)}\n`);
  await rename(tempPath, OWNERSHIP_STORE_PATH);
}

async function updateStore<T>(updater: (store: OwnershipStore) => T | Promise<T>): Promise<T> {
  return withStoreLock(async () => {
    const store = await readStore();
    const result = await updater(store);
    await writeStore(store);
    return result;
  });
}

export async function getActiveCartId(sessionId: string, mode: CartMode = 'standard'): Promise<string | null> {
  const store = await readStore();
  const active = store.carts
    .filter((cart) => cart.sessionId === sessionId && cart.mode === mode && cart.status === 'active')
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
  return active?.cartId || null;
}

export async function claimCart(input: {
  cartId: string;
  sessionId: string;
  mode?: CartMode;
}): Promise<void> {
  await updateStore((store) => {
    const now = new Date().toISOString();
    const mode = input.mode || 'standard';

    for (const cart of store.carts) {
      if (cart.sessionId === input.sessionId && cart.mode === mode && cart.status === 'active' && cart.cartId !== input.cartId) {
        cart.status = 'abandoned';
        cart.updatedAt = now;
      }
    }

    const existing = store.carts.find((cart) => cart.cartId === input.cartId);
    if (existing) {
      if (existing.sessionId !== input.sessionId) {
        throw new MarketplaceApiError('Cart belongs to another marketplace session', 403);
      }
      existing.mode = mode;
      existing.status = 'active';
      existing.updatedAt = now;
      return;
    }

    store.carts.push({
      cartId: input.cartId,
      sessionId: input.sessionId,
      mode,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
  });
}

export async function assertCartOwner(cartId: string, sessionId: string): Promise<void> {
  const store = await readStore();
  const owner = store.carts.find((cart) => cart.cartId === cartId);
  if (!owner || owner.sessionId !== sessionId || owner.status !== 'active') {
    throw new MarketplaceApiError('Cart is not available for this marketplace session', 403);
  }
}

export async function markCartCheckedOut(cartId: string, sessionId: string): Promise<void> {
  await updateStore((store) => {
    const now = new Date().toISOString();
    const owner = store.carts.find((cart) => cart.cartId === cartId && cart.sessionId === sessionId);
    if (owner) {
      owner.status = 'checked_out';
      owner.updatedAt = now;
    }
  });
}

export async function abandonCart(cartId: string, sessionId: string): Promise<void> {
  await updateStore((store) => {
    const now = new Date().toISOString();
    const owner = store.carts.find((cart) => cart.cartId === cartId && cart.sessionId === sessionId);
    if (owner) {
      owner.status = 'abandoned';
      owner.updatedAt = now;
    }
  });
}

export async function recordOrderOwnership(input: {
  orderId: string;
  orderNumber?: string;
  cartId: string;
  sessionId: string;
  email: string;
}): Promise<void> {
  await updateStore((store) => {
    const now = new Date().toISOString();
    const existing = store.orders.find((order) => order.orderId === input.orderId);
    if (existing) {
      existing.orderNumber = input.orderNumber || existing.orderNumber;
      existing.email = input.email;
      return;
    }

    store.orders.push({
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      cartId: input.cartId,
      sessionId: input.sessionId,
      email: input.email,
      createdAt: now,
    });
  });
}

export async function getSessionOrderKeys(sessionId: string): Promise<Set<string>> {
  const store = await readStore();
  const keys = new Set<string>();
  for (const order of store.orders) {
    if (order.sessionId === sessionId) {
      keys.add(order.orderId);
      if (order.orderNumber) {
        keys.add(order.orderNumber);
      }
    }
  }
  return keys;
}

export async function isOrderOwnedBySession(orderIdOrNumber: string, sessionId: string): Promise<boolean> {
  const keys = await getSessionOrderKeys(sessionId);
  return keys.has(orderIdOrNumber);
}

export async function recordListingOwnership(input: {
  sku: string;
  productId?: string;
  sellerId: string;
  sessionId: string;
}): Promise<void> {
  await updateStore((store) => {
    const now = new Date().toISOString();
    const sku = input.sku.toUpperCase();
    const existing = store.listings.find((listing) => listing.sku === sku);
    if (existing) {
      existing.productId = input.productId || existing.productId;
      existing.sellerId = input.sellerId;
      existing.sessionId = input.sessionId;
      return;
    }

    store.listings.push({
      sku,
      productId: input.productId,
      sellerId: input.sellerId,
      sessionId: input.sessionId,
      createdAt: now,
    });
  });
}

export async function getSellerListingSkus(sellerId: string): Promise<Set<string>> {
  const store = await readStore();
  return new Set(store.listings.filter((listing) => listing.sellerId === sellerId).map((listing) => listing.sku));
}

export async function assertSellerSkuOwner(sku: string, sellerId: string): Promise<void> {
  const store = await readStore();
  const owner = store.listings.find((listing) => listing.sku === sku.toUpperCase());
  if (!owner || owner.sellerId !== sellerId) {
    throw new MarketplaceApiError('SKU is not owned by this seller session', 403);
  }
}
