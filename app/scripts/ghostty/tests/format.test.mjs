import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  money,
  statusColor,
  statusSymbol,
  statusGlyph,
  countBy,
  categoryLabel,
  sortLabel,
  returnReasonLabel,
  supportTopicLabel,
  supportStatusColor,
  supportPriorityColor,
  screenKey,
  extractReviewRating,
  extractReturnReason,
  extractSupportTopic,
  extractSupportPriority,
  extractAgentTerm,
  extractQuantity,
  extractPriceTarget,
  extractCouponCode,
  extractInventoryDelta,
  isQuestionLike,
  cleanClaudeOutput,
  slugify,
  shortDate,
  shortDateTime,
  defaultPromotions,
  defaultReviewTemplates,
} from '../format.mjs';
import { colors } from '../ansi.mjs';

test('money formats USD by default', () => {
  assert.equal(money(1234.5), '$1,234.50');
  assert.equal(money(0), '$0.00');
  assert.equal(money(null), '$0.00');
});

test('money respects currency code', () => {
  assert.ok(money(10, 'EUR').includes('10'));
});

test('statusColor maps success/pending/cancelled correctly', () => {
  assert.equal(statusColor('captured'), colors.green);
  assert.equal(statusColor('pending'), colors.yellow);
  assert.equal(statusColor('cancelled'), colors.red);
  assert.equal(statusColor('weird'), colors.cyan);
});

test('statusSymbol returns expected glyph per state', () => {
  assert.equal(statusSymbol('delivered'), '●');
  assert.equal(statusSymbol('shipped'), '◐');
  assert.equal(statusSymbol('pending'), '○');
  assert.equal(statusSymbol('cancelled'), '✕');
  assert.equal(statusSymbol('mystery'), '◇');
});

test('statusSymbol is case-insensitive and tolerant of null/undefined', () => {
  assert.equal(statusSymbol('DELIVERED'), '●');
  assert.equal(statusSymbol(null), '◇');
  assert.equal(statusSymbol(undefined), '◇');
});

test('statusGlyph combines symbol with status text and a colour', () => {
  const out = statusGlyph('captured');
  assert.ok(out.includes('● captured'));
  assert.ok(out.includes(colors.green));
});

test('countBy aggregates by key', () => {
  const items = [{ k: 'a' }, { k: 'a' }, { k: 'b' }];
  const map = countBy(items, (i) => i.k);
  assert.equal(map.get('a'), 2);
  assert.equal(map.get('b'), 1);
});

test('categoryLabel formats slugs', () => {
  assert.equal(categoryLabel('all'), 'All departments');
  assert.equal(categoryLabel('supply-chain'), 'Supply Chain');
  assert.equal(categoryLabel('compute'), 'Compute');
});

test('sortLabel maps modes and falls back to raw value', () => {
  assert.equal(sortLabel('price-asc'), 'Price low-high');
  assert.equal(sortLabel('rating'), 'Top rated');
  assert.equal(sortLabel('weird'), 'weird');
});

test('returnReasonLabel humanises snake_case', () => {
  assert.equal(returnReasonLabel('wrong_item'), 'Wrong Item');
  assert.equal(returnReasonLabel('changed_mind'), 'Changed Mind');
  assert.equal(returnReasonLabel(null), 'Other');
});

test('supportTopicLabel humanises topics', () => {
  assert.equal(supportTopicLabel('delivery'), 'Delivery');
});

test('supportStatusColor and supportPriorityColor route as expected', () => {
  assert.equal(supportStatusColor('resolved'), colors.green);
  assert.equal(supportStatusColor('escalated'), colors.red);
  assert.equal(supportPriorityColor('urgent'), colors.red);
  assert.equal(supportPriorityColor('high'), colors.yellow);
  assert.equal(supportPriorityColor('low'), colors.gray);
  assert.equal(supportPriorityColor('normal'), colors.cyan);
});

test('screenKey returns 1-9 then 0 for index 9', () => {
  assert.equal(screenKey(0), '1');
  assert.equal(screenKey(8), '9');
  assert.equal(screenKey(9), '0');
});

test('extractReviewRating parses common phrasings', () => {
  assert.equal(extractReviewRating('rating: 5'), 5);
  assert.equal(extractReviewRating('stars 4'), 4);
  assert.equal(extractReviewRating('3 stars'), 3);
  assert.equal(extractReviewRating('5/5'), 5);
  assert.equal(extractReviewRating('no number here'), null);
  assert.equal(extractReviewRating('rating 7'), null); // out of 1-5 range
});

test('extractReturnReason routes via keywords', () => {
  assert.equal(extractReturnReason('the unit is defective'), 'defective');
  assert.equal(extractReturnReason('wrong item shipped'), 'wrong_item');
  assert.equal(extractReturnReason('not as described'), 'not_as_described');
  assert.equal(extractReturnReason('changed my mind'), 'changed_mind');
  assert.equal(extractReturnReason('something else'), 'other');
});

