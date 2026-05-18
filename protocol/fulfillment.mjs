/**
 * Fulfillment Protocol — Warehouse pick/pack/ship/deliver lifecycle
 *
 * Each step is a VES event appended via AgentContext, providing
 * a verifiable audit trail through the sequencer.
 */

import * as events from './events.mjs';
import { randomUUID } from 'crypto';

export class FulfillmentManager {
  constructor() {
    this.fulfillments = new Map();
  }

  async initiate(ctx, orderId, { warehouseId, items, sellerId }) {
    const fulfillment = {
      orderId,
      warehouseId,
      sellerId,
      items,
      status: 'pending',
      trackingNumber: null,
      carrier: null,
      timestamps: {},
    };

    await events.fulfillmentInitiated(ctx, orderId, { warehouseId, items });
    this.fulfillments.set(orderId, fulfillment);
    return fulfillment;
  }

  async pick(ctx, orderId) {
    const f = this._get(orderId);
    if (f.status !== 'pending') throw new Error(`Cannot pick: status is ${f.status}`);

    f.status = 'picked';
    f.timestamps.picked = new Date().toISOString();
    await events.fulfillmentPicked(ctx, orderId, { warehouseId: f.warehouseId, items: f.items });
  }

  async pack(ctx, orderId, { packageWeight, dimensions }) {
    const f = this._get(orderId);
    if (f.status !== 'picked') throw new Error(`Cannot pack: status is ${f.status}`);

    f.status = 'packed';
    f.timestamps.packed = new Date().toISOString();
    f.packageWeight = packageWeight;
    f.dimensions = dimensions;
    await events.fulfillmentPacked(ctx, orderId, { packageWeight, dimensions });
  }

  async ship(ctx, orderId, { carrier, trackingNumber, estimatedDelivery }) {
    const f = this._get(orderId);
    if (f.status !== 'packed') throw new Error(`Cannot ship: status is ${f.status}`);

    f.status = 'shipped';
    f.timestamps.shipped = new Date().toISOString();
    f.carrier = carrier;
    f.trackingNumber = trackingNumber;
    await events.fulfillmentShipped(ctx, orderId, { carrier, trackingNumber, estimatedDelivery });
  }

  async deliver(ctx, orderId, { signedBy, photoHash }) {
    const f = this._get(orderId);
    if (f.status !== 'shipped') throw new Error(`Cannot deliver: status is ${f.status}`);

    f.status = 'delivered';
    f.timestamps.delivered = new Date().toISOString();
    await events.fulfillmentDelivered(ctx, orderId, { signedBy, photoHash });
  }

  get(orderId) {
    return this.fulfillments.get(orderId);
  }

  _get(orderId) {
    const f = this.fulfillments.get(orderId);
    if (!f) throw new Error(`No fulfillment for order ${orderId}`);
    return f;
  }
}
