/**
 * Negotiation Protocol — Agent-to-agent price and terms negotiation
 *
 * Implements multi-round negotiation between buyer and seller agents
 * with configurable strategies. All events are appended via AgentContext.
 */

import * as events from './events.mjs';
import { randomUUID } from 'crypto';

/**
 * Negotiation state machine
 */
export class Negotiation {
  constructor({ negotiationId, listingId, buyerCtx, sellerCtx, listPrice, maxRounds = 5 }) {
    this.id = negotiationId || randomUUID();
    this.listingId = listingId;
    this.buyerCtx = buyerCtx;
    this.sellerCtx = sellerCtx;
    this.listPrice = listPrice;
    this.maxRounds = maxRounds;
    this.round = 0;
    this.status = 'open';
    this.eventCount = 0;
    this.currentOffer = null;
  }

  async open(offerPrice, terms = {}) {
    this.round = 1;
    await events.negotiationOffer(this.buyerCtx, {
      negotiationId: this.id,
      listingId: this.listingId,
      toAgent: this.sellerCtx.agentId,
      offerPrice,
      terms,
    });
    this.currentOffer = { price: offerPrice, from: 'buyer', terms };
    this.eventCount++;
  }

  async counter(side, counterPrice, counterTerms = {}) {
    if (this.status !== 'open') throw new Error(`Negotiation is ${this.status}`);
    if (this.round >= this.maxRounds) {
      await this.reject(side === 'buyer' ? this.buyerCtx : this.sellerCtx, 'Max rounds exceeded');
      return;
    }

    this.round++;
    const ctx = side === 'buyer' ? this.buyerCtx : this.sellerCtx;
    await events.negotiationCounter(ctx, {
      negotiationId: this.id,
      counterPrice,
      counterTerms,
      round: this.round,
    });
    this.currentOffer = { price: counterPrice, from: side, terms: counterTerms };
    this.eventCount++;
  }

  async accept(side) {
    if (this.status !== 'open') throw new Error(`Negotiation is ${this.status}`);
    this.status = 'accepted';
    const ctx = side === 'buyer' ? this.buyerCtx : this.sellerCtx;
    await events.negotiationAccepted(ctx, this.id, this.currentOffer.price);
    this.eventCount++;
    return { finalPrice: this.currentOffer.price, terms: this.currentOffer.terms };
  }

  async reject(ctx, reason) {
    if (this.status !== 'open') return;
    this.status = 'rejected';
    await events.negotiationRejected(ctx, this.id, reason);
    this.eventCount++;
  }
}

// ─── Negotiation Strategies ─────────────────────────────────────────────

/**
 * Buyer strategy: start low, concede toward max price over maxRounds
 */
export function buyerConcessionStrategy({ listPrice, maxPrice, aggressiveness = 0.5, maxRounds = 5 }) {
  const startPrice = listPrice * (1 - aggressiveness * 0.4);
  return {
    initialOffer: startPrice,
    shouldAccept: (price) => price <= maxPrice,
    nextCounter: (round) => {
      // Linear concession over maxRounds
      const fraction = Math.min(round / maxRounds, 1);
      return Math.min(startPrice + (maxPrice - startPrice) * fraction, maxPrice);
    },
  };
}

/**
 * Seller strategy: start at list, concede toward floor over maxRounds
 */
export function sellerConcessionStrategy({ listPrice, floorPrice, firmness = 0.5, maxRounds = 5 }) {
  return {
    shouldAccept: (price) => price >= floorPrice,
    nextCounter: (round) => {
      const maxConcession = listPrice - floorPrice;
      const fraction = Math.min(round / maxRounds, 1);
      const concession = maxConcession * (1 - firmness) * fraction;
      return Math.max(listPrice - concession, floorPrice);
    },
  };
}

/**
 * Run a full automated negotiation between buyer and seller strategies.
 * Appends all events to both agent contexts.
 */
export async function autoNegotiate({ negotiationId, listingId, buyerCtx, sellerCtx, listPrice, buyerStrategy, sellerStrategy, maxRounds = 5 }) {
  const neg = new Negotiation({ negotiationId, listingId, buyerCtx, sellerCtx, listPrice, maxRounds });

  await neg.open(buyerStrategy.initialOffer);

  for (let round = 1; round <= maxRounds; round++) {
    if (neg.status !== 'open') break;

    const lastPrice = neg.currentOffer.price;
    const lastFrom = neg.currentOffer.from;

    if (lastFrom === 'buyer') {
      if (sellerStrategy.shouldAccept(lastPrice)) {
        const result = await neg.accept('seller');
        return { negotiation: neg, result: 'accepted', finalPrice: result.finalPrice, rounds: neg.round };
      }
      const counterPrice = sellerStrategy.nextCounter(round);
      await neg.counter('seller', counterPrice);
    } else {
      if (buyerStrategy.shouldAccept(lastPrice)) {
        const result = await neg.accept('buyer');
        return { negotiation: neg, result: 'accepted', finalPrice: result.finalPrice, rounds: neg.round };
      }
      const counterPrice = buyerStrategy.nextCounter(round);
      await neg.counter('buyer', counterPrice);
    }
  }

  if (neg.status === 'open') {
    await neg.reject(neg.buyerCtx, 'Failed to reach agreement');
  }
  return { negotiation: neg, result: 'rejected', rounds: neg.round };
}
