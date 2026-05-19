import { isQuestionLike } from './format.mjs';

/**
 * Pure pattern matchers for the marketplace REPL agent.
 *
 * These were extracted from `MarketplaceTui.runAgentCommand` so they can be
 * tested in isolation. They have no side effects and don't touch state —
 * just `(input) → classification`.
 *
 * The richer intent cascade in `runAgentCommand` will be migrated here in
 * follow-up iterations.
 */

const DESTINATION_ALIASES = {
  catalog: ['catalog', 'products', 'listings', 'market'],
  saved: ['saved', 'watchlist'],
  cart: ['cart', 'basket'],
  orders: ['orders', 'order'],
  payments: ['payments', 'payment', 'ledger', 'captures'],
  seller: ['seller', 'fulfillment'],
  inventory: ['inventory', 'stock'],
  events: ['events', 'audit', 'ves'],
  insights: ['insights', 'analytics', 'pulse', 'deals'],
  agent: ['agent', 'repl'],
};

/**
 * Parse `open <screen>` / `go to <screen>` / `show <screen>` commands.
 * Returns the canonical screen name or null if the input doesn't match.
 */
export function agentDestination(lower) {
  const match = lower.match(/^(?:open|go to|goto|show)\s+([a-z-]+)/);
  if (!match) return null;
  const alias = match[1];
  for (const [screen, aliases] of Object.entries(DESTINATION_ALIASES)) {
    if (aliases.includes(alias)) return screen;
  }
  return null;
}

/**
 * Detect a seller fulfillment verb. Returns one of
 * 'confirm' | 'process' | 'ship' | 'deliver' | 'cancel' or null.
 *
 * Returns null for question-like phrasing ("should I ship?") so that the
 * agent routes those to the LLM instead of running the side-effect.
 */
export function agentFulfillmentAction(lower) {
  if (isQuestionLike(lower)) return null;
  if (!/\b(seller|fulfill|fulfillment|order)\b/.test(lower)) return null;
  if (/\bconfirm\b/.test(lower)) return 'confirm';
  if (/\bprocess\b/.test(lower)) return 'process';
  if (/\bship\b/.test(lower)) return 'ship';
  if (/\bdeliver\b/.test(lower)) return 'deliver';
  if (/\bcancel\b/.test(lower)) return 'cancel';
  return null;
}

/**
 * Decide whether to escalate an input to the Claude CLI bridge.
 * Claude is invoked for question-like or analytical phrasing when the bridge
 * is enabled; explicit verbs ("add", "save", "ship") stay local.
 */
export function shouldRouteToClaude(input, claudeEnabled) {
  if (!claudeEnabled) return false;
  if (isQuestionLike(input)) return true;
  const lower = input.toLowerCase();
  return /\b(?:why|how|what|which|who|when|where|explain|analyze|think|reason|strategy|plan|should|would|could|tell me|summarize|draft|write|describe|evaluate|grade|review|compare)\b/.test(lower);
}

// ─────────────────────────────────────────────────────────────────────────────
// Topic-intent classifiers.
// Each returns a small action token (or null) given the lowercased input.
// They are pure — no state, no I/O — so the handlers in MarketplaceTui
// can do the stateful work (cart lookup, product resolution, etc.).
// ─────────────────────────────────────────────────────────────────────────────

const PROMOTION_RE = /\b(?:promo|promos|promotion|promotions|coupon|coupons|discount code|discounts?)\b/;
const BUNDLE_RE = /\b(?:bundle|bundles|kit|kits|starter pack|frequently bought)\b/;
const TRACKING_RE = /\b(?:track|tracking|shipment|shipments|where is|eta|delivery status|in transit|out for delivery)\b/;
const SUPPORT_RE = /\b(?:support|support cases?|tickets?|help desk|customer service|contact seller|contact support|message seller|seller message|concierge)\b/;
const PRICE_ALERT_RE = /\b(?:price alerts?|deal watch|watch price|target price|alert me|price target)\b/;
const INVENTORY_RE = /\b(?:inventory|stock|restock|receive|received|reduce stock|adjust stock|low stock)\b/;

/** 'apply' | 'remove' | 'list' | null */
export function classifyPromotionIntent(lower) {
  if (!PROMOTION_RE.test(lower)) return null;
  if (/\b(?:apply|use|redeem)\b/.test(lower)) return 'apply';
  if (/\b(?:remove|clear|delete|disable)\b/.test(lower)) return 'remove';
  return 'list';
}

/** 'add' | 'list' | null */
export function classifyBundleIntent(lower) {
  if (!BUNDLE_RE.test(lower)) return null;
  if (/\b(?:add|buy|purchase|build)\b/.test(lower)) return 'add';
  return 'list';
}

/**
 * 'all' (asking for every shipment) or 'specific' (one order) or null.
 * "track orders" → all; "track selected order" → specific.
 */
export function classifyTrackingIntent(lower) {
  if (!TRACKING_RE.test(lower)) return null;
  if (/\b(?:all|orders|shipments)\b/.test(lower) && !/\b(?:selected|current|this|that)\b/.test(lower)) {
    return 'all';
  }
  return 'specific';
}

