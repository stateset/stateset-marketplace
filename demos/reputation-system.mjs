#!/usr/bin/env node

/**
 * StateSet Marketplace — Order-linked Reputation Demo
 *
 * Demonstrates using AgentContext-based VES integration:
 * - Multiple transactions building seller reputation
 * - Local order matching
 * - Separate order eligibility and proof verification
 * - Reputation-based buyer decisions
 * - Dispute impact on trust scores
 *
 * Run: node demos/reputation-system.mjs
 */

import { randomUUID } from 'crypto';
import { createAgentContext, isSequencerAvailable } from '../protocol/sequencer-client.mjs';
import * as events from '../protocol/events.mjs';
import { ReputationManager } from '../protocol/reputation.mjs';

// ─── Colors ──────────────────────────────────────────────────────────────────
const GREEN   = '\x1b[32m';
const YELLOW  = '\x1b[33m';
const RED     = '\x1b[31m';
const CYAN    = '\x1b[36m';
const MAGENTA = '\x1b[35m';
const DIM     = '\x1b[2m';
const RESET   = '\x1b[0m';
const BOLD    = '\x1b[1m';

function header(text) {
  console.log(`\n${BOLD}${'='.repeat(60)}${RESET}`);
  console.log(`${BOLD}  ${text}${RESET}`);
  console.log(`${BOLD}${'='.repeat(60)}${RESET}\n`);
}

function stars(rating) {
  const full = Math.round(rating);
  return '\u2605'.repeat(full) + '\u2606'.repeat(5 - full);
}

function printReputation(name, rep) {
  console.log(`  ${name}:`);
  console.log(`    Overall:  ${rep.averageRating}/5 ${stars(parseFloat(rep.averageRating))} (${rep.totalReviews} reviews)`);
  console.log(`    Order matches: ${rep.purchaseMatchedAverage}/5 ${stars(parseFloat(rep.purchaseMatchedAverage))} (${rep.purchaseMatchedReviews} order matches)`);
}

function eventLine(entityType, eventType) {
  console.log(`${DIM}  -> VES Event: ${eventType} (${entityType})${RESET}`);
}

