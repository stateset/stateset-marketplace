/**
 * Fulfillment Agent — Autonomous warehouse and shipping operations
 *
 * Capabilities:
 * - Receive orders and initiate pick/pack/ship workflow
 * - Track shipments and confirm delivery
 * - Fulfill escrow conditions with VES proofs
 * - Handle returns and exchanges
 *
 * All fulfillment steps and escrow condition updates are VES events
 * appended through the AgentContext.
 */

import { randomUUID } from 'crypto';
import { FulfillmentManager } from '../protocol/fulfillment.mjs';
import { EscrowManager } from '../protocol/escrow.mjs';

const CARRIERS = ['FedEx', 'UPS', 'USPS', 'DHL'];

export class FulfillmentAgent {
  /**
   * @param {Object} opts
   * @param {import('../protocol/sequencer-client.mjs').AgentContext} opts.ctx - AgentContext with appendEvent/push
   * @param {string}  [opts.name]
   * @param {string}  [opts.warehouseId]
   * @param {EscrowManager} [opts.escrowManager]
   */
  constructor({ ctx, name, warehouseId, escrowManager = null }) {
    this.ctx = ctx;
    this.agentId = ctx.agentId;
    this.name = name || this.agentId;
    this.warehouseId = warehouseId || `warehouse-${randomUUID().slice(0, 8)}`;
    this.fulfillment = new FulfillmentManager();
    this.escrowManager = escrowManager || new EscrowManager();
    this.metrics = { picked: 0, packed: 0, shipped: 0, delivered: 0 };
  }

  /**
   * Process a new order through the full fulfillment pipeline.
   * Each step appends a VES event via ctx.
   */
  async processOrder(orderId, { items, sellerId, escrowId }) {
    // 1. Initiate fulfillment
    await this.fulfillment.initiate(this.ctx, orderId, {
      warehouseId: this.warehouseId,
      items,
      sellerId,
    });

    // 2. Pick
    await this.fulfillment.pick(this.ctx, orderId);
    this.metrics.picked++;

    // 3. Pack
    const totalWeight = items.reduce((sum, i) => sum + (i.weight || 0.5), 0);
    await this.fulfillment.pack(this.ctx, orderId, {
      packageWeight: totalWeight,
      dimensions: { length: 12, width: 10, height: 6, unit: 'in' },
    });
    this.metrics.packed++;

    // 4. Ship
    const carrier = CARRIERS[Math.floor(Math.random() * CARRIERS.length)];
    const trackingNumber = `${carrier.toUpperCase()}-${randomUUID().slice(0, 12).toUpperCase()}`;
    const estimatedDelivery = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();

    await this.fulfillment.ship(this.ctx, orderId, {
      carrier,
      trackingNumber,
      estimatedDelivery,
    });
    this.metrics.shipped++;

    // 5. Fulfill "shipped" escrow condition
    if (escrowId && this.escrowManager) {
      this.escrowManager.fulfillCondition(
        this.ctx,
        escrowId,
        'shipped',
        { trackingNumber, carrier },
      );
    }

    return {
      trackingNumber,
      carrier,
      estimatedDelivery,
    };
  }

  /**
   * Confirm delivery of an order — appends a fulfillment.delivered VES event
   * and fulfills the "delivered" escrow condition.
   */
  async confirmDelivery(orderId, { signedBy, photoHash, escrowId }) {
    await this.fulfillment.deliver(this.ctx, orderId, {
      signedBy,
      photoHash,
    });
    this.metrics.delivered++;

    const result = { allConditionsMet: false };

    // Fulfill "delivered" escrow condition
    if (escrowId && this.escrowManager) {
      const escrowResult = this.escrowManager.fulfillCondition(
        this.ctx,
        escrowId,
        'delivered',
        { signedBy, photoHash },
      );
      result.allConditionsMet = escrowResult.allConditionsMet;
    }

    return result;
  }

  /**
   * Get fulfillment status for an order
   */
  getOrderStatus(orderId) {
    return this.fulfillment.get(orderId);
  }

  getMetrics() {
    return {
      agentId: this.agentId,
      warehouseId: this.warehouseId,
      ...this.metrics,
      totalEvents: this.ctx.events.length,
    };
  }
}