/** 'create' | 'list-all' | 'list-order' | 'list-product' | null */
export function classifySupportIntent(lower) {
  if (!SUPPORT_RE.test(lower)) return null;
  if (/\b(?:open|create|start|file|contact|message|ask|escalate)\b/.test(lower)) return 'create';
  if (/\b(?:all|queue|cases|tickets)\b/.test(lower) && !/\b(?:selected|current|this|that)\b/.test(lower)) return 'list-all';
  if (/\b(?:order|delivery|shipment|tracking|eta|return|refund)\b/.test(lower)) return 'list-order';
  return 'list-product';
}

/**
 * 'set' (with a target price), 'clear', or 'list'.
 * extractedTarget is the parsed numeric target if any (null otherwise).
 */
export function classifyPriceAlertIntent(lower, extractedTarget = null) {
  if (!PRICE_ALERT_RE.test(lower)) return null;
  if (/\b(?:clear|remove|delete|disable|cancel)\b/.test(lower)) return 'clear';
  if (extractedTarget !== null || /\b(?:below|under|target|at)\b/.test(lower)) return 'set';
  return 'list';
}

/**
 * 'adjust' (when a delta is parseable and the verb implies a write) or 'list'.
 * extractedDelta is the parsed signed integer delta (null otherwise).
 */
export function classifyInventoryIntent(lower, extractedDelta = null) {
  if (!INVENTORY_RE.test(lower)) return null;
  if (extractedDelta && /\b(?:restock|receive|received|reduce|remove|decrease|subtract|adjust|stock|inventory)\b/.test(lower) && !/\b(?:summary|inspect|show|list|what|how many|low stock)\b/.test(lower)) {
    return 'adjust';
  }
  return 'list';
}

/**
 * Detect a `goto <token>` / `open <token>` / `show <token>` / `jump <token>`
 * command where the token looks like a SKU (contains a digit or a hyphen +
 * digits, so it can't collide with the screen-name destinations).
 *
 * Returns the raw token (uppercased) or null. The caller verifies the token
 * matches an actual product SKU before routing.
 */
export function classifyProductGoto(lower) {
  const match = lower.match(/^\s*(?:goto|jump\s+to|jump)\s+([A-Za-z0-9._-]+)/);
  if (!match) {
    // "open <SKU>" / "show <SKU>" — but only when the token has digits, so we
    // don't shadow agentDestination ("open catalog" etc.).
    const open = lower.match(/^\s*(?:open|show)\s+([A-Za-z0-9._-]+)/);
    if (!open) return null;
    if (!/\d/.test(open[1])) return null;
    return open[1].toUpperCase();
  }
  return match[1].toUpperCase();
}

/** 'list' | 'create' | null */
export function classifyReturnsIntent(lower) {
  if (/\b(?:request|create|start|file|open)\s+(?:a\s+)?return\b/.test(lower) || /^return\s+(?:selected|order)\b/.test(lower)) return 'create';
  if (/^(?:returns?|return cases?|refunds?)\b/.test(lower) && !/\b(request|create|start|open|file)\b/.test(lower)) return 'list';
  return null;
}

/**
 * Classify an input as a slash-style REPL command.
 * Returns `{ type, ...args }` or `null` if it isn't a slash command.
 *
 * `type` is one of:
 *   - 'help' | 'clear' | 'suggest' | 'history' | 'context'
 *   - 'transcript' | 'transcript-clear' | 'restore' (with `limit`)
 *   - 'claude-status' | 'claude-on' | 'claude-off' | 'claude-ask' (with `text`)
 *
 * Note: the free-form `ask claude: …` matcher is intentionally not classified
 * here because it preserves case on the stripped text — handled in the caller.
 */
export function classifySlashCommand(input) {
  const lower = String(input).toLowerCase().trim();
  const slash = lower.startsWith('/') ? lower.slice(1) : lower;

  if (['help', '?', 'commands'].includes(slash)) return { type: 'help' };
  if (['clear', 'cls'].includes(slash)) return { type: 'clear' };
  if (['suggest', 'suggestions'].includes(slash)) return { type: 'suggest' };
  if (slash === 'history') return { type: 'history' };
  if (slash === 'context') return { type: 'context' };
  if (slash === 'transcript' || slash === 'transcript status') return { type: 'transcript' };
  if (slash === 'transcript clear') return { type: 'transcript-clear' };

  const restoreMatch =
    slash.match(/^restore(?:\s+(\d+))?$/) ||
    slash.match(/^transcript restore(?:\s+(\d+))?$/);
  if (restoreMatch) {
    return { type: 'restore', limit: Number(restoreMatch[1]) || 30 };
  }

  if (slash === 'claude status') return { type: 'claude-status' };
  if (slash === 'claude on') return { type: 'claude-on' };
  if (slash === 'claude off') return { type: 'claude-off' };
  if (slash.startsWith('claude ')) {
    const text = slash.slice('claude '.length).trim();
    return { type: 'claude-ask', text: text || input };
  }

  return null;
}
