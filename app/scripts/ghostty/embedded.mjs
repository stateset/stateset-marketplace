import { createRequire } from 'module';
import { mkdirSync, readFileSync } from 'fs';
import { appendFile, readFile, rename, writeFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

import {
  defaultPromotions,
  nowIso,
  returnReasonLabel,
  slugify,
} from './format.mjs';

const require = createRequire(import.meta.url);
const { Commerce } = require('@stateset/embedded');

export const APP_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_DB_PATH =
  process.env.STATESET_MARKETPLACE_DB_PATH || path.join(APP_ROOT, 'data', 'marketplace.db');

export function extractArrayExport(filePath, exportName) {
  const source = readFileSync(filePath, 'utf8');
  const marker = `export const ${exportName}`;
  const markerIndex = source.indexOf(marker);
  if (markerIndex < 0) {
    throw new Error(`Could not find ${exportName}`);
  }

  const equals = source.indexOf('=', markerIndex);
  const start = source.indexOf('[', equals);
  let depth = 0;
  let inString = null;
  let escaped = false;
  for (let index = start; index < source.length; index += 1) {
    const char = source[index];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === inString) {
        inString = null;
      }
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      inString = char;
      continue;
    }
    if (char === '[') depth += 1;
    if (char === ']') depth -= 1;
    if (depth === 0) {
      const arrayLiteral = source.slice(start, index + 1);
      return Function(`"use strict"; return (${arrayLiteral});`)();
    }
  }

  throw new Error(`Could not parse ${exportName}`);
}

export class EmbeddedMarketplace {
  constructor(dbPath = DEFAULT_DB_PATH) {
    this.dbPath = dbPath;
    this.dataDir = path.dirname(dbPath);
    this.sellerListingsPath = path.join(this.dataDir, 'seller-listings.json');
    this.auditPath = path.join(this.dataDir, 'marketplace-audit.jsonl');
    this.savedPath = path.join(this.dataDir, 'ghostty-saved-items.json');
    this.seedProducts = extractArrayExport(path.join(APP_ROOT, 'lib', 'marketplace-data.ts'), 'seedProducts');
    this.commerce = null;
    this.seeded = false;
    this.promotionsSeeded = false;
    this.seedPromise = null;
    this.promotionSeedPromise = null;
    this.cartId = null;
  }

  get label() {
    return `embedded:${this.dbPath}`;
  }

  engine() {
    if (!this.commerce) {
      mkdirSync(this.dataDir, { recursive: true });
      this.commerce = new Commerce(this.dbPath);
    }
    return this.commerce;
  }

  async ensureSeeded() {
    if (this.seeded) {
      await this.ensurePromotionsSeeded();
      return;
    }
    if (this.seedPromise) return this.seedPromise;
    this.seedPromise = this.seedProductsAndPromotions().finally(() => {
      this.seedPromise = null;
    });
    return this.seedPromise;
  }

