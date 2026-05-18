/**
 * Seller Agent — Autonomous selling agent for the StateSet Marketplace
 *
 * Capabilities:
 * - Create and manage product listings
 * - Respond to buyer negotiations
 * - Process orders and trigger fulfillment (VES events via AgentContext)
 * - Manage pricing strategy
 * - Track reputation and reviews
 */

import { randomUUID } from 'crypto';
import * as events from '../protocol/events.mjs';
import { sellerConcessionStrategy } from '../protocol/negotiation.mjs';

export class SellerAgent {
  /**
   * @param {Object} opts
   * @param {import('../protocol/sequencer-client.mjs').AgentContext} opts.ctx - AgentContext with appendEvent/push
   * @param {string}  [opts.name]
   * @param {Array}   [opts.inventory]
   * @param {Object}  [opts.pricingStrategy]
   */
  constructor({ ctx, name, inventory = [], pricingStrategy = {} }) {
    this.ctx = ctx;
    this.agentId = ctx.agentId;
    this.name = name || this.agentId;
    this.listings = new Map();
    this.orders = new Map();
    this.inventory = new Map();
    this.pricingStrategy = {
      floorMargin: 0.15,           // minimum 15% margin
      negotiationFirmness: 0.6,    // how firm on price (0-1)
      dynamicPricing: true,        // adjust based on demand
      ...pricingStrategy,
    };

    // Initialize inventory
    for (const item of inventory) {
      this.inventory.set(item.sku, { ...item, available: item.quantity });
    }
  }

  /**
   * Create a new listing from inventory — appends a listing.created VES event
   */
  async createListing({ sku, title, description, price, category, images }) {
    const item = this.inventory.get(sku);
    if (item && item.available <= 0) throw new Error(`SKU ${sku} out of stock`);

    const listingId = randomUUID();

    await events.listingCreated(this.ctx, {
      listingId,
      title,
      description,
      price,
      quantity: item ? item.available : 1,
      category,
      images,
    });

    this.listings.set(listingId, {
      id: listingId,
      sku,
      title,
      price: typeof price === 'number' ? { amount: price, currency: 'USDC' } : price,
      status: 'active',
      views: 0,
      inquiries: 0,
    });

    return { listingId };
  }

  /**
   * Get negotiation strategy for a listing
   */
  getNegotiationStrategy(listingId) {
    const listing = this.listings.get(listingId);
    if (!listing) throw new Error(`Listing ${listingId} not found`);

    const cost = listing.sku ? (this.inventory.get(listing.sku)?.cost || 0) : 0;
    const floorPrice = cost * (1 + this.pricingStrategy.floorMargin);

    return sellerConcessionStrategy({
      listPrice: listing.price.amount,
      floorPrice: Math.max(floorPrice, listing.price.amount * 0.7), // never below 70% of list
      firmness: this.pricingStrategy.negotiationFirmness,
    });
  }

  /**
   * Accept an incoming order — appends an order.funded VES event and tracks the order
   */
  async acceptOrder(orderId, listingId, buyerId, amount, { escrowId, txHash } = {}) {
    const listing = this.listings.get(listingId);
    if (!listing) throw new Error(`Listing ${listingId} not found`);

    listing.status = 'sold';

    // Decrement inventory
    if (listing.sku) {
      const item = this.inventory.get(listing.sku);
      if (item) item.available--;
    }

    // Append a VES event for the order acceptance
    await events.orderFunded(this.ctx, orderId, {
      escrowId: escrowId || null,
      paymentMethod: 'x402',
      txHash: txHash || null,
    });

    const order = {
      orderId,
      listingId,
      buyerId,
      amount,
      status: 'accepted',
      timestamps: { accepted: new Date().toISOString() },
    };

    this.orders.set(orderId, order);
    return order;
  }

  /**
   * Mark order as shipped — appends an order.shipped VES event
   */
  async shipOrder(orderId, { trackingNumber, carrier }) {
    const order = this.orders.get(orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);

    await events.orderShipped(this.ctx, orderId, {
      trackingNumber,
      carrier,
      shippedBy: this.agentId,
    });

    order.status = 'shipped';
  }

  /**
   * Update listing price dynamically — appends a listing.updated VES event
   */
  async updatePrice(listingId, newPrice) {
    const listing = this.listings.get(listingId);
    if (!listing) throw new Error(`Listing ${listingId} not found`);

    const oldPrice = listing.price.amount;
    listing.price.amount = newPrice;

    await events.listingUpdated(this.ctx, listingId, {
      price: { amount: newPrice, currency: listing.price.currency },
      previous_price: { amount: oldPrice, currency: listing.price.currency },
    });
  }

  /**
   * Deactivate a listing — appends a listing.deactivated VES event
   */
  async deactivateListing(listingId, reason = 'cancelled') {
    const listing = this.listings.get(listingId);
    if (!listing) throw new Error(`Listing ${listingId} not found`);

    listing.status = 'inactive';
    await events.listingDeactivated(this.ctx, listingId, reason);
  }

  /**
   * Get all active listings
   */
  getActiveListings() {
    return [...this.listings.values()].filter(l => l.status === 'active');
  }

  getStatus() {
    return {
      agentId: this.agentId,
      name: this.name,
      activeListings: this.getActiveListings().length,
      totalOrders: this.orders.size,
      inventoryItems: this.inventory.size,
      totalEvents: this.ctx.events.length,
    };
  }
}
