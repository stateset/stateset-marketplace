import { mkdirSync } from 'fs';
import { readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { Commerce as StateSetCommerce } from '@stateset/embedded';
import {
  type MarketplaceProduct,
  seedProducts,
  slugify,
  getCategoryName,
} from './marketplace-data';
import {
  assertSellerSkuOwner,
  getSellerListingSkus,
  getSessionOrderKeys,
  recordListingOwnership,
} from './marketplace-ownership';
import { MarketplaceApiError } from './api-responses';

export interface CatalogFilters {
  q?: string;
  category?: string;
  minRating?: number;
  sort?: 'featured' | 'price-asc' | 'price-desc' | 'rating' | 'newest';
}

export interface MarketplaceCartItem {
  id: string;
  productId?: string;
  sku: string;
  name: string;
  imageUrl?: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface MarketplaceCart {
  id: string;
  cartNumber?: string;
  status: string;
  currency: string;
  subtotal: number;
  taxAmount: number;
  shippingAmount: number;
  discountAmount: number;
  grandTotal: number;
  itemCount: number;
  items: MarketplaceCartItem[];
}

export interface CheckoutInput {
  cartId: string;
  email: string;
  fullName: string;
  line1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface MarketplaceOrderItem {
  id: string;
  productId?: string;
  productSlug?: string;
  sku: string;
  name: string;
  imageUrl?: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface MarketplaceOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  status: string;
  totalAmount: number;
  currency: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  trackingNumber?: string;
  items: MarketplaceOrderItem[];
  createdAt: string;
  updatedAt: string;
}

export interface MarketplaceReturn {
  id: string;
  orderId: string;
  status: string;
  reason: string;
  createdAt: string;
}

export type SellerFulfillmentAction = 'confirm' | 'process' | 'ship' | 'deliver' | 'cancel';

const MARKETPLACE_DB_PATH =
  process.env.STATESET_MARKETPLACE_DB_PATH || path.join(process.cwd(), 'data', 'marketplace.db');
const SELLER_LISTINGS_PATH = path.join(path.dirname(MARKETPLACE_DB_PATH), 'seller-listings.json');

let commerce: any | null = null;
let seedPromise: Promise<void> | null = null;
let sellerListingsQueue: Promise<unknown> = Promise.resolve();

function getCommerce() {
  if (!commerce) {
    mkdirSync(path.dirname(MARKETPLACE_DB_PATH), { recursive: true });
    commerce = new StateSetCommerce(MARKETPLACE_DB_PATH);
  }

  return commerce;
}

async function ensureSeeded(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    const engine = getCommerce();
    const productCount = await engine.products.count();
    if (productCount > 0) {
      return;
    }

    for (const product of seedProducts) {
      const created = await engine.products.create({
        name: product.title,
        description: product.description,
        variants: [
          {
            sku: product.sku,
            name: product.shortTitle,
            price: product.price,
            compareAtPrice: product.listPrice,
          },
        ],
      });

      try {
        await engine.inventory.createItem({
          sku: product.sku,
          name: product.shortTitle,
          description: product.description,
          initialQuantity: product.stock,
          reorderPoint: Math.max(3, Math.floor(product.stock * 0.2)),
        });
      } catch {
        // Inventory is helpful for operations, but catalog rendering should not fail if a SKU already exists.
      }

      product.id = created.id || product.id;
      product.slug = created.slug || product.slug;
    }
  })();

  return seedPromise;
}

function matchesProduct(product: MarketplaceProduct, filters: CatalogFilters): boolean {
  const q = filters.q?.trim().toLowerCase();
  if (q) {
    const searchable = [
      product.title,
      product.shortTitle,
      product.description,
      product.seller,
      product.categoryName,
      product.sku,
      ...product.badges,
      ...product.bullets,
    ]
      .join(' ')
      .toLowerCase();

    if (!searchable.includes(q)) {
      return false;
    }
  }

  if (filters.category && filters.category !== 'all' && product.category !== filters.category) {
    return false;
  }

  if (filters.minRating && product.rating < filters.minRating) {
    return false;
  }

  return true;
}

function sortProducts(products: MarketplaceProduct[], sort: CatalogFilters['sort']): MarketplaceProduct[] {
  const list = [...products];
  switch (sort) {
    case 'price-asc':
      return list.sort((a, b) => a.price - b.price);
    case 'price-desc':
      return list.sort((a, b) => b.price - a.price);
    case 'rating':
      return list.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews);
    case 'newest':
      return list.reverse();
    default:
      return list.sort((a, b) => Number(b.badges.includes('Agent verified')) - Number(a.badges.includes('Agent verified')));
  }
}

