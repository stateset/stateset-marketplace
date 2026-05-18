/**
 * Escrow Protocol — Manages the escrow lifecycle through VES events
 *
 * Coordinates between buyer, seller, and fulfillment agents.
 * Includes authorization checks, dispute freezing, and refund support.
 * All state transitions emit VES events for a complete audit trail.
 */

import * as events from './events.mjs';
import { randomUUID } from 'crypto';
import { createHash } from 'crypto';

function hash(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

export class EscrowManager {
  constructor() {
    this.escrows = new Map();
  }

  async create(ctx, { orderId, amount, buyerId, sellerId, arbiterId = null, conditions = ['shipped', 'delivered'] }) {
    const escrowId = randomUUID();

    const escrow = {
      id: escrowId,
      orderId,
      amount,
      buyerId,
      sellerId,
      arbiterId,
      conditions: conditions.map(c => ({ name: c, hash: hash({ orderId, condition: c }), fulfilled: false })),
      status: 'funded',
      createdAt: new Date().toISOString(),
    };

    await events.escrowCreated(ctx, { escrowId, orderId, amount, conditions });
    this.escrows.set(escrowId, escrow);

    return { escrowId, escrow };
  }

  /**
   * Set or update the arbiter for an escrow
   */
  setArbiter(escrowId, arbiterId) {
    const escrow = this._get(escrowId);
    escrow.arbiterId = arbiterId;
  }

  async fulfillCondition(ctx, escrowId, conditionName, proofData = {}) {
    const escrow = this._get(escrowId);
    this._requireStatus(escrow, 'funded');

    const condition = escrow.conditions.find(c => c.name === conditionName);
    if (!condition) throw new Error(`Condition ${conditionName} not found`);
    if (condition.fulfilled) throw new Error(`Condition ${conditionName} already fulfilled`);

    condition.fulfilled = true;
    const proofHash = hash(proofData);

    await events.escrowConditionMet(ctx, escrowId, condition.hash, proofHash);

    const allMet = escrow.conditions.every(c => c.fulfilled);
    if (allMet) escrow.status = 'conditions_met';

    return {
      allConditionsMet: allMet,
      conditionsMet: escrow.conditions.filter(c => c.fulfilled).length,
      conditionsTotal: escrow.conditions.length,
    };
  }

  /**
   * Release funds to seller. Requires all conditions met.
   * Only buyer or arbiter can release.
   */
  async release(ctx, escrowId) {
    const escrow = this._get(escrowId);
    this._requireStatus(escrow, 'conditions_met');
    this._requireAuthorized(ctx, escrow, ['buyerId', 'arbiterId']);

    escrow.status = 'released';
    await events.escrowReleased(ctx, escrowId, escrow.sellerId, escrow.amount);

    return { amount: escrow.amount };
  }

  /**
   * Dispute the escrow — freezes it for arbitration.
   * Only buyer or seller can dispute. Emits a VES event.
   */
  async dispute(ctx, escrowId) {
    const escrow = this._get(escrowId);
    if (escrow.status !== 'funded' && escrow.status !== 'conditions_met') {
      throw new Error(`Cannot dispute escrow in ${escrow.status} state`);
    }
    this._requireAuthorized(ctx, escrow, ['buyerId', 'sellerId']);

    escrow.status = 'disputed';

    await ctx.appendEvent({
      entityType: 'escrow',
      entityId: escrowId,
      eventType: 'escrow.disputed',
      payload: { escrowId, disputedBy: ctx.agentId, orderId: escrow.orderId },
      commandId: `escrow.disputed:${escrowId}`,
    });

    return escrow;
  }

  /**
   * Refund buyer. Only from disputed state, only by arbiter.
   * Emits a VES event.
   */
  async refund(ctx, escrowId) {
    const escrow = this._get(escrowId);
    this._requireStatus(escrow, 'disputed');
    this._requireAuthorized(ctx, escrow, ['arbiterId']);

    escrow.status = 'refunded';

    await ctx.appendEvent({
      entityType: 'escrow',
      entityId: escrowId,
      eventType: 'escrow.refunded',
      payload: { escrowId, refundedTo: escrow.buyerId, amount: escrow.amount, orderId: escrow.orderId },
      commandId: `escrow.refunded:${escrowId}`,
    });

    return { amount: escrow.amount, refundedTo: escrow.buyerId };
  }

  /**
   * Arbiter release — release funds to seller from disputed state
   * (bypasses conditions-met requirement). Only arbiter can call.
   */
  async arbiterRelease(ctx, escrowId) {
    const escrow = this._get(escrowId);
    this._requireStatus(escrow, 'disputed');
    this._requireAuthorized(ctx, escrow, ['arbiterId']);

    escrow.status = 'released';
    await events.escrowReleased(ctx, escrowId, escrow.sellerId, escrow.amount);

    return { amount: escrow.amount };
  }

  get(escrowId) {
    return this.escrows.get(escrowId);
  }

  _get(escrowId) {
    const escrow = this.escrows.get(escrowId);
    if (!escrow) throw new Error(`Escrow ${escrowId} not found`);
    return escrow;
  }

  _requireStatus(escrow, expected) {
    if (escrow.status !== expected) {
      throw new Error(`Escrow is ${escrow.status}, expected ${expected}`);
    }
  }

  _requireAuthorized(ctx, escrow, allowedRoles) {
    const agentId = ctx.agentId;
    const allowed = allowedRoles.some(role => escrow[role] === agentId);
    if (!allowed) {
      throw new Error(`Agent ${agentId} not authorized (allowed: ${allowedRoles.join(', ')})`);
    }
  }
}
