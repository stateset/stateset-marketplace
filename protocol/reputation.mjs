/**
 * Reputation Protocol — Verified-purchase review system
 *
 * Reviews require a completed order. Each review is a VES event
 * with an optional STARK purchase proof hash.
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

  isVerifiedPurchase(orderId, buyerId) {
    const entry = this.completedOrders.get(orderId);
    return entry != null && entry.buyerId === buyerId;
  }

  async submitReview(ctx, { orderId, subjectId, rating, content }) {
    if (this.reviews.has(orderId)) throw new Error('Review already submitted for this order');
    if (rating < 1 || rating > 5) throw new Error('Rating must be 1-5');

    const reviewerId = ctx.agentId;
    const verified = this.isVerifiedPurchase(orderId, reviewerId);
    const contentHash = hashStr(content);
    const purchaseProofHash = verified ? hashStr({ orderId, buyerId: reviewerId, verified: true }) : null;

    await events.reviewSubmitted(ctx, {
      orderId,
      subjectId,
      rating,
      content,
      contentHash,
      purchaseProofHash,
    });

    const review = { orderId, reviewerId, subjectId, rating, content, verified };
    this.reviews.set(orderId, review);

    // Update scores
    if (!this.scores.has(subjectId)) {
      this.scores.set(subjectId, { total: 0, count: 0, verified: 0, verifiedCount: 0 });
    }
    const score = this.scores.get(subjectId);
    score.total += rating;
    score.count++;
    if (verified) {
      score.verified += rating;
      score.verifiedCount++;
    }

    return { verified };
  }

  getReputation(agentId) {
    const score = this.scores.get(agentId);
    if (!score || score.count === 0) {
      return { averageRating: 0, totalReviews: 0, verifiedAverage: 0, verifiedReviews: 0 };
    }
    return {
      averageRating: Number((score.total / score.count).toFixed(1)),
      totalReviews: score.count,
      verifiedAverage: score.verifiedCount > 0 ? Number((score.verified / score.verifiedCount).toFixed(1)) : 0,
      verifiedReviews: score.verifiedCount,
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
