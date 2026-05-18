/**
 * VES Event Builder for StateSet Marketplace
 *
 * Creates properly structured VES v1.0 events with entityType/entityId
 * for sequencer compatibility. Events are appended via an AgentContext
 * which handles Ed25519 signing and outbox persistence.
 */

import { randomUUID } from 'crypto';

// ─── Event Appenders ──────────────────────────────────────────────────
// Each function takes an AgentContext and appends a signed event to its outbox.
// Returns the local sequence number.

// ─── Listing Events ───────────────────────────────────────────────────

export async function listingCreated(ctx, { listingId, title, description, price, quantity, category, metadataHash, images }) {
  const id = listingId || randomUUID();
  return ctx.appendEvent({
    entityType: 'listing',
    entityId: id,
    eventType: 'listing.created',
    payload: {
      listingId: id,
      sellerId: ctx.agentId,
      title,
      description,
      price: typeof price === 'number' ? { amount: price, currency: 'USDC' } : price,
      quantity: quantity || 1,
      category,
      metadataHash,
      images: images || [],
    },
    commandId: `listing.created:${id}`,
  });
}

export async function listingUpdated(ctx, listingId, changes) {
  return ctx.appendEvent({
    entityType: 'listing',
    entityId: listingId,
    eventType: 'listing.updated',
    payload: { listingId, changes },
    commandId: `listing.updated:${listingId}:${Date.now()}`,
  });
}

export async function listingDeactivated(ctx, listingId, reason) {
  return ctx.appendEvent({
    entityType: 'listing',
    entityId: listingId,
    eventType: 'listing.deactivated',
    payload: { listingId, reason },
    commandId: `listing.deactivated:${listingId}`,
  });
}

// ─── Order Events ─────────────────────────────────────────────────────

export async function orderCreated(ctx, { orderId, listingId, sellerId, quantity, totalAmount, shippingAddress }) {
  const id = orderId || randomUUID();
  return ctx.appendEvent({
    entityType: 'order',
    entityId: id,
    eventType: 'order.created',
    payload: {
      orderId: id,
      listingId,
      buyerId: ctx.agentId,
      sellerId,
      quantity: quantity || 1,
      totalAmount: typeof totalAmount === 'number' ? { amount: totalAmount, currency: 'USDC' } : totalAmount,
      shippingAddress,
    },
    commandId: `order.created:${id}`,
  });
}

export async function orderFunded(ctx, orderId, { escrowId, paymentMethod, txHash }) {
  return ctx.appendEvent({
    entityType: 'order',
    entityId: orderId,
    eventType: 'order.funded',
    payload: { orderId, escrowId, paymentMethod: paymentMethod || 'x402', txHash },
    commandId: `order.funded:${orderId}`,
  });
}

export async function orderShipped(ctx, orderId, { trackingNumber, carrier, shippedBy }) {
  return ctx.appendEvent({
    entityType: 'order',
    entityId: orderId,
    eventType: 'order.shipped',
    payload: { orderId, trackingNumber, carrier, shippedBy: shippedBy || ctx.agentId },
    commandId: `order.shipped:${orderId}`,
  });
}

export async function orderDelivered(ctx, orderId, { deliveryProof }) {
  return ctx.appendEvent({
    entityType: 'order',
    entityId: orderId,
    eventType: 'order.delivered',
    payload: { orderId, deliveryProof, deliveredAt: new Date().toISOString() },
    commandId: `order.delivered:${orderId}`,
  });
}

export async function orderCompleted(ctx, orderId, { escrowReleaseTx }) {
  return ctx.appendEvent({
    entityType: 'order',
    entityId: orderId,
    eventType: 'order.completed',
    payload: { orderId, escrowReleaseTx },
    commandId: `order.completed:${orderId}`,
  });
}

export async function orderDisputed(ctx, orderId, { reason, evidenceHashes }) {
  return ctx.appendEvent({
    entityType: 'order',
    entityId: orderId,
    eventType: 'order.disputed',
    payload: { orderId, initiatedBy: ctx.agentId, reason, evidenceHashes: evidenceHashes || [] },
    commandId: `order.disputed:${orderId}`,
  });
}

// ─── Negotiation Events ───────────────────────────────────────────────

export async function negotiationOffer(ctx, { negotiationId, listingId, toAgent, offerPrice, quantity, terms, expiresAt }) {
  const id = negotiationId || randomUUID();
  return ctx.appendEvent({
    entityType: 'negotiation',
    entityId: id,
    eventType: 'negotiation.offer',
    payload: {
      negotiationId: id,
      listingId,
      fromAgent: ctx.agentId,
      toAgent,
      offerPrice: typeof offerPrice === 'number' ? { amount: offerPrice, currency: 'USDC' } : offerPrice,
      quantity: quantity || 1,
      terms: terms || {},
      expiresAt: expiresAt || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    },
    commandId: `negotiation.offer:${id}:${ctx.agentId}`,
  });
}

export async function negotiationCounter(ctx, { negotiationId, counterPrice, counterTerms, round }) {
  return ctx.appendEvent({
    entityType: 'negotiation',
    entityId: negotiationId,
    eventType: 'negotiation.counter',
    payload: {
      negotiationId,
      fromAgent: ctx.agentId,
      counterPrice: typeof counterPrice === 'number' ? { amount: counterPrice, currency: 'USDC' } : counterPrice,
      counterTerms: counterTerms || {},
      round,
    },
    commandId: `negotiation.counter:${negotiationId}:r${round}:${ctx.agentId}`,
  });
}

