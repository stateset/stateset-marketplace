/**
 * Buyer Agent — Autonomous purchasing agent for the StateSet Marketplace
 *
 * Capabilities:
 * - Search and evaluate listings
 * - Negotiate price with seller agents via the Negotiation protocol
 * - Execute purchases with x402 payment (VES events via AgentContext)
 * - Track order fulfillment
 * - Submit verified reviews
 */

import { randomUUID } from 'crypto';
import * as events from '../protocol/events.mjs';
import { buyerConcessionStrategy, autoNegotiate } from '../protocol/negotiation.mjs';

export class BuyerAgent {
  /**
   * @param {Object} opts
   * @param {import('../protocol/sequencer-client.mjs').AgentContext} opts.ctx - AgentContext with appendEvent/push
   * @param {string}  [opts.name]
   * @param {number}  opts.budget
   * @param {Object}  [opts.preferences]
   */
  constructor({ ctx, name, budget, preferences = {} }) {
    this.ctx = ctx;
    this.agentId = ctx.agentId;
    this.name = name || this.agentId;
    this.budget = budget;
    this.preferences = {
      maxPriceOverList: 1.0,        // won't pay above list
      minSellerRating: 3.0,         // min verified rating
      preferVerifiedSellers: true,
      negotiationAggression: 0.5,   // 0 = polite, 1 = aggressive
      ...preferences,
    };
    this.orders = new Map();
  }

  /**
   * Evaluate a listing based on agent preferences
   */
  evaluateListing(listing, sellerReputation) {
    const score = {
      priceScore: 0,
      reputationScore: 0,
      total: 0,
      decision: 'skip',
      reason: '',
    };

    // Price within budget?
    if (listing.price.amount > this.budget) {
      score.reason = 'Over budget';
      return score;
    }
    score.priceScore = 1 - (listing.price.amount / this.budget);

    // Seller reputation
    if (sellerReputation) {
      const rating = parseFloat(sellerReputation.verifiedAverage || sellerReputation.averageRating);
      if (rating < this.preferences.minSellerRating) {
        score.reason = `Seller rating ${rating} below minimum ${this.preferences.minSellerRating}`;
        return score;
      }
      score.reputationScore = rating / 5;
    }

    score.total = (score.priceScore * 0.6) + (score.reputationScore * 0.4);
    score.decision = score.total > 0.3 ? 'buy' : 'negotiate';
    return score;
  }

  /**
   * Execute a purchase — appends an order.created VES event via ctx
   */
  async purchase(listing) {
    const orderId = randomUUID();

    await events.orderCreated(this.ctx, {
      orderId,
      listingId: listing.listing_id,
      sellerId: listing.seller_id,
      quantity: 1,
      totalAmount: listing.price,
    });

    this.orders.set(orderId, {
      orderId,
      listingId: listing.listing_id,
      sellerId: listing.seller_id,
      amount: listing.price,
      status: 'created',
    });

    this.budget -= listing.price.amount;

    return { orderId };
  }

  /**
   * Confirm delivery of an order — appends an order.delivered VES event
   */
  async confirmDelivery(orderId) {
    const order = this.orders.get(orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);

    await events.orderDelivered(this.ctx, orderId, {
      deliveryProof: `confirmed-by-${this.agentId}`,
    });

    order.status = 'delivered';
  }

  /**
   * Submit a review for a completed order — delegates to ReputationManager
   */
  async submitReview(orderId, rating, content, reputationManager) {
    const order = this.orders.get(orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);

    const { verified } = await reputationManager.submitReview(this.ctx, {
      orderId,
      subjectId: order.sellerId,
      rating,
      content,
    });

    return { verified };
  }

  /**
   * Dispute an order — appends an order.disputed VES event
   */
  async disputeOrder(orderId, reason, evidenceHashes = []) {
    const order = this.orders.get(orderId);
    if (!order) throw new Error(`Order ${orderId} not found`);

    await events.orderDisputed(this.ctx, orderId, { reason, evidenceHashes });
    order.status = 'disputed';
  }

  /**
   * Get a buyer-side negotiation strategy for a listing
   */
  getBuyerStrategy(listPrice) {
    return buyerConcessionStrategy({
      listPrice,
      maxPrice: Math.min(listPrice * this.preferences.maxPriceOverList, this.budget),
      aggressiveness: this.preferences.negotiationAggression,
    });
  }

  getStatus() {
    return {
      agentId: this.agentId,
      name: this.name,
      budget: this.budget,
      activeOrders: this.orders.size,
      totalEvents: this.ctx.events.length,
    };
  }
}