test('extractSupportTopic routes via keywords and synonyms', () => {
  assert.equal(extractSupportTopic('where is my shipment'), 'delivery');
  assert.equal(extractSupportTopic('I want a refund'), 'return');
  assert.equal(extractSupportTopic('payment failed'), 'payment');
  assert.equal(extractSupportTopic('the listing spec is wrong'), 'product');
  assert.equal(extractSupportTopic('the seller is unresponsive'), 'seller');
  assert.equal(extractSupportTopic('integration error'), 'technical');
});

test('extractSupportPriority classifies urgency', () => {
  assert.equal(extractSupportPriority('this is critical'), 'urgent');
  assert.equal(extractSupportPriority('high priority'), 'high');
  assert.equal(extractSupportPriority('low priority question'), 'low');
  assert.equal(extractSupportPriority('just checking in'), 'normal');
});

test('extractAgentTerm strips fillers and surfaces product nouns', () => {
  assert.equal(extractAgentTerm('please add selected rtx qty 2'), 'rtx');
  assert.equal(extractAgentTerm('search for sensors'), 'sensors');
  assert.equal(extractAgentTerm('show me the GPU'), 'gpu');
});

test('extractQuantity handles qty/x/x N forms', () => {
  assert.equal(extractQuantity('add 5x widgets'), 5);
  assert.equal(extractQuantity('add x3 widgets'), 3);
  assert.equal(extractQuantity('qty 7 please'), 7);
  assert.equal(extractQuantity('no quantity here'), 1);
  assert.equal(extractQuantity('add 999 widgets'), 1); // 3-digit not matched
});

test('extractPriceTarget parses dollar amounts', () => {
  assert.equal(extractPriceTarget('watch below 1500'), 1500);
  assert.equal(extractPriceTarget('target $2,499.99'), 2499.99);
  assert.equal(extractPriceTarget('under 99'), 99);
  assert.equal(extractPriceTarget('nothing here'), null);
});

test('extractCouponCode finds explicit codes and known defaults', () => {
  assert.equal(extractCouponCode('apply promo GHOSTTY10'), 'GHOSTTY10');
  assert.equal(extractCouponCode('use code edge50'), 'EDGE50');
  // BULK150 is in defaultPromotions and is matchable as a bare token
  assert.equal(extractCouponCode('try BULK150 today'), 'BULK150');
  assert.equal(extractCouponCode('hello world'), null);
});

test('extractInventoryDelta signs deltas by intent', () => {
  assert.equal(extractInventoryDelta('restock qty 5'), 5);
  assert.equal(extractInventoryDelta('reduce stock qty 2'), -2);
  assert.equal(extractInventoryDelta(' +10 '), 10);
  assert.equal(extractInventoryDelta(' -3 '), -3);
  assert.equal(extractInventoryDelta('just chatting'), null);
});

test('isQuestionLike detects question phrasing', () => {
  assert.equal(isQuestionLike('why should I?'), true);
  assert.equal(isQuestionLike('how do I add this'), true);
  assert.equal(isQuestionLike('add selected'), false);
  assert.equal(isQuestionLike('search rtx'), false);
});

test('cleanClaudeOutput strips ANSI and collapses blank runs', () => {
  const input = `${colors.bold}hello${colors.reset}\r\n\n\n\nworld\n`;
  assert.equal(cleanClaudeOutput(input), 'hello\n\nworld');
});

test('slugify produces kebab-case ASCII', () => {
  assert.equal(slugify('Hello World!'), 'hello-world');
  assert.equal(slugify('  --foo Bar--  '), 'foo-bar');
});

test('shortDate / shortDateTime produce ISO slices', () => {
  assert.match(shortDate('2026-05-16T12:34:56Z'), /^2026-05-16$/);
  assert.match(shortDateTime('2026-05-16T12:34:56Z'), /^2026-05-16 12:34$/);
});

test('defaultPromotions includes the seeded codes', () => {
  const codes = defaultPromotions.map((p) => p.code).sort();
  assert.deepEqual(codes, ['BULK150', 'EDGE50', 'GHOSTTY10']);
});

test('defaultReviewTemplates produces two review records per product', () => {
  const product = { sku: 'SKU-1', category: 'compute', rating: 5 };
  const reviews = defaultReviewTemplates(product);
  assert.equal(reviews.length, 2);
  assert.equal(reviews[0].sku, 'SKU-1');
  for (const review of reviews) {
    assert.equal(review.verified, false);
    assert.equal(review.source, 'seed');
    assert.match(review.author, /^Sample /);
  }
});