async function main() {
  // ─── Detect sequencer mode ──────────────────────────────────────────
  const live = await isSequencerAvailable();
  const MODE = live ? `${GREEN}LIVE${RESET}` : `${YELLOW}LOCAL${RESET}`;

  header(`StateSet Marketplace -- Order-linked Reputation Demo [${MODE}]`);

  // ─── Shared identifiers for this demo run ───────────────────────────
  const tenantId = randomUUID();
  const storeId  = randomUUID();

  console.log(`${DIM}  Mode:   ${live ? 'LIVE (VES sequencer connected)' : 'LOCAL (in-memory events)'}${RESET}`);
  console.log(`${DIM}  Tenant: ${tenantId.slice(0, 8)}... | Store: ${storeId.slice(0, 8)}...${RESET}`);

  // ─── Protocol managers ──────────────────────────────────────────────
  const reputationManager = new ReputationManager();

  // ─── Create Seller Contexts ─────────────────────────────────────────
  const sellerACtx = await createAgentContext({
    agentId: `seller-premium-goods-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const sellerBCtx = await createAgentContext({
    agentId: `seller-budget-outlet-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const sellerCCtx = await createAgentContext({
    agentId: `seller-new-vendor-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const SELLER_A_NAME = 'Premium Goods Inc';
  const SELLER_B_NAME = 'Budget Outlet';
  const SELLER_C_NAME = 'New Vendor (no history)';

  // ─── Phase 1: Build Transaction History ─────────────────────────────
  header('Phase 1 -- Building Transaction History');

  // Premium Goods: 5 completed orders, high ratings
  const premiumOrders = [
    { rating: 5, content: 'Excellent quality, fast shipping' },
    { rating: 5, content: 'Perfect condition, great packaging' },
    { rating: 4, content: 'Good product, slightly slow shipping' },
    { rating: 5, content: 'Outstanding service, will buy again' },
    { rating: 4, content: 'As described, smooth transaction' },
  ];

  for (let i = 0; i < premiumOrders.length; i++) {
    const orderId = `premium-order-${i}`;
    const buyerId = `past-buyer-${i}`;

    // Create a temporary buyer context for each historical buyer
    const pastBuyerCtx = await createAgentContext({
      agentId: buyerId,
      tenantId,
      storeId,
    });

    // Record the completed order
    reputationManager.markOrderCompleted(orderId, buyerId, sellerACtx.agentId);

    // Submit order-linked review through the protocol
    const { purchaseMatched } = await reputationManager.submitReview(pastBuyerCtx, {
      orderId,
      subjectId: sellerACtx.agentId,
      rating: premiumOrders[i].rating,
      content: premiumOrders[i].content,
    });

    console.log(`  ${DIM}${buyerId} -> ${SELLER_A_NAME}: ${stars(premiumOrders[i].rating)} ${purchaseMatched ? '(ORDER MATCH)' : ''}${RESET}`);
    pastBuyerCtx.close();
  }

  console.log('');

  // Budget Outlet: 3 transactions, mixed reviews
  const budgetOrders = [
    { rating: 3, content: 'Product OK but packaging was poor' },
    { rating: 2, content: 'Item arrived damaged, slow response' },
    { rating: 4, content: 'Good value for the price' },
  ];

  for (let i = 0; i < budgetOrders.length; i++) {
    const orderId = `budget-order-${i}`;
    const buyerId = `past-buyer-${i + 5}`;

    const pastBuyerCtx = await createAgentContext({
      agentId: buyerId,
      tenantId,
      storeId,
    });

    reputationManager.markOrderCompleted(orderId, buyerId, sellerBCtx.agentId);

    const { purchaseMatched } = await reputationManager.submitReview(pastBuyerCtx, {
      orderId,
      subjectId: sellerBCtx.agentId,
      rating: budgetOrders[i].rating,
      content: budgetOrders[i].content,
    });

    console.log(`  ${DIM}${buyerId} -> ${SELLER_B_NAME}: ${stars(budgetOrders[i].rating)} ${purchaseMatched ? '(ORDER MATCH)' : ''}${RESET}`);
    pastBuyerCtx.close();
  }

  if (live) {
    await sellerACtx.push();
    await sellerBCtx.push();
    console.log(`${DIM}  Pushed review events to sequencer${RESET}`);
  }

  // ─── Phase 2: Current Reputation Scores ─────────────────────────────
  header('Phase 2 -- Reputation Scores');

  printReputation(SELLER_A_NAME, reputationManager.getReputation(sellerACtx.agentId));
  console.log('');
  printReputation(SELLER_B_NAME, reputationManager.getReputation(sellerBCtx.agentId));
  console.log('');
  printReputation(SELLER_C_NAME, reputationManager.getReputation(sellerCCtx.agentId));

  // ─── Phase 3: Buyer Agent Decision Making ───────────────────────────
  header('Phase 3 -- Agent Purchase Decision');

  const buyerCtx = await createAgentContext({
    agentId: `buyer-smart-procurement-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const BUDGET = 500;
  const MIN_SELLER_RATING = 3.5;

  console.log(`  ${CYAN}Smart Procurement Agent${RESET} evaluating 3 sellers for purchase...`);
  console.log(`  Budget: $${BUDGET} | Min seller rating: ${MIN_SELLER_RATING}`);
  console.log('');

  const candidates = [
    { ctx: sellerACtx, name: SELLER_A_NAME, price: 199.99, listingId: randomUUID() },
    { ctx: sellerBCtx, name: SELLER_B_NAME, price: 149.99, listingId: randomUUID() },
    { ctx: sellerCCtx, name: SELLER_C_NAME, price: 169.99, listingId: randomUUID() },
  ];

  for (const c of candidates) {
    const rep = reputationManager.getReputation(c.ctx.agentId);

    // Evaluation logic
    let decision = 'skip';
    let reason = '';
    const priceScore = 1 - (c.price / BUDGET);
    const rating = parseFloat(rep.purchaseMatchedAverage || rep.averageRating);

    if (c.price > BUDGET) {
      reason = 'Over budget';
    } else if (rep.totalReviews > 0 && rating < MIN_SELLER_RATING) {
      reason = `Seller rating ${rating} below minimum ${MIN_SELLER_RATING}`;
    } else if (rep.totalReviews === 0) {
      reason = 'No transaction history -- risk too high';
    } else {
      const repScore = rating / 5;
      const total = priceScore * 0.6 + repScore * 0.4;
      decision = total > 0.3 ? 'buy' : 'negotiate';
    }

    const total = priceScore * 0.6 + (rating / 5) * 0.4;
    const statusColor = decision === 'buy' ? GREEN : decision === 'negotiate' ? YELLOW : RED;

    console.log(`  ${c.name}:`);
    console.log(`    Price: $${c.price} | Rep: ${rep.averageRating}/5 | Order matches: ${rep.purchaseMatchedReviews}`);
    console.log(`    Score: ${total.toFixed(3)} -> ${statusColor}${decision.toUpperCase()}${RESET}`);
    if (reason) console.log(`    ${DIM}Reason: ${reason}${RESET}`);
    console.log('');
  }

  // ─── Phase 4: Dispute Impact ────────────────────────────────────────
  header('Phase 4 -- Dispute Impact on Reputation');

  const arbiterCtx = await createAgentContext({
    agentId: `arbiter-marketplace-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  // Buyer disputes Budget Outlet order
  console.log(`  ${RED}past-buyer-6 files dispute against ${SELLER_B_NAME}${RESET}`);
  console.log(`  Reason: "Item arrived damaged, seller unresponsive"`);
  console.log('');

  const caseId = randomUUID();
  const disputeOrderId = 'budget-order-1';

  // Open dispute through VES events
  await events.disputeOpened(arbiterCtx, {
    caseId,
    orderId: disputeOrderId,
    buyerId: 'past-buyer-6',
    sellerId: sellerBCtx.agentId,
    reason: 'Item arrived damaged, seller unresponsive',
  });
  eventLine('dispute', 'dispute.opened');

  // Submit buyer evidence
  await events.disputeEvidenceSubmitted(arbiterCtx, caseId, {
    party: 'buyer',
    evidenceCount: 2,
  });
  eventLine('dispute', 'dispute.evidence_submitted');

  // Evaluate the dispute (scoring logic inline, matching arbitration agent's behavior)
  let buyerScore = 50;
  let sellerScore = 50;

  // Evidence: buyer has 2 pieces, seller has 0
  buyerScore += 2 * 5;  // +10 for buyer evidence
  // No fulfillment events (bad for seller)
  // Seller reputation
  const sellerBRep = reputationManager.getReputation(sellerBCtx.agentId);
  sellerScore += parseFloat(sellerBRep.purchaseMatchedAverage || 0) * 3;
  // Dispute reason includes "damaged" with evidence
  buyerScore += 10;

  const favorBuyer = buyerScore > sellerScore;
  const decision = {
    favor: favorBuyer ? 'buyer' : 'seller',
    buyerScore,
    sellerScore,
    action: favorBuyer ? 'refund' : 'release',
    reasoning: favorBuyer
      ? `Buyer evidence (${buyerScore}) outweighs seller evidence (${sellerScore}). No delivery confirmation found.`
      : `Seller evidence (${sellerScore}) outweighs buyer evidence (${buyerScore}).`,
  };

  // Record decision as VES event
  await events.disputeDecided(arbiterCtx, caseId, decision);
  eventLine('dispute', 'dispute.decided');

  console.log(`  ${MAGENTA}Arbitration Decision:${RESET}`);
  console.log(`    Favor: ${decision.favor === 'buyer' ? GREEN : RED}${decision.favor.toUpperCase()}${RESET}`);
  console.log(`    Buyer score: ${decision.buyerScore} | Seller score: ${decision.sellerScore}`);
  console.log(`    Action: ${decision.action}`);
  console.log(`    ${DIM}${decision.reasoning}${RESET}`);

  // Execute decision
  await events.disputeExecuted(arbiterCtx, caseId, {
    action: decision.action,
    escrowId: 'budget-escrow-1',
  });
  eventLine('dispute', 'dispute.executed');

  if (live) {
    await arbiterCtx.push();
    console.log(`${DIM}  Pushed dispute events to sequencer${RESET}`);
  }

  // ─── Final Reputation State ─────────────────────────────────────────
  header('Final Reputation State');

  printReputation(SELLER_A_NAME, reputationManager.getReputation(sellerACtx.agentId));
  console.log(`    ${GREEN}Trusted seller -- agents will prefer this vendor${RESET}`);
  console.log('');
  printReputation(SELLER_B_NAME, reputationManager.getReputation(sellerBCtx.agentId));
  console.log(`    ${YELLOW}Mixed reviews + dispute -- agents may avoid${RESET}`);
  console.log('');
  printReputation(SELLER_C_NAME, reputationManager.getReputation(sellerCCtx.agentId));
  console.log(`    ${DIM}No history -- agents need higher risk tolerance${RESET}`);
  console.log('');

  console.log(`${BOLD}Key insight:${RESET} Every review is backed by a VES purchase event.`);
  console.log(`This demo matches local orders. No STARK purchase proof was verified.`);
  console.log(`Agents autonomously adjust purchasing decisions based on order-linked reviews.`);

  // ─── Event Summary ──────────────────────────────────────────────────
  header('Event Summary');

  const allCtxs = [sellerACtx, sellerBCtx, sellerCCtx, buyerCtx, arbiterCtx];
  const totalEvents = allCtxs.reduce((sum, ctx) => sum + ctx.events.length, 0);

  console.log(`  Mode:                       ${live ? 'LIVE (VES sequencer)' : 'LOCAL (in-memory)'}`);
  console.log(`  Total VES events generated: ${BOLD}${totalEvents}${RESET}`);
  console.log(`  Order-linked reviews:           ${reputationManager.getReputation(sellerACtx.agentId).purchaseMatchedReviews + reputationManager.getReputation(sellerBCtx.agentId).purchaseMatchedReviews}`);
  console.log(`  Disputes processed:         1`);

  if (live) {
    console.log('');
    console.log(`${GREEN}  Sequencer Stats:${RESET}`);
    for (const ctx of allCtxs) {
      const stats = ctx.getStats();
      console.log(`${DIM}    ${ctx.agentId}: total=${stats.total}, pending=${stats.pending}, synced=${stats.synced || 0}${RESET}`);
    }
  }

  console.log('');

  // Cleanup
  for (const ctx of allCtxs) ctx.close();
}

main().catch(console.error);
