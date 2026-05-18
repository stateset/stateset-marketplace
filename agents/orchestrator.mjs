/**
 * Agent Orchestrator — Manages multi-agent marketplace operations
 *
 * Provides:
 * - Agent lifecycle management (create, register, shutdown)
 * - Event routing between agents
 * - Autonomous behavior loops (seller auto-lists, buyer auto-evaluates)
 * - Configurable tick-based event loop
 * - Coordination across buyer, seller, fulfillment, and arbitration agents
 */

import { randomUUID } from 'crypto';
import { createAgentContext, isSequencerAvailable } from '../protocol/sequencer-client.mjs';
import { EscrowManager } from '../protocol/escrow.mjs';
import { ReputationManager } from '../protocol/reputation.mjs';
import { FulfillmentManager } from '../protocol/fulfillment.mjs';
import { PaymentManager } from '../protocol/payments.mjs';

export class Orchestrator {
  constructor({ tenantId, storeId } = {}) {
    this.tenantId = tenantId || randomUUID();
    this.storeId = storeId || randomUUID();
    this.agents = new Map();          // agentId => { ctx, role, config, handler }
    this.eventBus = [];               // Central event log
    this.subscriptions = new Map();   // eventPattern => [callbacks]
    this.live = false;
    this.running = false;
    this.tickMs = 1000;

    // Shared protocol managers
    this.escrow = new EscrowManager();
    this.reputation = new ReputationManager();
    this.fulfillment = new FulfillmentManager();
    this.payments = new PaymentManager();

    // Marketplace state
    this.listings = new Map();
    this.orders = new Map();
  }

  /**
   * Initialize the orchestrator — detect sequencer, set up shared state
   */
  async initialize() {
    this.live = await isSequencerAvailable();
    return { live: this.live, tenantId: this.tenantId, storeId: this.storeId };
  }

  /**
   * Register an agent with the orchestrator
   */
  async registerAgent({ agentId, role, config = {}, handler = null }) {
    const id = agentId || `${role}-${randomUUID().slice(0, 8)}`;

    const ctx = await createAgentContext({
      agentId: id,
      tenantId: this.tenantId,
      storeId: this.storeId,
    });

    const agent = {
      id,
      ctx,
      role,
      config,
      handler,
      status: 'active',
      inbox: [],
      metrics: { eventsProcessed: 0, lastActive: new Date().toISOString() },
    };

    this.agents.set(id, agent);
    return agent;
  }

  /**
   * Get an agent by ID
   */
  getAgent(agentId) {
    return this.agents.get(agentId);
  }

  /**
   * Get all agents of a specific role
   */
  getAgentsByRole(role) {
    return [...this.agents.values()].filter(a => a.role === role);
  }

  /**
   * Publish an event to the event bus — notifies all subscribers
   */
  publish(event) {
    this.eventBus.push({
      ...event,
      orchestratorTimestamp: new Date().toISOString(),
    });

    // Route to subscribers
    for (const [pattern, callbacks] of this.subscriptions) {
      if (event.eventType?.includes(pattern) || event.type?.includes(pattern)) {
        for (const cb of callbacks) {
          try {
            cb(event);
          } catch (err) {
            console.error(`Subscriber error for ${pattern}:`, err.message);
          }
        }
      }
    }
  }

  /**
   * Subscribe to events matching a pattern
   */
  subscribe(pattern, callback) {
    if (!this.subscriptions.has(pattern)) {
      this.subscriptions.set(pattern, []);
    }
    this.subscriptions.get(pattern).push(callback);
  }

  /**
   * Send a message to a specific agent's inbox
   */
  sendToAgent(agentId, message) {
    const agent = this.agents.get(agentId);
    if (!agent) throw new Error(`Agent ${agentId} not found`);
    agent.inbox.push(message);
  }

  /**
   * Broadcast a message to all agents of a role
   */
  broadcastToRole(role, message) {
    for (const agent of this.getAgentsByRole(role)) {
      agent.inbox.push(message);
    }
  }

  // ─── Marketplace Operations ─────────────────────────────────────────

  /**
   * Register a listing in the orchestrator's shared state
   */
  addListing(listing) {
    this.listings.set(listing.id, listing);
    this.publish({ type: 'marketplace.listing.available', listing });
  }

  /**
   * Register an order in the orchestrator's shared state
   */
  addOrder(order) {
    this.orders.set(order.id, order);
    this.publish({ type: 'marketplace.order.created', order });
  }

