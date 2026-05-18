# StateSet Marketplace

## What This Is

Agent-native marketplace built on the StateSet iCommerce stack. Agents list, negotiate, purchase, fulfill, and review — all as verifiable VES events with Ed25519 signing, x402 payments, STARK proofs, and on-chain escrow.

## Architecture

```
Buyer Agent ──┐                                    ┌── Fulfillment Agent
              ├── VES Sequencer ── Set Chain L2 ──┤
Seller Agent ─┤    (Ed25519)       (Escrow+Pay)    ├── Customs Agent
              │                                    │
Arbiter Agent ┘    x402 Payments ── PaymentBatch ──┘── Freight Agent
```

## Stack

| Layer | Tech | Purpose |
|-------|------|---------|
| Contracts | Solidity (Foundry) | Marketplace, Escrow, Reputation, PaymentBatch |
| Protocol | Node.js ESM | VES events, sequencer client, negotiation, escrow, fulfillment, x402 payments, chain bridge |
| Agents | Node.js ESM | Buyer, seller, fulfillment, arbitration + orchestrator |
| Frontend | Next.js + Tailwind | Marketplace UI with sequencer API routes |
| Sequencer | iCommerce stack | VES event ordering, Ed25519 signing, x402 payments |

## Key Contracts

- **StateSetMarketplace** — Listings, orders, agent registry, role-based access control
- **StateSetEscrow** — Multi-condition programmable escrow with reentrancy guard
- **StateSetReputation** — Verified-purchase reviews with STARK proof placeholder
- **SetPaymentBatch** — Batch x402 payment settlement with Merkle proofs

## VES Event Types

All marketplace actions are VES events with entityType/entityId:
- `listing.*` — create, update, deactivate
- `order.*` — create, fund, ship, deliver, complete, dispute
- `negotiation.*` — offer, counter, accept, reject
- `escrow.*` — create, condition_met, release
- `payment.*` — intent_signed, verified, settled
- `review.*` — submit (requires purchase proof)
- `fulfillment.*` — initiate, pick, pack, ship, deliver
- `dispute.*` — opened, evidence_submitted, decided, executed
- `trade_document.*` — issued, verified (cross-border)
- `customs.*` — declaration, duties, clearance
- `provenance.*` — custody transfers, checkpoints

## Running Demos

```bash
node demos/full-lifecycle.mjs           # Listing → negotiate → purchase → fulfill → review (21 events)
node demos/agent-procurement.mjs        # 3 sellers compete for buyer's order (28 events)
node demos/reputation-system.mjs        # Verified reviews + dispute resolution
node demos/cross-border-trade.mjs       # International B2B with customs + freight (34 events)
node demos/dropship-coordination.mjs    # Multi-party dropship with provenance (38 events)
```

## Sequencer Integration

Demos auto-detect if the VES sequencer is running:
- **LIVE mode**: Ed25519 signing, SQLite outbox, push to sequencer
- **LOCAL mode**: Same event structure, in-memory storage

Requires the iCommerce stack for LIVE mode:
```bash
cd /home/dom/icommerce-app && ./setup.sh
```

## Auth

Sequencer API key: `x-api-key: ss_dev_admin_key_local`

## Project Structure

- `contracts/` — Solidity contracts (Foundry): Marketplace, Escrow, Reputation, PaymentBatch
- `protocol/` — VES protocol layer: events, sequencer client, negotiation, escrow, fulfillment, payments, chain bridge
- `agents/` — Autonomous agents: buyer, seller, fulfillment, arbitration, orchestrator
- `demos/` — 5 runnable demo scripts
- `app/` — Next.js frontend with API routes
- `ves-schemas/` — VES event type definitions
