/**
 * Reputation Protocol — Order-linked reviews
 *
 * A locally completed order can match the reviewer and seller.
 * A match is not evidence of a verified STARK proof.
 */

import * as events from './events.mjs';
import { createHash } from 'crypto';

function hashStr(data) {
  return createHash('sha256').update(typeof data === 'string' ? data : JSON.stringify(data)).digest('hex');
}

export class ReputationManager {
  constructor() {
    this.reviews = new Map();       // orderId => review
    this.scores = new Map();        // agentId => score
    this.completedOrders = new Map(); // orderId => { buyerId, sellerId }
  }

  markOrderCompleted(orderId, buyerId, sellerId) {
    this.completedOrders.set(orderId, { buyerId, sellerId });
  }

  // Legacy name. Only checks a locally recorded buyer and order.
  isVerifiedPurchase(orderId, buyerId) {
    const entry = this.completedOrders.get(orderId);
    return entry != null && entry.buyerId === buyerId;
  }

  async submitReview(ctx, { orderId, subjectId, rating, content }) {
    if (this.reviews.has(orderId)) throw new Error('Review already submitted for this order');
    if (rating < 1 || rating > 5) throw new Error('Rating must be 1-5');

    const reviewerId = ctx.agentId;
    const purchaseMatched = Boolean(orderId && reviewerId && subjectId
      && this.isVerifiedPurchase(orderId, reviewerId)
      && this.completedOrders.get(orderId).sellerId === subjectId);
    const contentHash = hashStr(content);

    await events.reviewSubmitted(ctx, {
      orderId,
      subjectId,
      rating,
      content,
      contentHash,
      purchaseProofHash: null,
    });

    const review = { orderId, reviewerId, subjectId, rating, content, purchaseMatched, verified: false };
    this.reviews.set(orderId, review);

    // Update scores
    if (!this.scores.has(subjectId)) {
      this.scores.set(subjectId, { total: 0, count: 0, matched: 0, matchedCount: 0 });
    }
    const score = this.scores.get(subjectId);
    score.total += rating;
    score.count++;
    if (purchaseMatched) {
      score.matched += rating;
      score.matchedCount++;
    }

    return { purchaseMatched, verified: false };
  }

  getReputation(agentId) {
    const score = this.scores.get(agentId);
    return {
      averageRating: score?.count ? Number((score.total / score.count).toFixed(1)) : 0,
      totalReviews: score?.count ?? 0,
      purchaseMatchedAverage: score?.matchedCount ? Number((score.matched / score.matchedCount).toFixed(1)) : 0,
      purchaseMatchedReviews: score?.matchedCount ?? 0,
      // Preserve the public result shape, without granting verification credit.
      verifiedAverage: 0,
      verifiedReviews: 0,
    };
  }

  getReviews(subjectId) {
    const reviews = [];
    for (const review of this.reviews.values()) {
      if (review.subjectId === subjectId) reviews.push(review);
    }
    return reviews;
  }
}
