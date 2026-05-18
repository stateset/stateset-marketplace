import { colors, stripAnsi } from './ansi.mjs';

export const screens = ['catalog', 'saved', 'cart', 'orders', 'payments', 'seller', 'inventory', 'events', 'insights', 'agent'];
export const categoryFilters = ['all', 'compute', 'infrastructure', 'manufacturing', 'security', 'supply-chain'];
export const sortModes = ['featured', 'price-asc', 'price-desc', 'rating', 'stock'];
export const returnReasons = ['wrong_item', 'defective', 'not_as_described', 'changed_mind', 'other'];
export const supportTopics = ['delivery', 'return', 'payment', 'product', 'seller', 'technical', 'other'];

export const defaultPromotions = [
  {
    code: 'GHOSTTY10',
    name: 'Ghostty marketplace 10%',
    description: '10% off embedded marketplace carts, capped at $250.',
    promotionType: 'percentage_off',
    trigger: 'coupon_code',
    target: 'order',
    stacking: 'stackable',
    percentageOff: 0.1,
    maxDiscountAmount: 250,
    currency: 'USD',
    priority: 10,
  },
  {
    code: 'EDGE50',
    name: 'Edge node accelerator',
    description: '$50 off the ARM64 edge node listing.',
    promotionType: 'fixed_amount_off',
    trigger: 'coupon_code',
    target: 'line_item',
    stacking: 'stackable',
    fixedAmountOff: 50,
    applicableSkus: ['SS-EDGE-ARM64-16'],
    currency: 'USD',
    priority: 20,
  },
  {
    code: 'BULK150',
    name: 'Bulk procurement credit',
    description: '$150 off larger marketplace carts.',
    promotionType: 'fixed_amount_off',
    trigger: 'coupon_code',
    target: 'order',
    stacking: 'stackable',
    fixedAmountOff: 150,
    currency: 'USD',
    priority: 30,
  },
];

export const defaultBundles = [
  {
    id: 'ai-workstation',
    title: 'AI Workstation Kit',
    badge: 'compute stack',
    description: 'GPU acceleration, edge inference, and rack infrastructure for AI labs.',
    skus: ['SS-GPU-4090-24G', 'SS-EDGE-ARM64-16', 'SS-RACK-42U-ENT'],
    promoCode: 'GHOSTTY10',
  },
  {
    id: 'warehouse-ops',
    title: 'Warehouse Ops Kit',
    badge: 'fulfillment stack',
    description: 'Scanning, sensor telemetry, and cold-chain tracking for warehouse teams.',
    skus: ['SS-WH-SCAN-A1', 'SS-IOT-SENS-500', 'SS-COLD-TRACK-100'],
    promoCode: 'BULK150',
  },
  {
    id: 'secure-manufacturing',
    title: 'Secure Manufacturing Kit',
    badge: 'factory stack',
    description: 'Industrial production hardware with secure signing and rack deployment.',
    skus: ['SS-MFG-XL500', 'SS-HSM-QS-1', 'SS-RACK-42U-ENT'],
    promoCode: 'BULK150',
  },
  {
    id: 'edge-starter',
    title: 'Edge Starter Kit',
    badge: 'edge stack',
    description: 'Edge compute, connected sensors, and mobile scanning for field operations.',
    skus: ['SS-EDGE-ARM64-16', 'SS-IOT-SENS-500', 'SS-WH-SCAN-A1'],
    promoCode: 'EDGE50',
  },
];