export async function negotiationAccepted(ctx, negotiationId, finalPrice) {
  return ctx.appendEvent({
    entityType: 'negotiation',
    entityId: negotiationId,
    eventType: 'negotiation.accepted',
    payload: {
      negotiationId,
      acceptedBy: ctx.agentId,
      finalPrice: typeof finalPrice === 'number' ? { amount: finalPrice, currency: 'USDC' } : finalPrice,
    },
    commandId: `negotiation.accepted:${negotiationId}`,
  });
}

export async function negotiationRejected(ctx, negotiationId, reason) {
  return ctx.appendEvent({
    entityType: 'negotiation',
    entityId: negotiationId,
    eventType: 'negotiation.rejected',
    payload: { negotiationId, rejectedBy: ctx.agentId, reason },
    commandId: `negotiation.rejected:${negotiationId}`,
  });
}

// ─── Escrow Events ────────────────────────────────────────────────────

export async function escrowCreated(ctx, { escrowId, orderId, amount, conditions }) {
  return ctx.appendEvent({
    entityType: 'escrow',
    entityId: escrowId || randomUUID(),
    eventType: 'escrow.created',
    payload: { escrowId, orderId, amount, conditions: conditions || ['shipped', 'delivered'] },
    commandId: `escrow.created:${escrowId}`,
  });
}

export async function escrowConditionMet(ctx, escrowId, conditionHash, proofHash) {
  return ctx.appendEvent({
    entityType: 'escrow',
    entityId: escrowId,
    eventType: 'escrow.condition_met',
    payload: { escrowId, conditionHash, proofHash },
    commandId: `escrow.condition:${escrowId}:${conditionHash}`,
  });
}

export async function escrowReleased(ctx, escrowId, releasedTo, amount) {
  return ctx.appendEvent({
    entityType: 'escrow',
    entityId: escrowId,
    eventType: 'escrow.released',
    payload: { escrowId, releasedTo, amount },
    commandId: `escrow.released:${escrowId}`,
  });
}

// ─── Review Events ────────────────────────────────────────────────────

export async function reviewSubmitted(ctx, { orderId, subjectId, rating, content, contentHash, purchaseProofHash }) {
  return ctx.appendEvent({
    entityType: 'review',
    entityId: orderId,
    eventType: 'review.submitted',
    payload: {
      orderId,
      reviewerId: ctx.agentId,
      subjectId,
      rating,
      content,
      contentHash,
      purchaseProofHash,
    },
    commandId: `review.submitted:${orderId}`,
  });
}

// ─── Fulfillment Events ──────────────────────────────────────────────

export async function fulfillmentInitiated(ctx, orderId, { warehouseId, items }) {
  return ctx.appendEvent({
    entityType: 'fulfillment',
    entityId: orderId,
    eventType: 'fulfillment.initiated',
    payload: { orderId, warehouseId, items },
    commandId: `fulfillment.initiated:${orderId}`,
  });
}

export async function fulfillmentPicked(ctx, orderId, { warehouseId, items }) {
  return ctx.appendEvent({
    entityType: 'fulfillment',
    entityId: orderId,
    eventType: 'fulfillment.picked',
    payload: { orderId, warehouseId, items },
    commandId: `fulfillment.picked:${orderId}`,
  });
}

export async function fulfillmentPacked(ctx, orderId, { packageWeight, dimensions }) {
  return ctx.appendEvent({
    entityType: 'fulfillment',
    entityId: orderId,
    eventType: 'fulfillment.packed',
    payload: { orderId, packageWeight, dimensions },
    commandId: `fulfillment.packed:${orderId}`,
  });
}

export async function fulfillmentShipped(ctx, orderId, { carrier, trackingNumber, estimatedDelivery }) {
  return ctx.appendEvent({
    entityType: 'fulfillment',
    entityId: orderId,
    eventType: 'fulfillment.shipped',
    payload: { orderId, carrier, trackingNumber, estimatedDelivery },
    commandId: `fulfillment.shipped:${orderId}`,
  });
}

export async function fulfillmentDelivered(ctx, orderId, { signedBy, photoHash }) {
  return ctx.appendEvent({
    entityType: 'fulfillment',
    entityId: orderId,
    eventType: 'fulfillment.delivered',
    payload: { orderId, signedBy, photoHash },
    commandId: `fulfillment.delivered:${orderId}`,
  });
}

// ─── Dispute Events ──────────────────────────────────────────────────

export async function disputeOpened(ctx, { caseId, orderId, buyerId, sellerId, reason }) {
  return ctx.appendEvent({
    entityType: 'dispute',
    entityId: caseId,
    eventType: 'dispute.opened',
    payload: { caseId, orderId, buyerId, sellerId, reason },
    commandId: `dispute.opened:${caseId}`,
  });
}

export async function disputeEvidenceSubmitted(ctx, caseId, { party, evidenceCount }) {
  return ctx.appendEvent({
    entityType: 'dispute',
    entityId: caseId,
    eventType: 'dispute.evidence_submitted',
    payload: { caseId, party, evidenceCount },
    commandId: `dispute.evidence:${caseId}:${party}:${Date.now()}`,
  });
}

export async function disputeDecided(ctx, caseId, decision) {
  return ctx.appendEvent({
    entityType: 'dispute',
    entityId: caseId,
    eventType: 'dispute.decided',
    payload: { caseId, decision },
    commandId: `dispute.decided:${caseId}`,
  });
}

export async function disputeExecuted(ctx, caseId, { action, escrowId }) {
  return ctx.appendEvent({
    entityType: 'dispute',
    entityId: caseId,
    eventType: 'dispute.executed',
    payload: { caseId, action, escrowId },
    commandId: `dispute.executed:${caseId}`,
  });
}