  async seedProductsAndPromotions() {
    const engine = this.engine();
    const count = await engine.products.count();
    if (count === 0) {
      for (const product of this.seedProducts) {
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
        } catch {}

        product.id = created.id || product.id;
        product.slug = created.slug || product.slug;
      }
    }
    this.seeded = true;
    await this.ensurePromotionsSeeded();
  }

  async ensurePromotionsSeeded() {
    if (this.promotionsSeeded) return;
    if (this.promotionSeedPromise) return this.promotionSeedPromise;
    this.promotionSeedPromise = this.seedPromotions().finally(() => {
      this.promotionSeedPromise = null;
    });
    return this.promotionSeedPromise;
  }

  async seedPromotions() {
    const engine = this.engine();
    for (const promotionInput of defaultPromotions) {
      try {
        let promotion = await engine.promotions.getByCode(promotionInput.code);
        if (!promotion) {
          promotion = await engine.promotions.create(promotionInput);
        }
        if (promotion?.status !== 'active') {
          promotion = await engine.promotions.activate(promotion.id);
        }
        const coupon = await engine.promotions.getCouponByCode(promotionInput.code);
        if (!coupon && promotion?.id) {
          await engine.promotions.createCoupon({
            promotionId: promotion.id,
            code: promotionInput.code,
          });
        }
      } catch {}
    }
    this.promotionsSeeded = true;
  }

  async readSellerListings() {
    try {
      const raw = await readFile(this.sellerListingsPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async writeSellerListings(products) {
    mkdirSync(this.dataDir, { recursive: true });
    const tempPath = `${this.sellerListingsPath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(products, null, 2)}\n`);
    await rename(tempPath, this.sellerListingsPath);
  }

  async savedSkus() {
    try {
      const raw = await readFile(this.savedPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async writeSavedSkus(skus) {
    mkdirSync(this.dataDir, { recursive: true });
    const unique = Array.from(new Set(skus));
    const tempPath = `${this.savedPath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(unique, null, 2)}\n`);
    await rename(tempPath, this.savedPath);
  }

  async appendAudit(event) {
    mkdirSync(this.dataDir, { recursive: true });
    await appendFile(
      this.auditPath,
      `${JSON.stringify({
        id: `audit_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`,
        createdAt: nowIso(),
        ...event,
      })}\n`,
    );
  }

  async events(limit = 25) {
    try {
      const raw = await readFile(this.auditPath, 'utf8');
      return raw
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
        .slice(0, limit)
        .map((event) => ({
          eventType: event.eventType,
          sourceAgent: event.actorId,
          entityId: event.entityId,
          entityType: event.entityType,
          message: event.message,
          createdAt: event.createdAt,
        }));
    } catch {
      return [];
    }
  }

  async catalog(query = '') {
    await this.ensureSeeded();
    const engine = this.engine();
    const rawProducts = await engine.products.list();
    const bySlug = new Map(rawProducts.map((product) => [product.slug, product]));
    const sellerListings = await this.readSellerListings();

    const seeded = await Promise.all(
      this.seedProducts.map(async (seed) => {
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

    const seller = await Promise.all(
      sellerListings.map(async (product) => {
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
        return { ...product, price, stock };
      }),
    );

    return [...seeded, ...seller];
  }

  async products(query = '', category = 'all', sort = 'featured') {
    const needle = query.trim().toLowerCase();
    const products = (await this.catalog())
      .filter((product) => {
        if (category !== 'all' && product.category !== category) return false;
        if (!needle) return true;
        return [
          product.title,
          product.description,
          product.seller,
          product.sku,
          product.categoryName,
          ...(product.badges || []),
        ]
          .join(' ')
          .toLowerCase()
          .includes(needle);
      });

    return this.sortProducts(products, sort);
  }

  sortProducts(products, sort) {
    const list = [...products];
    if (sort === 'price-asc') return list.sort((a, b) => a.price - b.price);
    if (sort === 'price-desc') return list.sort((a, b) => b.price - a.price);
    if (sort === 'rating') return list.sort((a, b) => (b.rating || 0) - (a.rating || 0) || (b.reviews || 0) - (a.reviews || 0));
    if (sort === 'stock') return list.sort((a, b) => (b.stock || 0) - (a.stock || 0));
    return list.sort((a, b) => Number(b.badges?.includes('Agent verified')) - Number(a.badges?.includes('Agent verified')));
  }

  async savedProducts(query = '', category = 'all', sort = 'featured') {
    const [products, savedSkus] = await Promise.all([this.products(query, category, sort), this.savedSkus()]);
    const saved = new Set(savedSkus);
    return products.filter((product) => saved.has(product.sku));
  }

  async toggleSavedSku(sku) {
    const saved = await this.savedSkus();
    if (saved.includes(sku)) {
      await this.writeSavedSkus(saved.filter((item) => item !== sku));
      return false;
    }
    await this.writeSavedSkus([sku, ...saved]);
    return true;
  }

  async productBySku(sku) {
    const products = await this.catalog();
    const product = products.find((item) => item.sku === sku || item.id === sku || item.slug === sku);
    if (!product) throw new Error('Product is no longer available');
    if (product.stock <= 0) throw new Error('Product is out of stock');
    return product;
  }

  normalizeCart(cart, items = []) {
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
      couponCode: cart.couponCode || null,
      itemCount: cart.itemCount || items.reduce((sum, item) => sum + item.quantity, 0),
      items: items.map((item) => ({
        id: item.id,
        productId: item.productId,
        sku: item.sku,
        name: item.name,
        imageUrl: item.imageUrl,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountAmount: item.discountAmount || 0,
        total: item.total ?? item.unitPrice * item.quantity,
      })),
    };
  }

  async cart() {
    if (!this.cartId) return null;
    const engine = this.engine();
    const cart = await engine.carts.get(this.cartId);
    if (!cart) {
      this.cartId = null;
      return null;
    }
    const items = await engine.carts.getItems(this.cartId);
    return this.normalizeCart(cart, items);
  }

  async addCartItem(sku, quantity = 1) {
    await this.ensureSeeded();
    const engine = this.engine();
    const product = await this.productBySku(sku);
    const cart = this.cartId
      ? await engine.carts.get(this.cartId)
      : await engine.carts.create({ currency: 'USD', expiresInMinutes: 60 * 24 * 14 });
    const activeCart = cart || (await engine.carts.create({ currency: 'USD', expiresInMinutes: 60 * 24 * 14 }));
    this.cartId = activeCart.id;
    await engine.carts.addItem(activeCart.id, {
      productId: product.id,
      sku: product.sku,
      name: product.title,
      imageUrl: product.imageUrl,
      quantity: Math.max(1, Math.floor(quantity)),
      unitPrice: product.price,
      requiresShipping: true,
    });
    const refreshed = await engine.carts.recalculate(activeCart.id);
    const items = await engine.carts.getItems(activeCart.id);
    return this.normalizeCart(refreshed, items);
  }

  async updateCartItem(itemId, quantity) {
    if (!this.cartId) return null;
    const engine = this.engine();
    if (quantity <= 0) {
      await engine.carts.removeItem(itemId);
    } else {
      await engine.carts.updateItem(itemId, { quantity: Math.min(99, Math.floor(quantity)) });
    }
    const refreshed = await engine.carts.recalculate(this.cartId);
    const items = await engine.carts.getItems(this.cartId);
    return this.normalizeCart(refreshed, items);
  }

  async removeCartItem(itemId) {
    if (!this.cartId) return null;
    const engine = this.engine();
    await engine.carts.removeItem(itemId);
    const refreshed = await engine.carts.recalculate(this.cartId);
    const items = await engine.carts.getItems(this.cartId);
    return this.normalizeCart(refreshed, items);
  }

  normalizePromotion(promotion, coupon = null) {
    return {
      id: promotion.id,
      code: String(coupon?.code || promotion.code || '').toUpperCase(),
      couponCode: String(coupon?.code || promotion.code || '').toUpperCase(),
      name: promotion.name,
      description: promotion.description || '',
      promotionType: promotion.promotionType || promotion.promotion_type || 'promotion',
      trigger: promotion.trigger || 'coupon_code',
      target: promotion.target || 'order',
      stacking: promotion.stacking || 'stackable',
      status: promotion.status || 'active',
      percentageOff: promotion.percentageOff ?? promotion.percentage_off ?? null,
      fixedAmountOff: promotion.fixedAmountOff ?? promotion.fixed_amount_off ?? null,
      maxDiscountAmount: promotion.maxDiscountAmount ?? promotion.max_discount_amount ?? null,
      usageCount: promotion.usageCount || promotion.usage_count || 0,
      currency: promotion.currency || 'USD',
      startsAt: promotion.startsAt || promotion.starts_at,
      endsAt: promotion.endsAt || promotion.ends_at,
    };
  }

  async promotions() {
    await this.ensureSeeded();
    const engine = this.engine();
    const promotions = await engine.promotions.list({ limit: 24 });
    const coupons = await engine.promotions.listCoupons({ limit: 48 });
    const couponByPromotion = new Map(coupons.map((coupon) => [coupon.promotionId, coupon]));
    return promotions
      .filter((promotion) => promotion.status === 'active' || defaultPromotions.some((item) => item.code === promotion.code))
      .map((promotion) => this.normalizePromotion(promotion, couponByPromotion.get(promotion.id)))
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  async applyDiscount(couponCode) {
    if (!this.cartId) throw new Error('Cart is empty');
    await this.ensureSeeded();
    const engine = this.engine();
    const code = String(couponCode || '').trim().toUpperCase();
    if (!code) throw new Error('Coupon code is required');
    const coupon = await engine.promotions.validateCoupon(code);
    if (!coupon) throw new Error(`Coupon ${code} is not active`);
    const updated = await engine.carts.applyDiscount(this.cartId, code);
    const items = await engine.carts.getItems(this.cartId);
    return this.normalizeCart(updated, items);
  }

  async removeDiscount() {
    if (!this.cartId) return null;
    const engine = this.engine();
    const updated = await engine.carts.removeDiscount(this.cartId);
    const items = await engine.carts.getItems(this.cartId);
    return this.normalizeCart(updated, items);
  }

  clearCart() {
    this.cartId = null;
    return null;
  }

  async checkout(values) {
    const cart = await this.cart();
    if (!cart || cart.items.length === 0) throw new Error('Cart is empty');
    const engine = this.engine();
    const [firstName, ...rest] = values.fullName.trim().split(/\s+/);
    await engine.carts.update(cart.id, {
      customerEmail: values.email,
      customerName: values.fullName,
    });
    await engine.carts.setShipping(cart.id, {
      shippingAddress: {
        firstName: firstName || 'Ghostty',
        lastName: rest.join(' ') || 'Buyer',
        line1: values.line1,
        city: values.city,
        state: values.state,
        postalCode: values.postalCode,
        country: values.country || 'US',
        email: values.email,
      },
      shippingMethod: 'standard',
      shippingCarrier: 'StateSet Fulfillment',
      shippingAmount: 0,
    });
    await engine.carts.setPayment(cart.id, {
      paymentMethod: 'simulated_usdc',
      paymentToken: `ghostty-${Date.now()}`,
    });
    await engine.carts.markReadyForPayment(cart.id);
    const result = await engine.carts.complete(cart.id);
    this.cartId = null;
    const orderId = String(result.orderId || result.id || '');
    await this.appendAudit({
      eventType: 'payment.captured',
      actorType: 'system',
      actorId: 'embedded_usdc',
      entityType: 'payment',
      entityId: `embedded-${orderId}`,
      message: `Captured ${cart.currency} ${cart.grandTotal.toFixed(2)} for order ${result.orderNumber || orderId}.`,
      metadata: { orderId, amount: cart.grandTotal, currency: cart.currency },
    });
    await this.appendAudit({
      eventType: 'order.placed',
      actorType: 'buyer',
      actorId: 'ghostty-tui',
      entityType: 'order',
      entityId: orderId,
      message: `Order ${result.orderNumber || orderId} was placed from Ghostty.`,
      metadata: { orderNumber: result.orderNumber || null, total: cart.grandTotal },
    });
    return { ...result, paymentStatus: 'captured' };
  }

  async orders() {
    await this.ensureSeeded();
    const engine = this.engine();
    const [orders, products] = await Promise.all([engine.orders.list(), this.catalog()]);
    const productBySku = new Map(products.map((product) => [product.sku, product]));
    return orders
      .map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        customerId: order.customerId,
        status: order.status,
        totalAmount: order.totalAmount,
        currency: order.currency || 'USD',
        paymentStatus: order.paymentStatus,
        fulfillmentStatus: order.fulfillmentStatus,
        trackingNumber: order.trackingNumber,
        items: (order.items || []).map((item) => {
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
            total: item.total ?? item.unitPrice * item.quantity,
          };
        }),
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      }))
      .sort((a, b) => Date.parse(b.createdAt || b.updatedAt) - Date.parse(a.createdAt || a.updatedAt));
  }

  async order(id) {
    const orders = await this.orders();
    const order = orders.find((entry) => entry.id === id || entry.orderNumber === id);
    if (!order) throw new Error('Order not found');
    const [auditEvents, returns] = await Promise.all([
      this.events(100),
      this.returns(),
    ]);
    return {
      order,
      returns: returns.filter((entry) => entry.orderId === order.id),
      paymentAuthorization: null,
      auditEvents: auditEvents.filter((event) => event.entityId === order.id),
    };
  }

  async returns() {
    await this.ensureSeeded();
    const engine = this.engine();
    try {
      const returns = await engine.returns.list();
      return returns
        .map((entry) => ({
          id: entry.id,
          orderId: entry.orderId,
          status: entry.status || 'requested',
          reason: entry.reason || 'other',
          reasonDetails: entry.reasonDetails || '',
          createdAt: entry.createdAt || nowIso(),
          updatedAt: entry.updatedAt || entry.createdAt || nowIso(),
        }))
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    } catch {
      return [];
    }
  }

  async createReturnRequest({ orderId, orderItemId, quantity, reason, reasonDetails }) {
    await this.ensureSeeded();
    const engine = this.engine();
    const created = await engine.returns.create({
      orderId,
      reason,
      reasonDetails,
      items: [
        {
          orderItemId,
          quantity: Math.max(1, Math.floor(quantity || 1)),
        },
      ],
    });
    const returnCase = {
      id: created.id,
      orderId: created.orderId,
      status: created.status || 'requested',
      reason: created.reason || reason,
      reasonDetails: created.reasonDetails || reasonDetails || '',
      createdAt: created.createdAt || nowIso(),
      updatedAt: created.updatedAt || created.createdAt || nowIso(),
    };
    await this.appendAudit({
      eventType: 'return.requested',
      actorType: 'buyer',
      actorId: 'ghostty-buyer',
      entityType: 'order',
      entityId: orderId,
      message: `Ghostty buyer requested return ${returnCase.id} for reason ${returnReasonLabel(returnCase.reason)}.`,
      metadata: { returnId: returnCase.id, orderItemId, quantity, reason: returnCase.reason },
    });
    return returnCase;
  }

  async adjustInventory(sku, quantity, reason = 'Ghostty TUI inventory adjustment') {
    await this.ensureSeeded();
    const engine = this.engine();
    await engine.inventory.adjust(sku, quantity, reason);
    const stockLevel = await engine.inventory.getStock(sku);
    const sellerProducts = await this.readSellerListings();
    const existing = sellerProducts.find((product) => product.sku === sku);
    if (existing) {
      await this.writeSellerListings(
        sellerProducts.map((product) =>
          product.sku === sku
            ? { ...product, stock: stockLevel?.totalAvailable ?? Math.max(0, Number(product.stock || 0) + quantity) }
            : product,
        ),
      );
    }
    await this.appendAudit({
      eventType: 'inventory.adjusted',
      actorType: 'seller',
      actorId: 'ghostty-seller',
      entityType: 'inventory',
      entityId: sku,
      message: `Ghostty seller adjusted ${sku} by ${quantity}.`,
      metadata: { sku, quantity, reason, totalAvailable: stockLevel?.totalAvailable ?? null },
    });
    return stockLevel;
  }

  async sellerOrders() {
    const [orders, listings] = await Promise.all([this.orders(), this.readSellerListings()]);
    const skus = new Set(listings.map((listing) => listing.sku));
    return orders
      .map((order) => ({
        ...order,
        items: order.items.filter((item) => skus.has(item.sku)),
      }))
      .filter((order) => order.items.length > 0);
  }

  async createListing(values) {
    await this.ensureSeeded();
    const engine = this.engine();
    const sku = values.sku.toUpperCase();
    const created = await engine.products.create({
      name: values.title,
      description: values.description || 'Created from the Ghostty marketplace TUI',
      variants: [{ sku, name: sku, price: Number(values.price) }],
    });
    try {
      await engine.inventory.createItem({
        sku,
        name: values.title,
        description: values.description,
        initialQuantity: 20,
        reorderPoint: 5,
      });
    } catch {}
    const listing = {
      id: created.id,
      slug: created.slug || slugify(values.title),
      sku,
      title: values.title,
      shortTitle: values.title,
      description: values.description || 'Created from the Ghostty marketplace TUI',
      category: 'supply-chain',
      categoryName: 'Supply Chain',
      seller: 'Ghostty Seller',
      sellerAgent: 'ghostty-seller',
      price: Number(values.price),
      currency: 'USD',
      rating: 0,
      reviews: 0,
      stock: 20,
      condition: 'new',
      imageUrl: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=900&q=80',
      imageAlt: 'Warehouse and logistics products ready for fulfillment',
      badges: ['Ghostty TUI', 'iCommerce listing'],
      delivery: 'Arrives after seller confirmation',
      returnWindow: 'Seller return policy',
      fulfillment: 'Seller fulfilled',
      bullets: [
        'Created inside the Ghostty marketplace TUI',
        'Powered directly by the embedded StateSet iCommerce engine',
        'Ready for cart, checkout, and fulfillment testing',
      ],
      specs: { Source: 'Ghostty TUI', SKU: sku, Category: 'Supply Chain' },
    };
    const listings = await this.readSellerListings();
    await this.writeSellerListings([...listings.filter((item) => item.sku !== sku), listing]);
    await this.appendAudit({
      eventType: 'listing.created',
      actorType: 'seller',
      actorId: 'ghostty-seller',
      entityType: 'listing',
      entityId: sku,
      message: `Ghostty seller created listing ${values.title}.`,
      metadata: { sku, productId: created.id },
    });
    return created;
  }

  async fulfill(orderId, action, trackingNumber) {
    const engine = this.engine();
    if (action === 'confirm') await engine.orders.updateStatus(orderId, 'confirmed');
    if (action === 'process') await engine.orders.updateStatus(orderId, 'processing');
    if (action === 'ship') await engine.orders.ship(orderId, trackingNumber || undefined);
    if (action === 'deliver') await engine.orders.updateStatus(orderId, 'delivered');
    if (action === 'cancel') await engine.orders.cancel(orderId);
    const detail = await this.order(orderId);
    await this.appendAudit({
      eventType: action === 'ship' ? 'order.shipped' : `order.${action}`,
      actorType: 'seller',
      actorId: 'ghostty-seller',
      entityType: 'order',
      entityId: detail.order.id,
      message:
        action === 'ship'
          ? `Ghostty seller shipped ${detail.order.orderNumber} with tracking ${trackingNumber}.`
          : `Ghostty seller marked ${detail.order.orderNumber} as ${action}.`,
      metadata: { orderNumber: detail.order.orderNumber, trackingNumber: trackingNumber || null },
    });
    return detail.order;
  }
}