export function money(value, currency = 'USD') {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

export function statusColor(status) {
  if (['active', 'confirmed', 'processing', 'shipped', 'delivered', 'captured'].includes(status)) {
    return colors.green;
  }
  if (['pending', 'authorized'].includes(status)) {
    return colors.yellow;
  }
  if (['cancelled', 'refunded', 'voided'].includes(status)) {
    return colors.red;
  }
  return colors.cyan;
}

export function statusSymbol(status) {
  const key = String(status || '').toLowerCase();
  if (['delivered', 'captured', 'completed', 'resolved', 'paid', 'active'].includes(key)) return '●';
  if (['shipped', 'processing', 'confirmed'].includes(key)) return '◐';
  if (['pending', 'authorized', 'requested', 'waiting'].includes(key)) return '○';
  if (['cancelled', 'refunded', 'voided', 'failed', 'escalated'].includes(key)) return '✕';
  return '◇';
}

export function statusGlyph(status) {
  const color = statusColor(status);
  return `${color}${statusSymbol(status)} ${status}${colors.reset}`;
}

export function countBy(items, getKey) {
  const counts = new Map();
  for (const item of items) {
    const key = getKey(item);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

export function categoryLabel(value) {
  if (value === 'all') return 'All departments';
  return value
    .split('-')
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

export function sortLabel(value) {
  const labels = {
    featured: 'Featured',
    'price-asc': 'Price low-high',
    'price-desc': 'Price high-low',
    rating: 'Top rated',
    stock: 'Most stock',
  };
  return labels[value] || value;
}

export function returnReasonLabel(value) {
  return String(value || 'other')
    .split('_')
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

export function supportTopicLabel(value) {
  return String(value || 'other')
    .split('_')
    .map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

export function supportStatusColor(status) {
  if (['resolved', 'closed'].includes(String(status || '').toLowerCase())) return colors.green;
  if (['waiting_on_buyer', 'waiting'].includes(String(status || '').toLowerCase())) return colors.yellow;
  if (['escalated', 'urgent'].includes(String(status || '').toLowerCase())) return colors.red;
  return colors.cyan;
}

export function supportPriorityColor(priority) {
  if (String(priority || '').toLowerCase() === 'urgent') return colors.red;
  if (String(priority || '').toLowerCase() === 'high') return colors.yellow;
  if (String(priority || '').toLowerCase() === 'low') return colors.gray;
  return colors.cyan;
}

export function screenKey(index) {
  return index === 9 ? '0' : String(index + 1);
}

export function defaultReviewTemplates(product) {
  const categoryCopy = {
    compute: [
      ['Procurement-ready performance', 'Benchmarked cleanly in our lab and arrived with the expected serial documentation.'],
      ['Strong fit for edge workloads', 'Power draw stayed predictable and the packaging made receiving simple for the operations team.'],
    ],
    infrastructure: [
      ['Solid install experience', 'The rack hardware matched the listing and the delivery window was accurate.'],
      ['Good operational detail', 'Dimensions, freight notes, and mounting guidance were clear enough for pre-planning.'],
    ],
    manufacturing: [
      ['Reliable production asset', 'The listing specs matched our acceptance checklist and the seller answered quickly.'],
      ['Useful for repeat jobs', 'Setup was straightforward and the consumables notes helped us estimate operating cost.'],
    ],
    security: [
      ['Trust signals were clear', 'Attestation details and seller documentation made approval easier for our security team.'],
      ['Good compliance packaging', 'The audit trail and condition notes were better than typical marketplace listings.'],
    ],
    'supply-chain': [
      ['Great logistics visibility', 'The tracking and condition details were exactly what our warehouse team needed.'],
      ['Easy to deploy', 'Clear SKU data, quick delivery, and a clean handoff to operations.'],
    ],
  };
  const templates = categoryCopy[product.category] || categoryCopy.compute;
  return templates.map(([title, body], index) => ({
    id: `seed-review-${product.sku}-${index + 1}`,
    sku: product.sku,
    rating: Math.max(1, Math.min(5, Math.round(Number(product.rating || 4.5) - index * 0.2))),
    title,
    body,
    author: index === 0 ? 'Verified buyer' : 'Operations lead',
    verified: true,
    createdAt: index === 0 ? '2026-04-18T10:00:00.000Z' : '2026-03-22T14:30:00.000Z',
    source: 'seed',
  }));
}

export function extractReviewRating(input) {
  const ratingMatch =
    input.match(/\b(?:rating|stars?)\s*[:=]?\s*([1-5])\b/i) ||
    input.match(/\b([1-5])\s*(?:stars?|\/5)\b/i);
  return ratingMatch ? Math.max(1, Math.min(5, Number(ratingMatch[1]))) : null;
}

export function extractReturnReason(input) {
  const lower = input.toLowerCase();
  for (const reason of returnReasons) {
    if (lower.includes(reason) || lower.includes(returnReasonLabel(reason).toLowerCase())) return reason;
  }
  if (/\bwrong\b/.test(lower)) return 'wrong_item';
  if (/\bdefect|broken|damaged|faulty\b/.test(lower)) return 'defective';
  if (/\bdescription|described|not as\b/.test(lower)) return 'not_as_described';
  if (/\bmind|changed|no longer\b/.test(lower)) return 'changed_mind';
  return 'other';
}

export function extractSupportTopic(input) {
  const lower = input.toLowerCase();
  for (const topic of supportTopics) {
    if (lower.includes(topic) || lower.includes(supportTopicLabel(topic).toLowerCase())) return topic;
  }
  if (/\bship|shipment|tracking|delivery|late|delay|eta|where is\b/.test(lower)) return 'delivery';
  if (/\breturn|refund|exchange|defect|damaged|wrong (?:item|product|sku|order|model|color|colour|size|one)\b/.test(lower)) return 'return';
  if (/\bpay|payment|charge|invoice|card|usdc|capture\b/.test(lower)) return 'payment';
  if (/\bsku|listing|product|spec|compatib|manual|warranty\b/.test(lower)) return 'product';
  if (/\bseller|merchant|vendor|fulfillment\b/.test(lower)) return 'seller';
  if (/\btechnical|install|setup|broken|error|integration\b/.test(lower)) return 'technical';
  return 'other';
}

export function extractSupportPriority(input) {
  const lower = input.toLowerCase();
  if (/\burgent|critical|asap|blocked|emergency\b/.test(lower)) return 'urgent';
  if (/\bhigh|important|soon|late|delayed|missing|damaged\b/.test(lower)) return 'high';
  if (/\blow|whenever|not urgent|question\b/.test(lower)) return 'low';
  return 'normal';
}

export function extractAgentTerm(input) {
  return input
    .toLowerCase()
    .replace(/\b(?:qty|quantity)\s+\d+\b/g, ' ')
    .replace(/\b(?:x\d+|\d+x)\b/g, ' ')
    .replace(
      /\b(?:please|can|could|you|agent|marketplace|show|open|go|goto|find|search|look|for|recommend|suggest|best|top|add|buy|purchase|cart|save|saved|unsave|watch|compare|selected|current|this|that|listing|product|item|sku|price|alert|alerts|bundle|bundles|kit|kits|pack|below|under|target|to|the|a|an|me|with|and|or|in|on)\b/g,
      ' ',
    )
    .replace(/[^a-z0-9.-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractQuantity(input) {
  const qtyMatch =
    input.match(/\b(?:qty|quantity)\s+(\d{1,2})\b/i) ||
    input.match(/\bx(\d{1,2})\b/i) ||
    input.match(/\b(\d{1,2})x\b/i);
  if (!qtyMatch) return 1;
  return Math.max(1, Math.min(99, Number(qtyMatch[1])));
}

export function extractPriceTarget(input) {
  const match =
    input.match(/\b(?:below|under|target|at|price)\s+\$?([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/i) ||
    input.match(/\$([0-9][0-9,]*(?:\.[0-9]{1,2})?)/);
  if (!match) return null;
  const value = Number(String(match[1]).replace(/,/g, ''));
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function extractCouponCode(input) {
  const explicit =
    input.match(/\b(?:coupon|promo|promotion|discount|code)\s+([A-Za-z0-9_-]{3,32})\b/i) ||
    input.match(/\b(?:apply|use|redeem)\s+([A-Za-z0-9_-]{3,32})\b/i);
  if (explicit) return explicit[1].toUpperCase();
  const known = defaultPromotions.find((promotion) => new RegExp(`\\b${promotion.code}\\b`, 'i').test(input));
  return known?.code || null;
}

export function extractInventoryDelta(input) {
  const signed = input.match(/(?:^|\s)([+-]\d{1,5})(?:\s|$)/);
  if (signed) return Number(signed[1]);
  const quantity = extractQuantity(input);
  const lower = input.toLowerCase();
  if (/\b(?:reduce|remove|decrease|subtract|damage|damaged|write ?off|reserve|shrink)\b/.test(lower)) {
    return -quantity;
  }
  if (/\b(?:restock|receive|received|add stock|increase|adjust stock|inventory adjust|stock)\b/.test(lower)) {
    return quantity;
  }
  return null;
}

export function isQuestionLike(input) {
  const lower = input.toLowerCase();
  return lower.includes('?') || /\b(?:why|how|what|which|who|when|where|should|would|could|whether|explain|tell me|analyze|evaluate)\b/.test(lower);
}

export function cleanClaudeOutput(value) {
  return stripAnsi(value)
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function slugify(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function nowIso() {
  return new Date().toISOString();
}

export function dateOrNow(value) {
  const parsed = Date.parse(value || '');
  return new Date(Number.isFinite(parsed) ? parsed : Date.now());
}

export function addHours(date, hours) {
  return new Date(date.getTime() + hours * 60 * 60 * 1000);
}

export function shortDate(value) {
  return dateOrNow(value).toISOString().slice(0, 10);
}

export function shortDateTime(value) {
  return dateOrNow(value).toISOString().slice(0, 16).replace('T', ' ');
}
