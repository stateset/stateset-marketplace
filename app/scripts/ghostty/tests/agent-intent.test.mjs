import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  agentDestination,
  agentFulfillmentAction,
  shouldRouteToClaude,
  classifySlashCommand,
  classifyPromotionIntent,
  classifyBundleIntent,
  classifyTrackingIntent,
  classifySupportIntent,
  classifyPriceAlertIntent,
  classifyInventoryIntent,
  classifyReturnsIntent,
  classifyProductGoto,
} from '../agent-intent.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// agentDestination
// ─────────────────────────────────────────────────────────────────────────────

test('agentDestination maps canonical screen names', () => {
  assert.equal(agentDestination('open catalog'), 'catalog');
  assert.equal(agentDestination('open saved'), 'saved');
  assert.equal(agentDestination('open cart'), 'cart');
  assert.equal(agentDestination('open orders'), 'orders');
  assert.equal(agentDestination('open payments'), 'payments');
  assert.equal(agentDestination('open seller'), 'seller');
  assert.equal(agentDestination('open inventory'), 'inventory');
  assert.equal(agentDestination('open events'), 'events');
  assert.equal(agentDestination('open insights'), 'insights');
  assert.equal(agentDestination('open agent'), 'agent');
});

test('agentDestination accepts aliases (basket, watchlist, ves, deals…)', () => {
  assert.equal(agentDestination('open basket'), 'cart');
  assert.equal(agentDestination('open watchlist'), 'saved');
  assert.equal(agentDestination('open ledger'), 'payments');
  assert.equal(agentDestination('open captures'), 'payments');
  assert.equal(agentDestination('open ves'), 'events');
  assert.equal(agentDestination('open audit'), 'events');
  assert.equal(agentDestination('open analytics'), 'insights');
  assert.equal(agentDestination('open deals'), 'insights');
  assert.equal(agentDestination('open repl'), 'agent');
  assert.equal(agentDestination('open market'), 'catalog');
});

test('agentDestination accepts go to / goto / show prefixes', () => {
  assert.equal(agentDestination('go to cart'), 'cart');
  assert.equal(agentDestination('goto cart'), 'cart');
  assert.equal(agentDestination('show cart'), 'cart');
});

test('agentDestination returns null for unknown screens', () => {
  assert.equal(agentDestination('open mystery'), null);
  assert.equal(agentDestination('open something else'), null);
});

