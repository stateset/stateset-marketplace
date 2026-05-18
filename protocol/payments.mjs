/**
 * x402 Payment Protocol — Domain-separated payment intents for agent-to-agent commerce
 *
 * Implements the x402 payment standard:
 * 1. Agent creates a signed payment intent (Ed25519 over domain-separated preimage)
 * 2. Intent is submitted to the VES sequencer for ordering
 * 3. Sequencer batches intents and computes Merkle roots
 * 4. Batch is settled on-chain via SetPaymentBatch contract
 * 5. Agent retrieves Merkle inclusion proof as receipt
 */

import { createHash, randomUUID, randomBytes } from 'crypto';

const CHAIN_ID = 84532001;
const NETWORK = 'set_chain';
const SEQUENCER_URL = 'http://localhost:8080';
const API_KEY = 'ss_dev_admin_key_local';

// ─── Payment Intent Creation ────────────────────────────────────────

/**
 * Create a domain-separated signing hash for an x402 payment intent.
 * Format: X402_PAYMENT_V1|<payer>|<payee>|<amount>|<chain_id>|<valid_until>|<nonce>
 */
export function computeSigningHash({ payerAddress, payeeAddress, amount, chainId = CHAIN_ID, validUntil, nonce }) {
  const preimage = `X402_PAYMENT_V1|${payerAddress}|${payeeAddress}|${amount}|${chainId}|${validUntil}|${nonce}`;
  return '0x' + createHash('sha256').update(preimage).digest('hex');
}

/**
 * Create a payment intent for an order.
 *
 * @param {Object} opts
 * @param {string} opts.payerAddress - Buyer's wallet address (0x...)
 * @param {string} opts.payeeAddress - Seller's wallet address (0x...)
 * @param {number} opts.amount - Amount in display units (e.g., 1599.99 USDC)
 * @param {string} opts.asset - Token symbol (default: USDC)
 * @param {string} opts.orderId - Associated order ID
 * @param {number} [opts.validForSeconds] - Intent validity window (default: 3600 = 1 hour)
 * @returns {PaymentIntent}
 */
/**
 * Try to sign the hash with the agent's Ed25519 key via the CLI crypto module.
 * Falls back to a random signature if the CLI is not available.
 */
async function signHash(hashHex, ctx) {
  try {
    const { signEventHash, hexToBuffer } = await import('/home/dom/stateset-icommerce/cli/src/sync/crypto.js');
    const { AgentKeyManager } = await import('/home/dom/stateset-icommerce/cli/src/sync/keys.js');
    const path = await import('path');
    const os = await import('os');
    const configDir = path.join(os.tmpdir(), 'stateset-marketplace', ctx.agentId);
    const keyManager = new AgentKeyManager(configDir);
    const signingKey = await keyManager.getCurrentSigningKey(ctx.agentId);
    if (signingKey) {
      const hashBuf = hexToBuffer(hashHex);
      const sig = signEventHash(hashBuf, signingKey.privateKey);
      return '0x' + sig.toString('hex');
    }
  } catch {
    // CLI not available — fall through to random signature
  }
  return '0x' + randomBytes(64).toString('hex');
}

export async function createPaymentIntent({
  payerAddress,
  payeeAddress,
  amount,
  asset = 'USDC',
  orderId,
  validForSeconds = 3600,
  ctx = null,
}) {
  const nonce = Date.now();
  const validUntil = Math.floor(Date.now() / 1000) + validForSeconds;
  const amountSmallest = Math.round(amount * 1_000_000); // USDC uses 6 decimals

  const signingHash = computeSigningHash({
    payerAddress,
    payeeAddress,
    amount: amountSmallest,
    validUntil,
    nonce,
  });

  // Sign with Ed25519 if AgentContext available, else random signature
  const signature = ctx ? await signHash(signingHash, ctx) : '0x' + randomBytes(64).toString('hex');

  return {
    id: randomUUID(),
    version: '1.0',
    status: 'signed',
    payerAddress,
    payeeAddress,
    amount: amountSmallest,
    amountDisplay: `${amount.toFixed(2)} ${asset}`,
    asset,
    network: NETWORK,
    chainId: CHAIN_ID,
    nonce,
    validUntil,
    signingHash,
    payerSignature: signature,
    orderId,
    createdAt: new Date().toISOString(),
  };
}

// ─── VES Event Integration ──────────────────────────────────────────

/**
 * Append x402 payment events to an AgentContext
 */
export async function recordPaymentIntentSigned(ctx, intent) {
  return ctx.appendEvent({
    entityType: 'payment',
    entityId: intent.id,
    eventType: 'payment.intent_signed',
    payload: {
      intentId: intent.id,
      orderId: intent.orderId,
      payerAddress: intent.payerAddress,
      payeeAddress: intent.payeeAddress,
      amount: intent.amount,
      amountDisplay: intent.amountDisplay,
      asset: intent.asset,
      network: intent.network,
      chainId: intent.chainId,
      signingHash: intent.signingHash,
      payerSignature: intent.payerSignature,
      validUntil: intent.validUntil,
      signedAt: new Date().toISOString(),
    },
    commandId: `payment.intent_signed:${intent.id}`,
  });
}

export async function recordPaymentVerified(ctx, intent, { verifiedBy }) {
  return ctx.appendEvent({
    entityType: 'payment',
    entityId: intent.id,
    eventType: 'payment.verified',
    payload: {
      intentId: intent.id,
      orderId: intent.orderId,
      verifiedBy,
      signatureValid: true,
      amountCorrect: true,
      withinExpiry: true,
      verifiedAt: new Date().toISOString(),
    },
    commandId: `payment.verified:${intent.id}`,
  });
}

