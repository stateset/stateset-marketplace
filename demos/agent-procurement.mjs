#!/usr/bin/env node

/**
 * StateSet Marketplace — Agent-to-Agent Procurement Demo
 *
 * Simulates a B2B procurement scenario using AgentContext-based VES integration:
 * - 3 seller agents compete for a buyer agent's order
 * - Buyer evaluates reputation, price, and terms
 * - Parallel negotiations with multiple sellers
 * - Best deal wins, escrow + fulfillment follows
 *
 * Run: node demos/agent-procurement.mjs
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

function log(color, label, msg) {
  console.log(`${color}[${label.padEnd(14)}]${RESET} ${msg}`);
}

function header(text) {
  console.log(`\n${BOLD}${'='.repeat(60)}${RESET}`);
  console.log(`${BOLD}  ${text}${RESET}`);
  console.log(`${BOLD}${'='.repeat(60)}${RESET}\n`);
}

function eventLine(entityType, eventType) {
  console.log(`${DIM}  -> VES Event: ${eventType} (${entityType})${RESET}`);
}

async function main() {
  // ─── Detect sequencer mode ──────────────────────────────────────────
  const live = await isSequencerAvailable();
  const MODE = live ? `${GREEN}LIVE${RESET}` : `${YELLOW}LOCAL${RESET}`;

  header(`StateSet Marketplace -- B2B Agent Procurement Demo [${MODE}]`);

  // ─── Shared identifiers for this demo run ───────────────────────────
  const tenantId = randomUUID();
  const storeId  = randomUUID();

  // ─── Protocol managers ──────────────────────────────────────────────
  const escrowManager = new EscrowManager();
  const reputationManager = new ReputationManager();
  const fulfillmentManager = new FulfillmentManager();

  // ─── Seller definitions ─────────────────────────────────────────────
  const sellerDefs = [
    {
      name: 'Alpha Supply Co',
      cost: 800,
      listPrice: 1199.99,
      floorMargin: 0.25,
      firmness: 0.7,
      color: CYAN,
    },
    {
      name: 'Beta Hardware Ltd',
      cost: 750,
      listPrice: 1099.99,
      floorMargin: 0.20,
      firmness: 0.5,
      color: GREEN,
    },
    {
      name: 'Gamma Tech Direct',
      cost: 850,
      listPrice: 1149.99,
      floorMargin: 0.15,
      firmness: 0.3,
      color: YELLOW,
    },
  ];

  // ─── Create AgentContexts ──────────────────────────────────────────
  const sellerCtxs = [];
  for (const def of sellerDefs) {
    const ctx = await createAgentContext({
      agentId: `seller-${def.name.toLowerCase().replace(/\s+/g, '-')}-${randomUUID().slice(0, 8)}`,
      tenantId,
      storeId,
    });
    sellerCtxs.push(ctx);
  }

  const buyerCtx = await createAgentContext({
    agentId: `buyer-datacenter-ops-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const fulfillmentCtx = await createAgentContext({
    agentId: `fulfillment-central-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  log(DIM, 'SYSTEM', `Mode: ${live ? 'LIVE (VES sequencer connected)' : 'LOCAL (in-memory events)'}`);
  log(DIM, 'SYSTEM', `Tenant: ${tenantId.slice(0, 8)}... | Store: ${storeId.slice(0, 8)}...`);

  // ─── Seed Reputation ───────────────────────────────────────────────
  // Alpha: 4.5 avg (strong) — use temporary buyer contexts for seeding
  for (let i = 0; i < 3; i++) {
    const orderId = `alpha-order-${i}`;
    reputationManager.markOrderCompleted(orderId, `past-buyer-${i}`, sellerCtxs[0].agentId);
    // Seed directly into scores (no ctx needed for historical data)
    if (!reputationManager.scores.has(sellerCtxs[0].agentId)) {
      reputationManager.scores.set(sellerCtxs[0].agentId, { total: 0, count: 0, matched: 0, matchedCount: 0 });
    }
    const score = reputationManager.scores.get(sellerCtxs[0].agentId);
    const rating = i === 0 ? 5 : 4;
    score.total += rating; score.count++;
    score.matched += rating; score.matchedCount++;
  }

  // Beta: 3.5 avg (decent)
  for (let i = 0; i < 2; i++) {
    const orderId = `beta-order-${i}`;
    reputationManager.markOrderCompleted(orderId, `past-buyer-${i}`, sellerCtxs[1].agentId);
    if (!reputationManager.scores.has(sellerCtxs[1].agentId)) {
      reputationManager.scores.set(sellerCtxs[1].agentId, { total: 0, count: 0, matched: 0, matchedCount: 0 });
    }
    const score = reputationManager.scores.get(sellerCtxs[1].agentId);
    const rating = i === 0 ? 4 : 3;
    score.total += rating; score.count++;
    score.matched += rating; score.matchedCount++;
  }
  // Gamma: new seller, no reviews

  // ─── Create Listings ──────────────────────────────────────────────
  header('Step 1 -- Sellers List Products');

  const listingIds = [];
  for (let i = 0; i < sellerDefs.length; i++) {
    const listingId = randomUUID();
    listingIds.push(listingId);

    await events.listingCreated(sellerCtxs[i], {
      listingId,
      title: '42U Server Rack -- Enterprise Grade',
      description: 'Full-depth, cable management, tool-less rails',
      price: sellerDefs[i].listPrice,
      quantity: 50,
      category: 'infrastructure/racks',
    });

    log(sellerDefs[i].color, sellerDefs[i].name, `Listed at $${sellerDefs[i].listPrice.toFixed(2)}`);
    eventLine('listing', 'listing.created');
  }

  if (live) {
    for (const ctx of sellerCtxs) await ctx.push();
    log(DIM, 'SYSTEM', `Pushed listing events to sequencer`);
  }

  // ─── Buyer Evaluates ───────────────────────────────────────────────
  header('Step 2 -- Buyer Evaluates All Sellers');

  const BUDGET = 1200;
  log(MAGENTA, 'DataCenter Ops', `Budget: $${BUDGET} | Evaluating ${sellerDefs.length} sellers...`);
  console.log('');

  const evaluations = sellerDefs.map((def, i) => {
    const rep = reputationManager.getReputation(sellerCtxs[i].agentId);
    const priceScore = 1 - (def.listPrice / BUDGET);
    const repScore = rep.totalReviews > 0 ? parseFloat(rep.averageRating) / 5 : 0;
    const total = priceScore * 0.6 + repScore * 0.4;
    const decision = def.listPrice > BUDGET ? 'skip' : (total > 0.3 ? 'buy' : 'negotiate');

    const repStr = rep.totalReviews > 0 ? `${rep.averageRating}/5 (${rep.purchaseMatchedReviews} order matches)` : 'No reviews';
    log(def.color, def.name, `Price: $${def.listPrice} | Rep: ${repStr} | Score: ${total.toFixed(2)} | ${decision.toUpperCase()}`);

    return { def, ctx: sellerCtxs[i], listingId: listingIds[i], rep, total, decision };
  });

  // ─── Parallel Negotiations ──────────────────────────────────────────
  header('Step 3 -- Parallel Negotiations');

  const negotiationResults = [];
  for (let i = 0; i < evaluations.length; i++) {
    const ev = evaluations[i];

    const bStrat = buyerConcessionStrategy({
      listPrice: ev.def.listPrice,
      maxPrice: Math.min(ev.def.listPrice * 0.95, BUDGET),
      aggressiveness: 0.5,
    });

    const floorPrice = ev.def.cost * (1 + ev.def.floorMargin);
    const sStrat = sellerConcessionStrategy({
      listPrice: ev.def.listPrice,
      floorPrice: Math.max(floorPrice, ev.def.listPrice * 0.7),
      firmness: ev.def.firmness,
    });

    const result = await autoNegotiate({
      listingId: ev.listingId,
      buyerCtx,
      sellerCtx: ev.ctx,
      listPrice: ev.def.listPrice,
      buyerStrategy: bStrat,
      sellerStrategy: sStrat,
      maxRounds: 5,
    });

    if (result.result === 'accepted') {
      const fp = typeof result.finalPrice === 'object' ? result.finalPrice.amount : result.finalPrice;
      log(ev.def.color, ev.def.name, `${GREEN}DEAL at $${fp.toFixed(2)}${RESET} (${result.rounds} rounds)`);
    } else {
      log(ev.def.color, ev.def.name, `${RED}NO DEAL${RESET} -- ${result.rounds} rounds, no agreement`);
    }

    negotiationResults.push({ ...ev, negotiation: result });
  }

  if (live) {
    await buyerCtx.push();
    for (const ctx of sellerCtxs) await ctx.push();
    log(DIM, 'SYSTEM', `Pushed negotiation events to sequencer`);
  }

  // ─── Select Best Deal ───────────────────────────────────────────────
  header('Step 4 -- Select Best Deal');

  function getPrice(neg) {
    const fp = neg.finalPrice;
    return typeof fp === 'object' ? fp.amount : fp;
  }

  const successfulDeals = negotiationResults
    .filter(r => r.negotiation.result === 'accepted')
    .sort((a, b) => {
      const priceA = getPrice(a.negotiation);
      const priceB = getPrice(b.negotiation);
      const repA = parseFloat(a.rep.averageRating || 0);
      const repB = parseFloat(b.rep.averageRating || 0);
      const scoreA = (1 - priceA / 1200) * 0.7 + (repA / 5) * 0.3;
      const scoreB = (1 - priceB / 1200) * 0.7 + (repB / 5) * 0.3;
      return scoreB - scoreA;
    });

  if (successfulDeals.length === 0) {
    log(RED, 'SYSTEM', 'No deals reached -- procurement failed');
    for (const ctx of [buyerCtx, fulfillmentCtx, ...sellerCtxs]) ctx.close();
    return;
  }

  const winner = successfulDeals[0];
  const finalPrice = getPrice(winner.negotiation);

  console.log(`  Deals available: ${successfulDeals.length}`);
  for (const deal of successfulDeals) {
    const isWinner = deal === winner;
    const mark = isWinner ? `${GREEN}<- SELECTED${RESET}` : '';
    console.log(`    ${deal.def.name}: $${getPrice(deal.negotiation).toFixed(2)} ${mark}`);
  }

  log(MAGENTA, 'DataCenter Ops', `Selected ${winner.def.name} at $${finalPrice.toFixed(2)}`);

  // ─── Execute Purchase ───────────────────────────────────────────────
  header('Step 5 -- Purchase & Escrow');

  const orderId = randomUUID();
  await events.orderCreated(buyerCtx, {
    orderId,
    listingId: winner.listingId,
    sellerId: winner.ctx.agentId,
    quantity: 1,
    totalAmount: finalPrice,
  });
  log(MAGENTA, 'DataCenter Ops', `Order ${orderId.slice(0, 8)}... created`);
  eventLine('order', 'order.created');

  const { escrowId } = await escrowManager.create(buyerCtx, {
    orderId,
    amount: finalPrice,
    buyerId: buyerCtx.agentId,
    sellerId: winner.ctx.agentId,
    conditions: ['shipped', 'delivered'],
  });
  log(DIM, 'ESCROW', `$${finalPrice.toFixed(2)} locked in escrow ${escrowId.slice(0, 8)}...`);
  eventLine('escrow', 'escrow.created');

  await events.orderFunded(buyerCtx, orderId, {
    escrowId,
    paymentMethod: 'x402',
    txHash: `0x${randomUUID().replace(/-/g, '')}`,
  });
  eventLine('order', 'order.funded');

  if (live) {
    await buyerCtx.push();
    log(DIM, 'SYSTEM', `Pushed purchase events to sequencer`);
  }

  // ─── Fulfillment ───────────────────────────────────────────────────
  header('Step 6 -- Fulfillment');

  const items = [{ sku: 'SERVER-RACK-42U', name: '42U Server Rack', quantity: 1, weight: 45 }];

  await fulfillmentManager.initiate(fulfillmentCtx, orderId, {
    warehouseId: 'WH-CENTRAL-001',
    items,
    sellerId: winner.ctx.agentId,
  });

  await fulfillmentManager.pick(fulfillmentCtx, orderId);
  await fulfillmentManager.pack(fulfillmentCtx, orderId, {
    packageWeight: 45,
    dimensions: { length: 48, width: 30, height: 84, unit: 'in' },
  });

  const carrier = 'FedEx Freight';
  const trackingNumber = `FEDEX-${randomUUID().slice(0, 12).toUpperCase()}`;
  await fulfillmentManager.ship(fulfillmentCtx, orderId, {
    carrier,
    trackingNumber,
    estimatedDelivery: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString(),
  });
  log(YELLOW, 'Fulfillment', `Shipped via ${carrier} -- ${trackingNumber}`);

  // Escrow condition: shipped
  await escrowManager.fulfillCondition(fulfillmentCtx, escrowId, 'shipped', { trackingNumber, carrier });

  // Delivery
  await fulfillmentManager.deliver(fulfillmentCtx, orderId, {
    signedBy: 'DataCenter Receiving',
    photoHash: '0xdelivery-proof-hash',
  });
  log(YELLOW, 'Fulfillment', `Delivered and signed for`);

  // Escrow condition: delivered
  await escrowManager.fulfillCondition(fulfillmentCtx, escrowId, 'delivered', { signedBy: 'DataCenter Receiving' });

  // Release escrow
  const releaseResult = await escrowManager.release(buyerCtx, escrowId);
  log(DIM, 'ESCROW', `${GREEN}$${releaseResult.amount.toFixed(2)} released to ${winner.def.name}${RESET}`);

  await events.orderCompleted(buyerCtx, orderId, {
    escrowReleaseTx: `0x${randomUUID().replace(/-/g, '')}`,
  });

  if (live) {
    await fulfillmentCtx.push();
    await buyerCtx.push();
    log(DIM, 'SYSTEM', `Pushed fulfillment + escrow events to sequencer`);
  }

  // ─── Review ─────────────────────────────────────────────────────────
  header('Step 7 -- Order-linked Review');

  reputationManager.markOrderCompleted(orderId, buyerCtx.agentId, winner.ctx.agentId);
  await reputationManager.submitReview(buyerCtx, {
    orderId,
    subjectId: winner.ctx.agentId,
    rating: 5,
    content: 'Excellent B2B transaction. Competitive pricing, fast fulfillment.',
  });
  log(MAGENTA, 'DataCenter Ops', `Order-linked review submitted`);
  eventLine('review', 'review.submitted');

  const updatedRep = reputationManager.getReputation(winner.ctx.agentId);
  log(DIM, 'REPUTATION', `${winner.def.name}: ${updatedRep.averageRating}/5 (${updatedRep.totalReviews} reviews)`);

  if (live) {
    await buyerCtx.push();
    log(DIM, 'SYSTEM', `Pushed review events to sequencer`);
  }

  // ─── Summary ────────────────────────────────────────────────────────
  header('Procurement Summary');

  const totalEvents = sellerCtxs.reduce((sum, ctx) => sum + ctx.events.length, 0) +
    buyerCtx.events.length + fulfillmentCtx.events.length;

  console.log(`  Mode:                   ${live ? 'LIVE (VES sequencer)' : 'LOCAL (in-memory)'}`);
  console.log(`  Sellers evaluated:      ${sellerDefs.length}`);
  console.log(`  Negotiations run:       ${sellerDefs.length}`);
  console.log(`  Deals reached:          ${successfulDeals.length}`);
  console.log(`  Selected seller:        ${winner.def.name}`);
  console.log(`  List price:             $${winner.def.listPrice.toFixed(2)}`);
  console.log(`  Final price:            $${finalPrice.toFixed(2)}`);
  console.log(`  Savings:                $${(winner.def.listPrice - finalPrice).toFixed(2)} (${((1 - finalPrice / winner.def.listPrice) * 100).toFixed(1)}%)`);
  console.log(`  Total VES events:       ${totalEvents}`);
  console.log(`  Escrow status:          Released`);
  console.log(`  Fulfillment:            Complete`);

  if (live) {
    console.log('');
    console.log(`${GREEN}  Sequencer Stats:${RESET}`);
    for (const ctx of [buyerCtx, fulfillmentCtx, ...sellerCtxs]) {
      const stats = ctx.getStats();
      console.log(`${DIM}    ${ctx.agentId}: total=${stats.total}, pending=${stats.pending}, synced=${stats.synced || 0}${RESET}`);
    }
  }

  console.log('');

  // Cleanup
  for (const ctx of [buyerCtx, fulfillmentCtx, ...sellerCtxs]) ctx.close();
}

main().catch(console.error);