async function mapSeedProductsFromICommerce(): Promise<MarketplaceProduct[]> {
  await ensureSeeded();
  const engine = getCommerce();
  const rawProducts = await engine.products.list();
  const bySlug = new Map<string, any>(rawProducts.map((product: any) => [product.slug, product]));

  return Promise.all(
    seedProducts.map(async (seed) => {
      const raw = bySlug.get(seed.slug) || bySlug.get(slugify(seed.title));
      let price = seed.price;
      let listPrice = seed.listPrice;
      let stock = seed.stock;

      try {
        const variant = await engine.products.getVariantBySku(seed.sku);
        price = variant?.price ?? price;
        listPrice = variant?.compareAtPrice ?? listPrice;
      } catch {}

      try {
        const stockLevel = await engine.inventory.getStock(seed.sku);
        stock = stockLevel?.totalAvailable ?? stock;
      } catch {}

      return {
        ...seed,
        id: raw?.id || seed.id,
        slug: raw?.slug || seed.slug,
        title: raw?.name || seed.title,
        description: raw?.description || seed.description,
        price,
        listPrice,
        stock,
      };
    }),
  );
}

async function readSellerListings(): Promise<MarketplaceProduct[]> {
  try {
    const raw = await readFile(SELLER_LISTINGS_PATH, 'utf8');
    const parsed = JSON.parse(raw) as MarketplaceProduct[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function mapSellerProductsFromICommerce(): Promise<MarketplaceProduct[]> {
  await ensureSeeded();
  const engine = getCommerce();
  const sellerProducts = await readSellerListings();

  return Promise.all(
    sellerProducts.map(async (product) => {
      let price = product.price;
      let stock = product.stock;

      try {
        const variant = await engine.products.getVariantBySku(product.sku);
        price = variant?.price ?? price;
      } catch {}

      try {
        const stockLevel = await engine.inventory.getStock(product.sku);
        stock = stockLevel?.totalAvailable ?? stock;
      } catch {}

      return {
        ...product,
        price,
        stock,
      };
    }),
  );
}

async function writeSellerListings(products: MarketplaceProduct[]): Promise<void> {
  mkdirSync(path.dirname(SELLER_LISTINGS_PATH), { recursive: true });
  const tempPath = `${SELLER_LISTINGS_PATH}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(products, null, 2)}\n`);
  await rename(tempPath, SELLER_LISTINGS_PATH);
}

function withSellerListingsLock<T>(operation: () => Promise<T>): Promise<T> {
  const next = sellerListingsQueue.then(operation, operation);
  sellerListingsQueue = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

export async function getMarketplaceProducts(filters: CatalogFilters = {}): Promise<MarketplaceProduct[]> {
  const [seededProducts, sellerProducts] = await Promise.all([
    mapSeedProductsFromICommerce(),
    mapSellerProductsFromICommerce(),
  ]);
  const products = [...seededProducts, ...sellerProducts];
  return sortProducts(products.filter((product) => matchesProduct(product, filters)), filters.sort);
}

export async function getMarketplaceProduct(slug: string): Promise<MarketplaceProduct | null> {
  const products = await getMarketplaceProducts();
  return products.find((product) => product.slug === slug || product.id === slug) || null;
}

export async function getMarketplaceOrders(): Promise<MarketplaceOrder[]> {
  await ensureSeeded();
  const engine = getCommerce();
  const [orders, products] = await Promise.all([
    engine.orders.list(),
    getMarketplaceProducts(),
  ]);
  const productBySku = new Map(products.map((product) => [product.sku, product]));

  return orders
    .map((order: any) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      status: order.status,
      totalAmount: order.totalAmount,
      currency: order.currency || 'USD',
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      trackingNumber: order.trackingNumber,
      items: (order.items || []).map((item: any) => {
        const product = productBySku.get(item.sku);
        return {
          id: item.id,
          productId: item.productId,
          productSlug: product?.slug,
          sku: item.sku,
          name: item.name,
          imageUrl: product?.imageUrl,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total ?? item.totalPrice ?? item.unitPrice * item.quantity,
        };
      }),
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    }))
    .sort((a: MarketplaceOrder, b: MarketplaceOrder) => {
      return Date.parse(b.createdAt || b.updatedAt) - Date.parse(a.createdAt || a.updatedAt);
    });
}

export async function getMarketplaceOrder(orderId: string): Promise<MarketplaceOrder | null> {
  const orders = await getMarketplaceOrders();
  return orders.find((order) => order.id === orderId || order.orderNumber === orderId) || null;
}

export async function getMarketplaceOrdersForSession(sessionId: string): Promise<MarketplaceOrder[]> {
  const [orders, ownedKeys] = await Promise.all([
    getMarketplaceOrders(),
    getSessionOrderKeys(sessionId),
  ]);
  return orders.filter((order) => ownedKeys.has(order.id) || ownedKeys.has(order.orderNumber));
}

export async function getMarketplaceOrderForSession(
  orderId: string,
  sessionId: string,
): Promise<MarketplaceOrder | null> {
  const orders = await getMarketplaceOrdersForSession(sessionId);
  return orders.find((order) => order.id === orderId || order.orderNumber === orderId) || null;
}

export async function getBuyerOperationsSummary(sessionId: string) {
  const orders = await getMarketplaceOrdersForSession(sessionId);
  const totalRevenue = orders.reduce((sum, order) => sum + order.totalAmount, 0);
  const openOrders = orders.filter((order) => !['delivered', 'cancelled', 'refunded'].includes(order.status)).length;

  return {
    orders,
    totalRevenue,
    openOrders,
  };
}

export async function getMarketplaceOperationsSummary() {
  const [products, orders] = await Promise.all([
    getMarketplaceProducts(),
    getMarketplaceOrders(),
  ]);
  const totalRevenue = orders.reduce((sum, order) => sum + order.totalAmount, 0);
  const openOrders = orders.filter((order) => !['delivered', 'cancelled', 'refunded'].includes(order.status)).length;
  const lowStockProducts = products.filter((product) => product.stock > 0 && product.stock <= 10).length;

  return {
    products,
    orders,
    totalRevenue,
    openOrders,
    lowStockProducts,
    totalInventory: products.reduce((sum, product) => sum + product.stock, 0),
  };
}

export async function getSellerMarketplaceProducts(sellerId: string): Promise<MarketplaceProduct[]> {
  const [products, sellerSkus] = await Promise.all([
    getMarketplaceProducts(),
    getSellerListingSkus(sellerId),
  ]);
  return products.filter((product) => sellerSkus.has(product.sku) || product.sellerAgent === sellerId);
}

export async function getSellerOperationsSummary(sellerId: string) {
  const [products, orders] = await Promise.all([
    getSellerMarketplaceProducts(sellerId),
    getMarketplaceOrders(),
  ]);
  const sellerSkus = new Set(products.map((product) => product.sku));
  const sellerOrders = orders
    .map((order) => ({
      ...order,
      items: order.items.filter((item) => sellerSkus.has(item.sku)),
    }))
    .filter((order) => order.items.length > 0);

  return {
    products,
    orders: sellerOrders,
    totalRevenue: sellerOrders.reduce(
      (sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + item.total, 0),
      0,
    ),
    openOrders: sellerOrders.filter((order) => !['delivered', 'cancelled', 'refunded'].includes(order.status)).length,
    lowStockProducts: products.filter((product) => product.stock > 0 && product.stock <= 10).length,
    totalInventory: products.reduce((sum, product) => sum + product.stock, 0),
  };
}

export async function getSellerOrderForSeller(
  sellerId: string,
  orderId: string,
): Promise<MarketplaceOrder | null> {
  const [order, sellerProducts] = await Promise.all([
    getMarketplaceOrder(orderId),
    getSellerMarketplaceProducts(sellerId),
  ]);
  if (!order) {
    return null;
  }

  const sellerSkus = new Set(sellerProducts.map((product) => product.sku));
  if (!order.items.some((item) => sellerSkus.has(item.sku))) {
    return null;
  }

  return order;
}

export async function updateSellerOrderFulfillment(input: {
  sellerId: string;
  orderId: string;
  action: SellerFulfillmentAction;
  trackingNumber?: string;
}): Promise<MarketplaceOrder> {
  await ensureSeeded();
  const order = await getSellerOrderForSeller(input.sellerId, input.orderId);
  if (!order) {
    throw new MarketplaceApiError('Order was not found for this seller session', 404);
  }

  const engine = getCommerce();
  switch (input.action) {
    case 'confirm':
      await engine.orders.updateStatus(order.id, 'confirmed');
      break;
    case 'process':
      await engine.orders.updateStatus(order.id, 'processing');
      break;
    case 'ship':
      await engine.orders.ship(order.id, input.trackingNumber || undefined);
      break;
    case 'deliver':
      await engine.orders.updateStatus(order.id, 'delivered');
      break;
    case 'cancel':
      await engine.orders.cancel(order.id);
      break;
    default:
      throw new MarketplaceApiError('Unsupported fulfillment action', 400);
  }

  const updated = await getSellerOrderForSeller(input.sellerId, order.id);
  if (!updated) {
    throw new MarketplaceApiError('Updated order could not be read', 500);
  }
  return updated;
}

export async function getMarketplaceReturns(): Promise<MarketplaceReturn[]> {
  await ensureSeeded();
  const engine = getCommerce();
  const returns = await engine.returns.list();
  return returns
    .map((entry: any) => ({
      id: entry.id,
      orderId: entry.orderId,
      status: entry.status,
      reason: entry.reason,
      createdAt: entry.createdAt,
    }))
    .sort((a: MarketplaceReturn, b: MarketplaceReturn) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export async function getMarketplaceReturnsForSession(sessionId: string): Promise<MarketplaceReturn[]> {
  const [returns, orders] = await Promise.all([
    getMarketplaceReturns(),
    getMarketplaceOrdersForSession(sessionId),
  ]);
  const orderIds = new Set(orders.flatMap((order) => [order.id, order.orderNumber]));
  return returns.filter((entry) => orderIds.has(entry.orderId));
}

export async function createReturnRequest(input: {
  orderId: string;
  orderItemId: string;
  quantity: number;
  reason: string;
  reasonDetails?: string;
}): Promise<MarketplaceReturn> {
  await ensureSeeded();
  const engine = getCommerce();
  const created = await engine.returns.create({
    orderId: input.orderId,
    reason: input.reason,
    reasonDetails: input.reasonDetails,
    items: [
      {
        orderItemId: input.orderItemId,
        quantity: Math.max(1, input.quantity),
      },
    ],
  });

  return {
    id: created.id,
    orderId: created.orderId,
    status: created.status,
    reason: created.reason,
    createdAt: created.createdAt,
  };
}

export async function adjustInventory(input: {
  sku: string;
  quantity: number;
  reason?: string;
  sellerId?: string;
}) {
  await ensureSeeded();
  if (input.sellerId) {
    await assertSellerSkuOwner(input.sku, input.sellerId);
  }

  const engine = getCommerce();
  await engine.inventory.adjust(input.sku, input.quantity, input.reason || 'seller adjustment');

  const stockLevel = await engine.inventory.getStock(input.sku);
  const sellerProducts = await readSellerListings();
  const existing = sellerProducts.find((product) => product.sku === input.sku);
  if (existing) {
    await writeSellerListings(
      sellerProducts.map((product) =>
        product.sku === input.sku
          ? { ...product, stock: stockLevel?.totalAvailable ?? Math.max(0, product.stock + input.quantity) }
          : product,
      ),
    );
  }

  return stockLevel;
}

function normalizeCart(cart: any, items: any[] = []): MarketplaceCart {
  return {
    id: cart.id,
    cartNumber: cart.cartNumber,
    status: cart.status || 'active',
    currency: cart.currency || 'USD',
    subtotal: cart.subtotal || 0,
    taxAmount: cart.taxAmount || 0,
    shippingAmount: cart.shippingAmount || 0,
    discountAmount: cart.discountAmount || 0,
    grandTotal: cart.grandTotal || 0,
    itemCount: cart.itemCount || items.reduce((sum, item) => sum + item.quantity, 0),
    items: items.map((item) => ({
      id: item.id,
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      imageUrl: item.imageUrl,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      total: item.total ?? item.unitPrice * item.quantity,
    })),
  };
}

export async function getCart(cartId: string): Promise<MarketplaceCart | null> {
  await ensureSeeded();
  const engine = getCommerce();
  const cart = await engine.carts.get(cartId);
  if (!cart) {
    return null;
  }

  const items = await engine.carts.getItems(cartId);
  return normalizeCart(cart, items);
}

async function resolveCartProduct(input: { productId?: string; sku?: string }): Promise<MarketplaceProduct> {
  const products = await getMarketplaceProducts();
  const product = products.find(
    (item) => item.id === input.productId || item.slug === input.productId || item.sku === input.sku,
  );

  if (!product) {
    throw new MarketplaceApiError('Product is no longer available', 400);
  }

  if (product.stock <= 0) {
    throw new MarketplaceApiError('Product is out of stock', 409);
  }

  return product;
}

async function assertCartHasCurrentPrices(cartId: string): Promise<void> {
  const cart = await getCart(cartId);
  if (!cart || cart.items.length === 0) {
    throw new MarketplaceApiError('Cart is empty', 400);
  }

  const products = await getMarketplaceProducts();
  const productBySku = new Map(products.map((product) => [product.sku, product]));
  for (const item of cart.items) {
    const product = productBySku.get(item.sku);
    if (!product) {
      throw new MarketplaceApiError(`${item.name} is no longer available`, 409);
    }

    if (Math.round(product.price * 100) !== Math.round(item.unitPrice * 100)) {
      throw new MarketplaceApiError(`${item.name} price changed. Refresh the cart before checkout.`, 409);
    }
  }
}

export async function addCartItem(input: {
  cartId?: string | null;
  productId?: string;
  sku?: string;
  quantity?: number;
}): Promise<MarketplaceCart> {
  await ensureSeeded();
  const engine = getCommerce();
  const product = await resolveCartProduct(input);
  const quantity = Math.min(Math.max(1, Math.floor(input.quantity || 1)), product.stock);
  const cart = input.cartId
    ? await engine.carts.get(input.cartId)
    : await engine.carts.create({ currency: 'USD', expiresInMinutes: 60 * 24 * 14 });
  const activeCart = cart || (await engine.carts.create({ currency: 'USD', expiresInMinutes: 60 * 24 * 14 }));

  await engine.carts.addItem(activeCart.id, {
    productId: product.id,
    sku: product.sku,
    name: product.title,
    imageUrl: product.imageUrl,
    quantity,
    unitPrice: product.price,
    requiresShipping: true,
  });

  const refreshed = await engine.carts.recalculate(activeCart.id);
  const items = await engine.carts.getItems(activeCart.id);
  return normalizeCart(refreshed, items);
}

export async function updateCartItem(cartId: string, itemId: string, quantity: number): Promise<MarketplaceCart> {
  await ensureSeeded();
  const engine = getCommerce();
  const nextQuantity = Math.floor(quantity);
  if (!Number.isFinite(nextQuantity) || nextQuantity <= 0) {
    await engine.carts.removeItem(itemId);
  } else {
    await engine.carts.updateItem(itemId, { quantity: Math.min(nextQuantity, 99) });
  }

  const refreshed = await engine.carts.recalculate(cartId);
  const items = await engine.carts.getItems(cartId);
  return normalizeCart(refreshed, items);
}

export async function removeCartItem(cartId: string, itemId: string): Promise<MarketplaceCart> {
  await ensureSeeded();
  const engine = getCommerce();
  await engine.carts.removeItem(itemId);
  const refreshed = await engine.carts.recalculate(cartId);
  const items = await engine.carts.getItems(cartId);
  return normalizeCart(refreshed, items);
}

export async function checkoutCart(input: CheckoutInput) {
  await ensureSeeded();
  const engine = getCommerce();
  const [firstName, ...rest] = input.fullName.trim().split(/\s+/);
  const lastName = rest.join(' ') || 'Buyer';

  await assertCartHasCurrentPrices(input.cartId);

  await engine.carts.update(input.cartId, {
    customerEmail: input.email,
    customerName: input.fullName,
  });
  await engine.carts.setShipping(input.cartId, {
    shippingAddress: {
      firstName: firstName || 'Marketplace',
      lastName,
      line1: input.line1,
      city: input.city,
      state: input.state,
      postalCode: input.postalCode,
      country: input.country || 'US',
      email: input.email,
    },
    shippingMethod: 'standard',
    shippingCarrier: 'StateSet Fulfillment',
    shippingAmount: 0,
  });
  await engine.carts.setPayment(input.cartId, {
    paymentMethod: 'simulated_usdc',
    paymentToken: `demo-${Date.now()}`,
  });
  await engine.carts.markReadyForPayment(input.cartId);

  return engine.carts.complete(input.cartId);
}

export async function createSellerListing(input: {
  title: string;
  sku: string;
  price: number;
  description?: string;
  sellerId: string;
  sellerName: string;
  sessionId: string;
}) {
  await ensureSeeded();
  const engine = getCommerce();
  const sku = input.sku.toUpperCase();
  const created = await engine.products.create({
    name: input.title,
    description: input.description || `Seller-created listing in ${getCategoryName('supply-chain')}`,
    variants: [
      {
        sku,
        name: sku,
        price: input.price,
      },
    ],
  });

  try {
    await engine.inventory.createItem({
      sku,
      name: input.title,
      description: input.description,
      initialQuantity: 20,
      reorderPoint: 5,
    });
  } catch {}

  const listing: MarketplaceProduct = {
    id: created.id,
    slug: created.slug || slugify(input.title),
    sku,
    title: input.title,
    shortTitle: input.title,
    description: input.description || 'Seller-created iCommerce marketplace listing.',
    category: 'supply-chain',
    categoryName: getCategoryName('supply-chain'),
    seller: input.sellerName,
    sellerAgent: input.sellerId,
    price: input.price,
    currency: 'USD',
    rating: 0,
    reviews: 0,
    stock: 20,
    condition: 'new',
    imageUrl:
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=900&q=80',
    imageAlt: 'Warehouse and logistics products ready for fulfillment',
    badges: ['New seller', 'iCommerce listing'],
    delivery: 'Arrives after seller confirmation',
    returnWindow: 'Seller return policy',
    fulfillment: 'Seller fulfilled',
    bullets: [
      'Created through the StateSet embedded product API',
      'Ready for cart and checkout testing in this marketplace',
      'Add seller verification and inventory sync before production launch',
    ],
    specs: {
      Source: 'Seller Center',
      SKU: sku,
      Category: getCategoryName('supply-chain'),
    },
  };

  await withSellerListingsLock(async () => {
    const listings = await readSellerListings();
    await writeSellerListings([...listings.filter((item) => item.sku !== sku), listing]);
  });
  await recordListingOwnership({
    sku,
    productId: created.id,
    sellerId: input.sellerId,
    sessionId: input.sessionId,
  });

  return created;
}