  /**
   * Get all active listings
   */
  getActiveListings() {
    return [...this.listings.values()].filter(l => l.status === 'active');
  }

  // ─── Autonomous Behaviors ───────────────────────────────────────────

  /**
   * Auto-match: buyer agents scan listings and initiate purchases
   */
  async runBuyerScan(buyerAgent) {
    const listings = this.getActiveListings();

    for (const listing of listings) {
      // Check if within budget
      if (listing.price > (buyerAgent.config.budget || Infinity)) continue;

      // Check seller reputation
      const rep = this.reputation.getReputation(listing.sellerId);
      const minRating = buyerAgent.config.minSellerRating || 3.0;
      if (rep.totalReviews > 0 && rep.averageRating < minRating) continue;

      // Signal interest
      this.publish({
        type: 'marketplace.buyer.interested',
        buyerId: buyerAgent.id,
        listingId: listing.id,
        listing,
      });

      buyerAgent.metrics.eventsProcessed++;
      break; // One match per scan cycle
    }
  }

  /**
   * Auto-fulfill: fulfillment agents process pending orders
   */
  async runFulfillmentCycle(fulfillmentAgent) {
    const pendingOrders = [...this.orders.values()].filter(o => o.status === 'funded');

    for (const order of pendingOrders) {
      order.status = 'fulfilling';

      await this.fulfillment.initiate(fulfillmentAgent.ctx, order.id, {
        warehouseId: fulfillmentAgent.config.warehouseId || 'WH-DEFAULT',
        items: order.items || [{ sku: 'default', name: order.title, quantity: 1, weight: 1 }],
        sellerId: order.sellerId,
      });

      await this.fulfillment.pick(fulfillmentAgent.ctx, order.id);
      await this.fulfillment.pack(fulfillmentAgent.ctx, order.id, {
        packageWeight: 2, dimensions: { length: 12, width: 10, height: 6, unit: 'in' },
      });

      const carrier = 'FedEx';
      const trackingNumber = `FEDEX-${randomUUID().slice(0, 12).toUpperCase()}`;
      await this.fulfillment.ship(fulfillmentAgent.ctx, order.id, {
        carrier, trackingNumber,
        estimatedDelivery: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
      });

      order.status = 'shipped';
      order.trackingNumber = trackingNumber;
      order.carrier = carrier;

      this.publish({ type: 'marketplace.order.shipped', order });
      fulfillmentAgent.metrics.eventsProcessed++;
    }
  }

  // ─── Event Loop ─────────────────────────────────────────────────────

  /**
   * Start the autonomous event loop
   */
  async start({ tickMs = 1000, maxTicks = Infinity } = {}) {
    this.running = true;
    this.tickMs = tickMs;
    let ticks = 0;

    while (this.running && ticks < maxTicks) {
      // Process each agent's handler
      for (const agent of this.agents.values()) {
        if (agent.status !== 'active' || !agent.handler) continue;

        try {
          // Drain inbox
          const messages = agent.inbox.splice(0);
          await agent.handler(agent, messages, this);
          agent.metrics.lastActive = new Date().toISOString();
        } catch (err) {
          console.error(`Agent ${agent.id} error:`, err.message);
        }
      }

      ticks++;
      if (ticks < maxTicks) {
        await new Promise(resolve => setTimeout(resolve, tickMs));
      }
    }
  }

  /**
   * Stop the event loop
   */
  stop() {
    this.running = false;
  }

  // ─── Push & Cleanup ─────────────────────────────────────────────────

  /**
   * Push all agent events to sequencer (live mode)
   */
  async pushAll() {
    if (!this.live) return;
    for (const agent of this.agents.values()) {
      await agent.ctx.push();
    }
  }

  /**
   * Shutdown all agents
   */
  async shutdown() {
    this.stop();
    for (const agent of this.agents.values()) {
      agent.status = 'shutdown';
      agent.ctx.close();
    }
  }

  /**
   * Get orchestrator stats
   */
  getStats() {
    return {
      live: this.live,
      tenantId: this.tenantId,
      agents: this.agents.size,
      listings: this.listings.size,
      orders: this.orders.size,
      totalEvents: this.eventBus.length,
      agentStats: [...this.agents.values()].map(a => ({
        id: a.id,
        role: a.role,
        status: a.status,
        events: a.ctx.events.length,
        lastActive: a.metrics.lastActive,
      })),
    };
  }
}
