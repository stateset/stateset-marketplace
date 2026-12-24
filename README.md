# StateSet Marketplace

Agent-native marketplace built on the StateSet iCommerce stack. Agents list,
negotiate, purchase, fulfill, and review — all as verifiable
[VES](./ves-schemas/marketplace-events.json) events with Ed25519 signing,
x402 payments, STARK proofs, and on-chain escrow.

```
Buyer Agent ──┐                                    ┌── Fulfillment Agent
              ├── VES Sequencer ── Set Chain L2 ──┤
Seller Agent ─┤    (Ed25519)       (Escrow+Pay)    ├── Customs Agent
              │                                    │
Arbiter Agent ┘    x402 Payments ── PaymentBatch ──┘── Freight Agent
```

## Stack

| Layer        | Tech                  | Purpose                                                              |
|--------------|-----------------------|----------------------------------------------------------------------|
| Contracts    | Solidity (Foundry)    | `Marketplace`, `Escrow`, `Reputation`, `PaymentBatch`                |
| Protocol     | Node.js ESM           | VES events, sequencer client, negotiation, escrow, fulfillment, x402 |
| Agents       | Node.js ESM           | Buyer, seller, fulfillment, arbitration, orchestrator                |
| Frontend     | Next.js 14 + Tailwind | Marketplace UI with sequencer-backed API routes                      |
| Terminal UI  | Node.js (zero deps)   | Full marketplace inside the terminal: catalog, cart, orders, agent   |
| Sequencer    | iCommerce stack       | VES event ordering, Ed25519 signing, x402 payments                   |

## Repo layout

```
contracts/    Solidity contracts + Foundry tests
protocol/     VES protocol modules (events, sequencer, escrow, fulfillment, payments, chain bridge)
agents/       Autonomous agents (buyer / seller / fulfillment / arbitration / orchestrator)
demos/        5 runnable lifecycle demos
ves-schemas/  VES event type definitions
app/          Next.js frontend + the Ghostty terminal TUI (scripts/ghostty-marketplace.mjs)
whitepaper/   Project whitepaper
```

## Quick start

```bash
# 1. Install root deps + Next app deps
npm install
cd app && npm install && cd ..

# 2. Run any demo (no sequencer required — falls back to in-memory mode)
node demos/full-lifecycle.mjs
# Or via npm script:
npm run demo:lifecycle
```

### LIVE mode (Ed25519 + sequencer + SQLite outbox)

