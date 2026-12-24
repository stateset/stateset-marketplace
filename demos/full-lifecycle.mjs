#!/usr/bin/env node

/**
 * StateSet Marketplace — Full Lifecycle Demo
 *
 * Demonstrates the complete flow using AgentContext-based VES integration:
 * 1. Seller agent creates listing
 * 2. Buyer agent evaluates and negotiates
 * 3. Purchase with escrow
 * 4. Fulfillment agent picks, packs, ships
 * 5. Delivery confirmation releases escrow
 * 6. Buyer submits order-linked review
 *
 * Run: node demos/full-lifecycle.mjs
 */

import { randomUUID } from 'crypto';
import { createAgentContext, isSequencerAvailable } from '../protocol/sequencer-client.mjs';
import * as events from '../protocol/events.mjs';
import { autoNegotiate, buyerConcessionStrategy, sellerConcessionStrategy } from '../protocol/negotiation.mjs';
import { EscrowManager } from '../protocol/escrow.mjs';
import { ReputationManager } from '../protocol/reputation.mjs';
import { FulfillmentManager } from '../protocol/fulfillment.mjs';

// ─── Colors ──────────────────────────────────────────────────────────────────
const CYAN    = '\x1b[36m';
const GREEN   = '\x1b[32m';
const YELLOW  = '\x1b[33m';
const MAGENTA = '\x1b[35m';
const RED     = '\x1b[31m';
const DIM     = '\x1b[2m';
const RESET   = '\x1b[0m';
const BOLD    = '\x1b[1m';

function log(agent, msg) {
  const colors = { buyer: CYAN, seller: GREEN, fulfillment: YELLOW, arbiter: MAGENTA, system: DIM };
  const color = colors[agent] || DIM;
  console.log(`${color}[${agent.toUpperCase().padEnd(12)}]${RESET} ${msg}`);
}

function header(text) {
  console.log(`\n${BOLD}${'='.repeat(60)}${RESET}`);
  console.log(`${BOLD}  ${text}${RESET}`);
  console.log(`${BOLD}${'='.repeat(60)}${RESET}\n`);
}

function eventLine(entityType, eventType, extra = '') {
  console.log(`${DIM}  -> VES Event: ${eventType} (${entityType}) ${extra}${RESET}`);
}

