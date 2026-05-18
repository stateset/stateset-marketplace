/**
 * Arbitration Agent — Autonomous dispute resolution for the StateSet Marketplace
 *
 * Capabilities:
 * - Evaluate disputes based on VES event evidence
 * - Score evidence from both parties
 * - Render binding decisions
 * - Trigger escrow release or refund
 *
 * All dispute lifecycle events are VES events appended through the AgentContext.
 */

import { randomUUID } from 'crypto';
import * as events from '../protocol/events.mjs';

export class ArbitrationAgent {
  /**
   * @param {Object} opts
   * @param {import('../protocol/sequencer-client.mjs').AgentContext} opts.ctx - AgentContext with appendEvent/push
   * @param {string}  [opts.name]
   * @param {import('../protocol/escrow.mjs').EscrowManager} [opts.escrowManager]
   */
  constructor({ ctx, name, escrowManager = null }) {
    this.ctx = ctx;
    this.agentId = ctx.agentId;
    this.name = name || this.agentId;
    this.escrowManager = escrowManager;
    this.cases = new Map();
  }

  /**
   * Open a dispute case — appends a dispute.opened VES event
   */
  async openCase({ orderId, buyerId, sellerId, reason, buyerEvidence = [], sellerEvidence = [] }) {
    const caseId = randomUUID();

    const disputeCase = {
      caseId,
      orderId,
      buyerId,
      sellerId,
      reason,
      buyerEvidence,
      sellerEvidence,
      status: 'open',
      score: { buyer: 0, seller: 0 },
      decision: null,
      openedAt: new Date().toISOString(),
    };

    await events.disputeOpened(this.ctx, {
      caseId,
      orderId,
      buyerId,
      sellerId,
      reason,
    });

    this.cases.set(caseId, disputeCase);

    return { caseId };
  }

  /**
   * Submit evidence for a case — appends a dispute.evidence_submitted VES event
   */
  async submitEvidence(caseId, party, evidenceHashes) {
    const c = this._getCase(caseId);
    if (c.status !== 'open') throw new Error('Case is not open');

    if (party === 'buyer') {
      c.buyerEvidence.push(...evidenceHashes);
    } else {
      c.sellerEvidence.push(...evidenceHashes);
    }

    await events.disputeEvidenceSubmitted(this.ctx, caseId, {
      party,
      evidenceCount: evidenceHashes.length,
    });
  }

  /**
   * Evaluate the dispute and render a decision — appends a dispute.decided VES event
   *
   * Scoring rules:
   * - VES event trail completeness (was fulfillment properly tracked?)
   * - Timeliness (did seller ship on time?)
   * - Evidence quality (number and type of proofs)
   * - Reputation history
   */
  async evaluate(caseId, { orderEvents = [], fulfillmentEvents = [], buyerReputation = null, sellerReputation = null } = {}) {
    const c = this._getCase(caseId);
    if (c.status !== 'open') throw new Error('Case is not open');

    let buyerScore = 50;  // start neutral
    let sellerScore = 50;

    // Factor 1: Evidence volume
    buyerScore += c.buyerEvidence.length * 5;
    sellerScore += c.sellerEvidence.length * 5;

    // Factor 2: VES event trail — seller gets points for complete fulfillment trail
    const hasShipEvent = fulfillmentEvents.some(e => e.event_type?.includes('shipped') || e.eventType?.includes('shipped'));
    const hasDeliverEvent = fulfillmentEvents.some(e => e.event_type?.includes('delivered') || e.eventType?.includes('delivered'));
    if (hasShipEvent) sellerScore += 15;
    if (hasDeliverEvent) sellerScore += 20;

    // Factor 3: Reputation
    if (sellerReputation) {
      const rating = parseFloat(sellerReputation.verifiedAverage || 0);
      sellerScore += rating * 3;
    }
    if (buyerReputation) {
      const rating = parseFloat(buyerReputation.verifiedAverage || 0);
      buyerScore += rating * 3;
    }

    // Factor 4: Dispute reason analysis
    const reason = c.reason.toLowerCase();
    if (reason.includes('not received') && !hasDeliverEvent) buyerScore += 20;
    if (reason.includes('not as described') && c.buyerEvidence.length > 0) buyerScore += 15;
    if (reason.includes('damaged') && c.buyerEvidence.length > 0) buyerScore += 10;

    c.score = { buyer: buyerScore, seller: sellerScore };

    // Decision
    const favorBuyer = buyerScore > sellerScore;
    c.decision = {
      favor: favorBuyer ? 'buyer' : 'seller',
      buyerScore,
      sellerScore,
      action: favorBuyer ? 'refund' : 'release',
      reasoning: favorBuyer
        ? `Buyer evidence (${buyerScore}) outweighs seller evidence (${sellerScore}). ${!hasDeliverEvent ? 'No delivery confirmation found.' : ''}`
        : `Seller evidence (${sellerScore}) outweighs buyer evidence (${buyerScore}). ${hasDeliverEvent ? 'Delivery was confirmed.' : ''}`,
    };
    c.status = 'decided';

    await events.disputeDecided(this.ctx, caseId, c.decision);

    return { decision: c.decision };
  }

  /**
   * Execute the decision (release or refund escrow) — appends a dispute.executed VES event
   */
  async execute(caseId, escrowId) {
    const c = this._getCase(caseId);
    if (c.status !== 'decided') throw new Error('Case has no decision yet');
    if (!this.escrowManager) throw new Error('No escrow manager configured');

    let result;
    if (c.decision.action === 'refund') {
      // In the on-chain version, this would call escrow.refund()
      result = { action: 'refund', party: c.buyerId };
    } else {
      result = this.escrowManager.release(this.ctx, escrowId);
    }

    c.status = 'executed';

    await events.disputeExecuted(this.ctx, caseId, {
      action: c.decision.action,
      escrowId,
    });

    return { result };
  }

  _getCase(caseId) {
    const c = this.cases.get(caseId);
    if (!c) throw new Error(`Case ${caseId} not found`);
    return c;
  }

  getCase(caseId) {
    return this.cases.get(caseId);
  }

  getStatus() {
    const cases = [...this.cases.values()];
    return {
      agentId: this.agentId,
      openCases: cases.filter(c => c.status === 'open').length,
      decidedCases: cases.filter(c => c.status === 'decided').length,
      executedCases: cases.filter(c => c.status === 'executed').length,
      totalEvents: this.ctx.events.length,
    };
  }
}