test('agentDestination requires the verb prefix', () => {
  assert.equal(agentDestination('catalog'), null);
  assert.equal(agentDestination('the cart'), null);
  assert.equal(agentDestination('search for stuff'), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// agentFulfillmentAction
// ─────────────────────────────────────────────────────────────────────────────

test('agentFulfillmentAction detects each verb when context word present', () => {
  assert.equal(agentFulfillmentAction('confirm seller order'), 'confirm');
  assert.equal(agentFulfillmentAction('process the seller order'), 'process');
  assert.equal(agentFulfillmentAction('ship that seller order'), 'ship');
  assert.equal(agentFulfillmentAction('deliver this seller order'), 'deliver');
  assert.equal(agentFulfillmentAction('cancel the seller order'), 'cancel');
});

test('agentFulfillmentAction requires a seller/fulfill/order context word', () => {
  // "ship" alone, without seller/order/fulfill context, is not a fulfillment action
  assert.equal(agentFulfillmentAction('ship it'), null);
  assert.equal(agentFulfillmentAction('confirm something'), null);
});

test('agentFulfillmentAction returns null for question-like phrasing', () => {
  // "should I ship?" should NOT trigger the side-effecty handler
  assert.equal(agentFulfillmentAction('should I ship the order?'), null);
  assert.equal(agentFulfillmentAction('how do I confirm the seller order'), null);
  assert.equal(agentFulfillmentAction('why cancel the order'), null);
});

test('agentFulfillmentAction returns null for unrelated text', () => {
  assert.equal(agentFulfillmentAction('search for rtx'), null);
  assert.equal(agentFulfillmentAction('add to cart'), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// shouldRouteToClaude
// ─────────────────────────────────────────────────────────────────────────────

test('shouldRouteToClaude returns false when Claude is disabled', () => {
  assert.equal(shouldRouteToClaude('why should I buy this?', false), false);
  assert.equal(shouldRouteToClaude('explain it', false), false);
});

test('shouldRouteToClaude routes question-like input when enabled', () => {
  assert.equal(shouldRouteToClaude('why should I buy this?', true), true);
  assert.equal(shouldRouteToClaude('how does shipping work', true), true);
  assert.equal(shouldRouteToClaude('what is the best GPU', true), true);
});

test('shouldRouteToClaude routes analytical verbs when enabled', () => {
  assert.equal(shouldRouteToClaude('summarize the cart', true), true);
  assert.equal(shouldRouteToClaude('analyze this listing', true), true);
  assert.equal(shouldRouteToClaude('evaluate the deal', true), true);
  assert.equal(shouldRouteToClaude('compare the GPUs', true), true);
});

test('shouldRouteToClaude keeps explicit commands local', () => {
  assert.equal(shouldRouteToClaude('add rtx', true), false);
  assert.equal(shouldRouteToClaude('save selected', true), false);
  assert.equal(shouldRouteToClaude('ship seller order', true), false);
  assert.equal(shouldRouteToClaude('apply promo GHOSTTY10', true), false);
});

// ─────────────────────────────────────────────────────────────────────────────
// classifySlashCommand
// ─────────────────────────────────────────────────────────────────────────────

test('classifySlashCommand maps help aliases', () => {
  assert.deepEqual(classifySlashCommand('help'), { type: 'help' });
  assert.deepEqual(classifySlashCommand('/help'), { type: 'help' });
  assert.deepEqual(classifySlashCommand('?'), { type: 'help' });
  assert.deepEqual(classifySlashCommand('/commands'), { type: 'help' });
});

test('classifySlashCommand maps clear aliases', () => {
  assert.deepEqual(classifySlashCommand('clear'), { type: 'clear' });
  assert.deepEqual(classifySlashCommand('/cls'), { type: 'clear' });
});

test('classifySlashCommand maps history / context / suggest', () => {
  assert.deepEqual(classifySlashCommand('/history'), { type: 'history' });
  assert.deepEqual(classifySlashCommand('/context'), { type: 'context' });
  assert.deepEqual(classifySlashCommand('/suggest'), { type: 'suggest' });
  assert.deepEqual(classifySlashCommand('/suggestions'), { type: 'suggest' });
});

test('classifySlashCommand maps transcript family', () => {
  assert.deepEqual(classifySlashCommand('/transcript'), { type: 'transcript' });
  assert.deepEqual(classifySlashCommand('transcript status'), { type: 'transcript' });
  assert.deepEqual(classifySlashCommand('/transcript clear'), { type: 'transcript-clear' });
});

test('classifySlashCommand parses /restore with default and explicit limit', () => {
  assert.deepEqual(classifySlashCommand('/restore'), { type: 'restore', limit: 30 });
  assert.deepEqual(classifySlashCommand('restore 40'), { type: 'restore', limit: 40 });
  assert.deepEqual(classifySlashCommand('/transcript restore'), { type: 'restore', limit: 30 });
  assert.deepEqual(classifySlashCommand('transcript restore 12'), { type: 'restore', limit: 12 });
});

test('classifySlashCommand maps /claude controls', () => {
  assert.deepEqual(classifySlashCommand('/claude status'), { type: 'claude-status' });
  assert.deepEqual(classifySlashCommand('/claude on'), { type: 'claude-on' });
  assert.deepEqual(classifySlashCommand('/claude off'), { type: 'claude-off' });
});

test('classifySlashCommand routes /claude <text> to claude-ask with stripped text', () => {
  const out = classifySlashCommand('/claude why should I buy the edge node?');
  assert.equal(out.type, 'claude-ask');
  assert.equal(out.text, 'why should i buy the edge node?');
});

test('classifySlashCommand returns null for non-slash phrasing', () => {
  assert.equal(classifySlashCommand('add rtx'), null);
  assert.equal(classifySlashCommand('search sensors'), null);
  assert.equal(classifySlashCommand('hello world'), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// Topic intent classifiers
// ─────────────────────────────────────────────────────────────────────────────

test('classifyPromotionIntent: apply / remove / list / null', () => {
  assert.equal(classifyPromotionIntent('apply promo ghostty10'), 'apply');
  assert.equal(classifyPromotionIntent('use coupon edge50'), 'apply');
  assert.equal(classifyPromotionIntent('redeem discount code'), 'apply');
  assert.equal(classifyPromotionIntent('remove coupon'), 'remove');
  assert.equal(classifyPromotionIntent('clear promotion'), 'remove');
  assert.equal(classifyPromotionIntent('promotions'), 'list');
  assert.equal(classifyPromotionIntent('discounts'), 'list');
  assert.equal(classifyPromotionIntent('add rtx'), null);
});

test('classifyBundleIntent: add / list / null', () => {
  assert.equal(classifyBundleIntent('add bundle warehouse ops'), 'add');
  assert.equal(classifyBundleIntent('buy kit edge'), 'add');
  assert.equal(classifyBundleIntent('build the starter pack'), 'add');
  assert.equal(classifyBundleIntent('bundles'), 'list');
  assert.equal(classifyBundleIntent('frequently bought together'), 'list');
  assert.equal(classifyBundleIntent('add selected rtx'), null);
});

test('classifyTrackingIntent: all / specific / null', () => {
  assert.equal(classifyTrackingIntent('track orders'), 'all');
  assert.equal(classifyTrackingIntent('tracking all shipments'), 'all');
  assert.equal(classifyTrackingIntent('where is my order'), 'specific');
  assert.equal(classifyTrackingIntent('eta on selected'), 'specific');
  assert.equal(classifyTrackingIntent('track selected order'), 'specific');
  assert.equal(classifyTrackingIntent('hello'), null);
  assert.equal(classifyTrackingIntent('add rtx'), null);
});

test('classifySupportIntent: create / list-all / list-order / list-product / null', () => {
  assert.equal(classifySupportIntent('open support for selected'), 'create');
  assert.equal(classifySupportIntent('contact support about delayed order'), 'create');
  assert.equal(classifySupportIntent('support cases'), 'list-all');
  assert.equal(classifySupportIntent('all tickets'), 'list-all');
  assert.equal(classifySupportIntent('support for selected'), 'list-product');
  assert.equal(classifySupportIntent('support about my delivery'), 'list-order');
  assert.equal(classifySupportIntent('add to cart'), null);
});

test('classifyPriceAlertIntent: clear / set / list / null', () => {
  assert.equal(classifyPriceAlertIntent('clear price alert selected'), 'clear');
  assert.equal(classifyPriceAlertIntent('cancel watch price'), 'clear');
  assert.equal(classifyPriceAlertIntent('watch price selected below 1500', 1500), 'set');
  assert.equal(classifyPriceAlertIntent('watch price selected'), 'list'); // no target & no "below/under"
  assert.equal(classifyPriceAlertIntent('target price for selected'), 'set');
  assert.equal(classifyPriceAlertIntent('price alerts'), 'list');
  assert.equal(classifyPriceAlertIntent('add rtx'), null);
});

test('classifyInventoryIntent: adjust requires delta + write verb; otherwise list', () => {
  assert.equal(classifyInventoryIntent('restock selected qty 5', 5), 'adjust');
  assert.equal(classifyInventoryIntent('reduce stock qty 2', -2), 'adjust');
  assert.equal(classifyInventoryIntent('inventory'), 'list');
  assert.equal(classifyInventoryIntent('show inventory', 5), 'list'); // "show" cancels the write
  assert.equal(classifyInventoryIntent('low stock'), 'list');
  assert.equal(classifyInventoryIntent('add rtx'), null);
});

test('classifyReturnsIntent: list / create / null', () => {
  assert.equal(classifyReturnsIntent('returns'), 'list');
  assert.equal(classifyReturnsIntent('refunds'), 'list');
  assert.equal(classifyReturnsIntent('request return selected defective'), 'create');
  assert.equal(classifyReturnsIntent('open a return for order ABC'), 'create');
  assert.equal(classifyReturnsIntent('return selected'), 'create');
  assert.equal(classifyReturnsIntent('add rtx'), null);
});

// ─────────────────────────────────────────────────────────────────────────────
// classifyProductGoto
// ─────────────────────────────────────────────────────────────────────────────

test('classifyProductGoto: extracts SKU from goto/jump verbs', () => {
  assert.equal(classifyProductGoto('goto ss-gpu-4090-24g'), 'SS-GPU-4090-24G');
  assert.equal(classifyProductGoto('jump to ss-edge-arm64-16'), 'SS-EDGE-ARM64-16');
  assert.equal(classifyProductGoto('jump ss-rack-42u-ent'), 'SS-RACK-42U-ENT');
});

test('classifyProductGoto: open/show only when token has a digit', () => {
  // "open catalog" should NOT be classified as a goto — agentDestination owns that
  assert.equal(classifyProductGoto('open catalog'), null);
  assert.equal(classifyProductGoto('open cart'), null);
  // But "open <sku>" with digits should work
  assert.equal(classifyProductGoto('open ss-gpu-4090-24g'), 'SS-GPU-4090-24G');
  assert.equal(classifyProductGoto('show ss-iot-sens-500'), 'SS-IOT-SENS-500');
});

test('classifyProductGoto: returns null for non-matching inputs', () => {
  assert.equal(classifyProductGoto('add rtx'), null);
  assert.equal(classifyProductGoto('search sensors'), null);
  assert.equal(classifyProductGoto('hello world'), null);
});

test('classifyProductGoto: uppercases the returned token for SKU comparison', () => {
  assert.equal(classifyProductGoto('goto ss-gpu-4090-24g'), 'SS-GPU-4090-24G');
});