async function main() {
  // ─── Detect sequencer mode ──────────────────────────────────────────
  const live = await isSequencerAvailable();
  const MODE = live ? `${GREEN}LIVE${RESET}` : `${YELLOW}LOCAL${RESET}`;

  header(`StateSet Marketplace -- Full Lifecycle Demo [${MODE}]`);

  // ─── Shared identifiers for this demo run ───────────────────────────
  const tenantId = randomUUID();
  const storeId  = randomUUID();

  // ─── Create AgentContexts ───────────────────────────────────────────
  const sellerCtx = await createAgentContext({
    agentId: `seller-acme-electronics-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const buyerCtx = await createAgentContext({
    agentId: `buyer-techcorp-procurement-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const fulfillmentCtx = await createAgentContext({
    agentId: `fulfillment-warehouse-west-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  log('system', `Mode:        ${live ? 'LIVE (VES sequencer connected)' : 'LOCAL (in-memory events)'}`);
  log('system', `Tenant:      ${tenantId.slice(0, 8)}...`);
  log('system', `Store:       ${storeId.slice(0, 8)}...`);
  log('system', `Agents initialized:`);
  log('system', `  Seller:      ACME Electronics (${sellerCtx.agentId})`);
  log('system', `  Buyer:       TechCorp Procurement (${buyerCtx.agentId})`);
  log('system', `  Fulfillment: Warehouse West (${fulfillmentCtx.agentId})`);

  // ─── Protocol managers ──────────────────────────────────────────────
  const escrowManager = new EscrowManager();
  const reputationManager = new ReputationManager();
  const fulfillmentManager = new FulfillmentManager();

  // Agent metadata (for display purposes, not part of the protocol)
  const SELLER_NAME = 'ACME Electronics';
  const BUYER_NAME = 'TechCorp Procurement';
  const FULFILLER_NAME = 'Warehouse West';
  const WAREHOUSE_ID = 'WH-WEST-001';
  const BUDGET = 2000;

  // ─── Step 1: Create Listing ─────────────────────────────────────────
  header('Step 1 -- Seller Creates Listing');

  const listingId = randomUUID();
  await events.listingCreated(sellerCtx, {
    listingId,
    title: 'NVIDIA RTX 4090 24GB',
    description: 'Factory-sealed, full manufacturer warranty',
    price: 1599.99,
    quantity: 10,
    category: 'electronics/gpus',
  });

  log('seller', `Listed "NVIDIA RTX 4090 24GB" at $1,599.99`);
  eventLine('listing', 'listing.created');

  if (live) {
    await sellerCtx.push();
    log('system', `${DIM}Pushed seller events to sequencer${RESET}`);
  }

  // ─── Step 2: Buyer Evaluates ────────────────────────────────────────
  header('Step 2 -- Buyer Evaluates Listing');

  const listPrice = 1599.99;

  // Simple evaluation logic (inline, no old agent class needed)
  const priceScore = 1 - (listPrice / BUDGET);
  const decision = priceScore > 0.3 ? 'negotiate' : 'skip';
  log('buyer', `Evaluation: priceScore=${priceScore.toFixed(2)}, decision="${decision}"`);

  // ─── Step 3: Negotiate ──────────────────────────────────────────────
  header('Step 3 -- Agent-to-Agent Negotiation');

  const buyerStrategy = buyerConcessionStrategy({
    listPrice: 1599.99,
    maxPrice: 1519.99,
    aggressiveness: 0.6,
  });

  const sellerStrategy = sellerConcessionStrategy({
    listPrice: 1599.99,
    floorPrice: 1440.00,
    firmness: 0.6,
  });

  const negotiation = await autoNegotiate({
    listingId,
    buyerCtx,
    sellerCtx,
    listPrice: 1599.99,
    buyerStrategy,
    sellerStrategy,
    maxRounds: 5,
  });

  // Print negotiation events from both contexts
  const negEvents = [...buyerCtx.events, ...sellerCtx.events]
    .filter(e => e.eventType?.startsWith('negotiation.') || e.entityType === 'negotiation');

  log('system', `Negotiation completed in ${negotiation.rounds} rounds`);
  for (const e of negEvents) {
    const etype = e.eventType || '';
    if (etype.includes('offer'))    log('buyer', `Opening offer submitted`);
    if (etype.includes('counter'))  log(e.sourceAgent === buyerCtx.agentId ? 'buyer' : 'seller', `Counter (round ${e.round || ''})`);
    if (etype.includes('accepted')) log(e.sourceAgent === buyerCtx.agentId ? 'buyer' : 'seller', `${GREEN}ACCEPTED${RESET}`);
    if (etype.includes('rejected')) log('system', `${RED}REJECTED${RESET}`);
    eventLine('negotiation', etype);
  }

  const finalPrice = typeof negotiation.finalPrice === 'object'
    ? negotiation.finalPrice.amount
    : (negotiation.finalPrice || 1599.99);

  log('system', `Negotiation result: ${negotiation.result} -- Final price: $${finalPrice.toFixed(2)}`);

  if (live) {
    await buyerCtx.push();
    await sellerCtx.push();
    log('system', `${DIM}Pushed negotiation events to sequencer${RESET}`);
  }

  // ─── Step 4: Purchase with Escrow ───────────────────────────────────
  header('Step 4 -- Purchase with Escrow');

  const orderId = randomUUID();
  await events.orderCreated(buyerCtx, {
    orderId,
    listingId,
    sellerId: sellerCtx.agentId,
    quantity: 1,
    totalAmount: finalPrice,
  });
  log('buyer', `Order created: ${orderId.slice(0, 8)}...`);
  eventLine('order', 'order.created');

  // Create escrow
  const { escrowId } = await escrowManager.create(buyerCtx, {
    orderId,
    amount: finalPrice,
    buyerId: buyerCtx.agentId,
    sellerId: sellerCtx.agentId,
    conditions: ['shipped', 'delivered'],
  });
  log('system', `Escrow created: ${escrowId.slice(0, 8)}... -- $${finalPrice.toFixed(2)} held`);
  eventLine('escrow', 'escrow.created');

  // Fund the order
  await events.orderFunded(buyerCtx, orderId, {
    escrowId,
    paymentMethod: 'x402',
    txHash: `0x${randomUUID().replace(/-/g, '')}`,
  });
  log('buyer', `Order funded via x402`);
  eventLine('order', 'order.funded');

  if (live) {
    await buyerCtx.push();
    log('system', `${DIM}Pushed purchase events to sequencer${RESET}`);
  }

  // ─── Step 5: Fulfillment ────────────────────────────────────────────
  header('Step 5 -- Fulfillment (Pick -> Pack -> Ship)');

  const items = [{ sku: 'GPU-4090', name: 'NVIDIA RTX 4090', quantity: 1, weight: 2.5 }];

  // Initiate
  await fulfillmentManager.initiate(fulfillmentCtx, orderId, {
    warehouseId: WAREHOUSE_ID,
    items,
    sellerId: sellerCtx.agentId,
  });
  log('fulfillment', `Fulfillment initiated at ${WAREHOUSE_ID}`);
  eventLine('fulfillment', 'fulfillment.initiated');

  // Pick
  await fulfillmentManager.pick(fulfillmentCtx, orderId);
  log('fulfillment', `Items picked from ${WAREHOUSE_ID}`);
  eventLine('fulfillment', 'fulfillment.picked');

  // Pack
  const totalWeight = items.reduce((sum, i) => sum + (i.weight || 0.5), 0);
  await fulfillmentManager.pack(fulfillmentCtx, orderId, {
    packageWeight: totalWeight,
    dimensions: { length: 14, width: 12, height: 8, unit: 'in' },
  });
  log('fulfillment', `Package packed (${totalWeight}kg)`);
  eventLine('fulfillment', 'fulfillment.packed');

  // Ship
  const carrier = 'FedEx';
  const trackingNumber = `FEDEX-${randomUUID().slice(0, 12).toUpperCase()}`;
  const estimatedDelivery = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
  await fulfillmentManager.ship(fulfillmentCtx, orderId, {
    carrier,
    trackingNumber,
    estimatedDelivery,
  });
  log('fulfillment', `Shipped via ${carrier} -- tracking: ${trackingNumber}`);
  eventLine('fulfillment', 'fulfillment.shipped');

  // Fulfill "shipped" escrow condition
  const shippedCondition = await escrowManager.fulfillCondition(fulfillmentCtx, escrowId, 'shipped', { trackingNumber, carrier });
  log('system', `Escrow condition "shipped" fulfilled`);
  eventLine('escrow', 'escrow.condition_met');

  if (live) {
    await fulfillmentCtx.push();
    log('system', `${DIM}Pushed fulfillment events to sequencer${RESET}`);
  }

  // ─── Step 6: Delivery ──────────────────────────────────────────────
  header('Step 6 -- Delivery Confirmation');

  await fulfillmentManager.deliver(fulfillmentCtx, orderId, {
    signedBy: 'J. Smith',
    photoHash: '0xabc123...delivery-photo-hash',
  });
  log('fulfillment', `Delivery confirmed -- signed by: J. Smith`);
  eventLine('fulfillment', 'fulfillment.delivered');

  // Fulfill "delivered" escrow condition
  const deliveredCondition = await escrowManager.fulfillCondition(fulfillmentCtx, escrowId, 'delivered', { signedBy: 'J. Smith' });
  log('system', `Escrow condition "delivered" fulfilled`);
  eventLine('escrow', 'escrow.condition_met');

  if (deliveredCondition.allConditionsMet) {
    log('system', `${GREEN}All escrow conditions met -- funds ready for release${RESET}`);
  }

  // Buyer confirms delivery
  await events.orderDelivered(buyerCtx, orderId, {
    deliveryProof: `confirmed-by-${buyerCtx.agentId}`,
  });
  log('buyer', `Delivery confirmed`);
  eventLine('order', 'order.delivered');

  // Release escrow
  const releaseResult = await escrowManager.release(buyerCtx, escrowId);
  log('system', `${GREEN}Escrow released: $${releaseResult.amount.toFixed(2)} -> ${SELLER_NAME}${RESET}`);
  eventLine('escrow', 'escrow.released');

  // Complete order
  await events.orderCompleted(buyerCtx, orderId, {
    escrowReleaseTx: `0x${randomUUID().replace(/-/g, '')}`,
  });
  eventLine('order', 'order.completed');

  if (live) {
    await buyerCtx.push();
    await fulfillmentCtx.push();
    log('system', `${DIM}Pushed delivery + escrow events to sequencer${RESET}`);
  }

  // ─── Step 7: Order-linked Review ────────────────────────────────────────
  header('Step 7 -- Order-linked Review');

  reputationManager.markOrderCompleted(orderId, buyerCtx.agentId, sellerCtx.agentId);

  const { purchaseMatched } = await reputationManager.submitReview(buyerCtx, {
    orderId,
    subjectId: sellerCtx.agentId,
    rating: 5,
    content: 'Excellent seller -- GPU was factory sealed and shipped fast. Agent-to-agent negotiation was smooth.',
  });

  log('buyer', `Review submitted: (order matched: ${purchaseMatched})`);
  eventLine('review', 'review.submitted');

  const sellerRep = reputationManager.getReputation(sellerCtx.agentId);
  log('system', `Seller reputation: ${sellerRep.averageRating}/5 (${sellerRep.totalReviews} reviews, ${sellerRep.purchaseMatchedReviews} order matches)`);

  if (live) {
    await buyerCtx.push();
    log('system', `${DIM}Pushed review events to sequencer${RESET}`);
  }

  // ─── Summary ────────────────────────────────────────────────────────
  header('Demo Complete -- Event Summary');

  const allEvents = [
    ...sellerCtx.events,
    ...buyerCtx.events,
    ...fulfillmentCtx.events,
  ];

  console.log(`  Mode:                       ${live ? 'LIVE (VES sequencer)' : 'LOCAL (in-memory)'}`);
  console.log(`  Total VES events generated: ${BOLD}${allEvents.length}${RESET}`);
  console.log(`  Negotiation rounds:         ${negotiation.rounds}`);
  console.log(`  Fulfillment steps:          4 (pick -> pack -> ship -> deliver)`);
  console.log(`  Escrow conditions:          2/2 fulfilled`);
  console.log(`  Final price:                $${finalPrice.toFixed(2)}`);
  console.log(`  Savings from negotiation:   $${(1599.99 - finalPrice).toFixed(2)} (${((1 - finalPrice / 1599.99) * 100).toFixed(1)}%)`);
  console.log('');

  console.log(`${DIM}  Events by agent:${RESET}`);
  console.log(`${DIM}    Seller (${sellerCtx.agentId}): ${sellerCtx.events.length}${RESET}`);
  console.log(`${DIM}    Buyer (${buyerCtx.agentId}): ${buyerCtx.events.length}${RESET}`);
  console.log(`${DIM}    Fulfillment (${fulfillmentCtx.agentId}): ${fulfillmentCtx.events.length}${RESET}`);

  if (live) {
    console.log('');
    console.log(`${GREEN}  Sequencer Stats:${RESET}`);
    for (const ctx of [sellerCtx, buyerCtx, fulfillmentCtx]) {
      const stats = ctx.getStats();
      console.log(`${DIM}    ${ctx.agentId}: total=${stats.total}, pending=${stats.pending}, synced=${stats.synced || 0}${RESET}`);
    }
  }

  console.log('');

  // Cleanup
  sellerCtx.close();
  buyerCtx.close();
  fulfillmentCtx.close();
}

main().catch(console.error);
