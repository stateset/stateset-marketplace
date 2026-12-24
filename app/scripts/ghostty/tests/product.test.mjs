import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  discountPercent,
  priceLine,
  productPalette,
  productArt,
  productCard,
  productSearchText,
  productScore,
  productSignalProfile,
  formatProductSummary,
  promotionValueLabel,
  promotionCode,
  bundleSearchText,
} from '../product.mjs';
import { stripAnsi, visibleLength } from '../ansi.mjs';

const sampleProduct = {
  sku: 'SS-GPU-4090-24G',
  title: 'NVIDIA RTX 4090 24GB Workstation GPU',
  shortTitle: 'RTX 4090',
  description: 'High-throughput GPU for AI inference.',
  seller: 'ACME Electronics',
  category: 'compute',
  categoryName: 'Compute',
  price: 1599.99,
  listPrice: 1799.99,
  currency: 'USD',
  rating: 4.8,
  reviews: 248,
  stock: 40,
  badges: ['Agent verified', 'Fast ship'],
};

test('discountPercent computes integer percent off list', () => {
  assert.equal(discountPercent(sampleProduct), 11);
  assert.equal(discountPercent({ price: 100, listPrice: 100 }), 0);
  assert.equal(discountPercent({ price: 100 }), 0);
  assert.equal(discountPercent(null), 0);
});

test('priceLine includes current price; shows "was X" + badge when discounted', () => {
  const discounted = stripAnsi(priceLine(sampleProduct));
  assert.ok(discounted.includes('$1,599.99'));
  assert.ok(discounted.includes('was $1,799.99'));
  assert.ok(discounted.includes('11% off'));

  const full = stripAnsi(priceLine({ price: 10, currency: 'USD' }));
  assert.equal(full.trim(), '$10.00');
  assert.ok(!full.includes('was'));
});

test('productPalette returns category-specific palette', () => {
  assert.deepEqual(productPalette({ category: 'compute' }), [27, 33, 39, 45]);
  assert.deepEqual(productPalette({ category: 'security' }), [54, 90, 99, 141]);
  assert.deepEqual(productPalette({}), [24, 30, 36, 42]);
});

test('productArt yields exactly height rows', () => {
  const art = productArt(sampleProduct, 8, 4);
  assert.equal(art.length, 4);
  for (const row of art) assert.ok(stripAnsi(row).length === 8, `expected 8 visible cells in ${JSON.stringify(stripAnsi(row))}`);
});

test('productCard returns a boxed render with visible width = width', () => {
  const card = productCard(sampleProduct, 80, false);
  // 6 info lines + 2 box borders = 8 rows
  assert.equal(card.length, 8);
  for (const line of card) assert.ok(visibleLength(line) <= 80);
  assert.ok(stripAnsi(card[0]).includes('Listing'));
});

test('productCard switches title when selected', () => {
  const selected = productCard(sampleProduct, 80, true);
  assert.ok(stripAnsi(selected[0]).includes('Selected listing'));
});

test('productSearchText concatenates lowercased searchable fields', () => {
  const text = productSearchText(sampleProduct);
  assert.ok(text.includes('rtx 4090'));
  assert.ok(text.includes('acme electronics'));
  assert.ok(text.includes('agent verified'));
});

test('productScore awards bigger bonuses for exact SKU match', () => {
  const skuScore = productScore(sampleProduct, 'SS-GPU-4090-24G');
  const titleScore = productScore(sampleProduct, 'rtx');
  const noTerm = productScore(sampleProduct, '');
  assert.ok(skuScore > titleScore, 'exact SKU should outrank loose title match');
  assert.ok(titleScore > noTerm, 'title match should beat no term');
});

test('productScore penalises out-of-stock items', () => {
  const inStock = productScore({ ...sampleProduct, stock: 10 });
  const oos = productScore({ ...sampleProduct, stock: 0 });
  assert.ok(inStock > oos);
});

test('productSignalProfile returns 5 metric values in [0,100]', () => {
  const profile = productSignalProfile(sampleProduct);
  assert.equal(profile.length, 5);
  for (const v of profile) {
    assert.ok(Number.isFinite(v));
    assert.ok(v >= 0 && v <= 100, `out-of-range signal ${v}`);
  }
});

test('formatProductSummary produces a concise one-line description', () => {
  const summary = formatProductSummary(sampleProduct);
  assert.ok(summary.includes('RTX 4090'));
  assert.ok(summary.includes('SS-GPU-4090-24G'));
  assert.ok(summary.includes('$1,599.99'));
  assert.ok(summary.includes('40 available'));
});

test('promotionValueLabel handles percentage, fixed, free shipping, fallback', () => {
  assert.equal(promotionValueLabel({ percentageOff: 0.1 }), '10% off');
  assert.equal(promotionValueLabel({ fixedAmountOff: 50, currency: 'USD' }), '$50.00 off');
  assert.equal(promotionValueLabel({ promotionType: 'free_shipping' }), 'free shipping');
  assert.equal(promotionValueLabel({}), 'promotion');
});

test('promotionCode uppercases couponCode then code then empty', () => {
  assert.equal(promotionCode({ couponCode: 'abc' }), 'ABC');
  assert.equal(promotionCode({ code: 'xyz' }), 'XYZ');
  assert.equal(promotionCode({}), '');
});

test('bundleSearchText lowercases all searchable fields', () => {
  const text = bundleSearchText({
    id: 'ai-workstation',
    title: 'AI Workstation Kit',
    badge: 'compute',
    description: 'GPU stack',
    promoCode: 'GHOSTTY10',
    skus: ['SS-A', 'SS-B'],
  });
  assert.ok(text.includes('ai workstation kit'));
  assert.ok(text.includes('ss-a'));
  assert.ok(text.includes('ghostty10'));
});

test('an untrusted badge cannot grant a ranking bonus or a verification signal', () => {
  const unbadged = { ...sampleProduct, badges: [] };
  assert.equal(productScore(sampleProduct), productScore(unbadged));
  assert.deepEqual(productSignalProfile(sampleProduct), productSignalProfile(unbadged));
  assert.equal(productSignalProfile(sampleProduct)[3], 0);
});