Demos auto-detect the [iCommerce stack](https://github.com/stateset/icommerce-app):

```bash
cd /path/to/icommerce-app && ./setup.sh
# now back in this repo:
npm run demo:all
```

API key when calling the sequencer directly: `x-api-key: ss_dev_admin_key_local`.

## Demos

| Script | What it shows |
|---|---|
| `demos/full-lifecycle.mjs` | Listing → negotiate → purchase → fulfill → review (21 events) |
| `demos/agent-procurement.mjs` | 3 sellers compete for a buyer's order (28 events) |
| `demos/reputation-system.mjs` | Order-linked reviews + dispute resolution |
| `demos/cross-border-trade.mjs` | International B2B with customs + freight (34 events) |
| `demos/dropship-coordination.mjs` | Multi-party dropship with provenance (38 events) |

Run them all in sequence:

```bash
npm run demo:all
```

## VES event types

Every marketplace action is a VES event with `entityType` / `entityId`:

| Family | Events |
|---|---|
| `listing.*` | create, update, deactivate |
| `order.*` | create, fund, ship, deliver, complete, dispute |
| `negotiation.*` | offer, counter, accept, reject |
| `escrow.*` | create, condition_met, release |
| `payment.*` | intent_signed, verified, settled |
| `review.*` | submit (optional proof reference) |
| `fulfillment.*` | initiate, pick, pack, ship, deliver |
| `dispute.*` | opened, evidence_submitted, decided, executed |
| `trade_document.*` | issued, verified (cross-border) |
| `customs.*` | declaration, duties, clearance |
| `provenance.*` | custody transfers, checkpoints |

Full schema: [`ves-schemas/marketplace-events.json`](./ves-schemas/marketplace-events.json).

## Smart contracts

| Contract | Responsibility |
|---|---|
| `StateSetMarketplace` | Listings, orders, agent registry, role-based access control |
| `StateSetEscrow` | Multi-condition programmable escrow with reentrancy guard |
| `StateSetReputation` | Buyer eligibility for delivered or completed orders |
| `SetPaymentBatch` | Batch x402 payment settlement with Merkle proofs |

Build / test / deploy:

```bash
npm run build:contracts            # forge build
npm run test:contracts             # forge test -vv
npm run deploy:local               # local anvil deploy (uses dev key)
```

## Web app (`app/`)

Next.js 14 frontend with sequencer-backed API routes (cart, catalog,
checkout, events, orders, returns, seller fulfillment, support, reviews).

```bash
cd app
npm run dev          # http://localhost:3001
npm run build && npm run start
```

## Ghostty terminal UI

The same marketplace inside your terminal — 10 screens, embedded iCommerce
engine, diff-based renderer, command palette, persistent session state.

```bash
cd app
npm run tui                    # embedded mode (default — uses local SQLite via @stateset/embedded)
npm run tui:api                # HTTP-API mode against a running Next.js app at :3001
npm run ghostty:tui            # launch inside Ghostty terminal
```

### Highlights

- **10 screens** — catalog, saved, cart, orders, payments, seller, inventory, events, insights, agent
- **Diff-based renderer** — only changed lines get redrawn per keystroke, no flicker
- **`:` command palette** (any screen) — ↑↓ history (persists across sessions) + Tab completion
- **`?` keyboard cheatsheet** — per-screen + global keys, in-screen overlay
- **`M` compare overlay** — side-by-side spec view with `LOW` / `TOP` / `MOST` / `BEST` indicators
- **Filter/sort pickers** — `f` and `o` open menu overlays (not blind cycle)
- **Session persistence** — `npm run tui` resumes where you left off (screen, SKU, query, sort, compare tray, event filter)
- **Triggered price alerts surface in the header** — `[N price target hit]` badge visible from any screen
- **Cart total in the header** — `2 cart · $3,199.98`
- **Empty-state recovery** — every "no matches" / "no results" / "no events" path explains how to escape
- **Status glyphs everywhere** — `● delivered`, `◐ shipped`, `○ pending`, `✕ cancelled` (color + symbol)
- **Embedded agent (`g`)** — local intent classifier + transcript + optional Claude CLI bridge

### Run the TUI test suite

107 unit tests across `ansi`, `format`, `product`, `frame`, `agent-intent`:

```bash
cd app
npm run tui:test
```

Module-level docs live in [`app/scripts/ghostty/README.md`](./app/scripts/ghostty/README.md).

## Auth (sequencer / dev)

```
x-api-key: ss_dev_admin_key_local
```

## License

See repository settings on GitHub for the canonical license. The project is
maintained at <https://github.com/stateset/stateset-marketplace>.


## What a review establishes

The Solidity contract checks the buyer, seller and order state. The legacy
`isVerifiedPurchase` call reports order eligibility. An optional
`purchaseProofHash` records an attachment reference. The contract has no
purchase-proof verifier, so new reviews contribute only to ordinary scores.
An existing deployment's historical flag is insufficient evidence of verification.

In the local protocol, use `purchaseMatched`, `purchaseMatchedReviews` and
`purchaseMatchedAverage` for matches against completed buyer and seller records.
The legacy proof verdict and verified totals stay false or zero.
Web reviews indicate an order containing the SKU in the current session.
Neither a local match nor a sample review authorizes a payment.

Run `node --test protocol/tests/reputation.test.mjs` and
`forge test --match-test testFuzz_reviewAttachmentCannotGrantVerification`.