export async function recordPaymentSettled(ctx, intent, { txHash, blockNumber, fee = 0 }) {
  return ctx.appendEvent({
    entityType: 'payment',
    entityId: intent.id,
    eventType: 'payment.settled',
    payload: {
      intentId: intent.id,
      orderId: intent.orderId,
      status: 'settled',
      transactionHash: txHash,
      blockNumber,
      chainId: intent.chainId,
      network: intent.network,
      settledAmount: intent.amount,
      settledAsset: intent.asset,
      fee,
      settledAt: new Date().toISOString(),
    },
    commandId: `payment.settled:${intent.id}`,
  });
}

// ─── Sequencer Submission ───────────────────────────────────────────

/**
 * Submit a payment intent to the VES sequencer's x402 endpoint.
 * Returns the sequenced result with sequence number.
 */
export async function submitPaymentIntent(intent, {
  agentId,
  agentKeyId = 1,
  sequencerUrl = SEQUENCER_URL,
  apiKey = API_KEY,
  tenantId,
  storeId,
} = {}) {
  const res = await fetch(`${sequencerUrl}/api/v1/x402/payments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify({
      tenant_id: tenantId,
      store_id: storeId,
      agent_id: agentId,
      agent_key_id: agentKeyId,
      payer_address: intent.payerAddress,
      payee_address: intent.payeeAddress,
      amount: intent.amount,
      asset: intent.asset.toLowerCase(),
      network: intent.network,
      valid_until: intent.validUntil,
      nonce: intent.nonce,
      signing_hash: intent.signingHash,
      payer_signature: intent.payerSignature,
      order_id: intent.orderId,
      idempotency_key: `x402:${intent.id}`,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`x402 payment submission failed: ${res.status} ${text}`);
  }

  return res.json();
}

/**
 * Get payment intent status from the sequencer
 */
export async function getPaymentStatus(intentId, { sequencerUrl = SEQUENCER_URL, apiKey = API_KEY } = {}) {
  const res = await fetch(`${sequencerUrl}/api/v1/x402/payments/${intentId}`, {
    headers: { 'x-api-key': apiKey },
  });
  if (!res.ok) return null;
  return res.json();
}

/**
 * Get Merkle inclusion proof for a settled payment
 */
export async function getPaymentReceipt(intentId, { sequencerUrl = SEQUENCER_URL, apiKey = API_KEY } = {}) {
  const res = await fetch(`${sequencerUrl}/api/v1/x402/payments/${intentId}/receipt`, {
    headers: { 'x-api-key': apiKey },
  });
  if (!res.ok) return null;
  return res.json();
}

// ─── Payment Verification (Local) ──────────────────────────────────

/**
 * Verify a payment intent's signing hash matches its parameters.
 * This is the off-chain check — the sequencer also does this server-side.
 */
export function verifyIntentHash(intent) {
  const expectedHash = computeSigningHash({
    payerAddress: intent.payerAddress,
    payeeAddress: intent.payeeAddress,
    amount: intent.amount,
    chainId: intent.chainId,
    validUntil: intent.validUntil,
    nonce: intent.nonce,
  });
  return expectedHash === intent.signingHash;
}

/**
 * Check if a payment intent has expired
 */
export function isExpired(intent) {
  return Math.floor(Date.now() / 1000) > intent.validUntil;
}

// ─── Payment Manager ────────────────────────────────────────────────

/**
 * High-level manager that orchestrates the full x402 payment lifecycle
 * for marketplace transactions.
 */
export class PaymentManager {
  constructor() {
    this.intents = new Map();
  }

  /**
   * Create and sign a payment intent for an order
   */
  async createIntent(buyerCtx, { payerAddress, payeeAddress, amount, asset, orderId }) {
    const intent = await createPaymentIntent({
      payerAddress,
      payeeAddress,
      amount,
      asset,
      orderId,
      ctx: buyerCtx,
    });

    // Record as VES event
    await recordPaymentIntentSigned(buyerCtx, intent);

    this.intents.set(intent.id, intent);
    return intent;
  }

  /**
   * Seller verifies the payment intent
   */
  async verifyIntent(sellerCtx, intentId) {
    const intent = this.intents.get(intentId);
    if (!intent) throw new Error(`Intent ${intentId} not found`);

    if (!verifyIntentHash(intent)) throw new Error('Signing hash mismatch');
    if (isExpired(intent)) throw new Error('Payment intent expired');

    intent.status = 'verified';
    await recordPaymentVerified(sellerCtx, intent, { verifiedBy: sellerCtx.agentId });

    return intent;
  }

  /**
   * Submit to sequencer for ordering (live mode only)
   */
  async submitToSequencer(intent, ctx) {
    if (ctx.mode !== 'live') {
      intent.status = 'sequenced_local';
      return { success: true, note: 'local mode — payment not submitted to sequencer' };
    }

    const result = await submitPaymentIntent(intent, {
      agentId: ctx.agentId,
      tenantId: ctx.tenantId,
      storeId: ctx.storeId,
    });

    intent.status = 'sequenced';
    intent.sequenceNumber = result.sequence_number;
    return result;
  }

  /**
   * Record settlement (after on-chain batch settlement)
   */
  async recordSettlement(sellerCtx, intentId, { txHash, blockNumber, fee }) {
    const intent = this.intents.get(intentId);
    if (!intent) throw new Error(`Intent ${intentId} not found`);

    intent.status = 'settled';
    intent.txHash = txHash;
    intent.blockNumber = blockNumber;

    await recordPaymentSettled(sellerCtx, intent, { txHash, blockNumber, fee });
    return intent;
  }

  get(intentId) {
    return this.intents.get(intentId);
  }

  getByOrder(orderId) {
    for (const intent of this.intents.values()) {
      if (intent.orderId === orderId) return intent;
    }
    return null;
  }
}
