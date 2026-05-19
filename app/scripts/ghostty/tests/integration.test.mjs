import { test } from 'node:test';
import assert from 'node:assert/strict';

import { withDriver } from './_helpers/driver.mjs';

const RTX = 'SS-GPU-4090-24G';
const EDGE = 'SS-EDGE-ARM64-16';

test('catalog renders with the spotlight on first product', () => withDriver(async ({ plainSnapshot }) => {
  const frame = plainSnapshot();
  assert.match(frame, /Marketplace Command Center/);
  assert.match(frame, /Spotlight/);
  assert.match(frame, /NVIDIA RTX 4090/);
}));

test('a — adds spotlight product to cart, header reflects it', () => withDriver(async ({ tui, dispatch, plainSnapshot }) => {
  await dispatch('a');
  assert.equal(tui.cart?.itemCount, 1);
  assert.match(plainSnapshot(), /1 cart · \$1,599\.99/);
}));

test('a then x — cart returns to empty', () => withDriver(async ({ tui, dispatch, plainSnapshot }) => {
  await dispatch('a');
  await dispatch('3');             // switch to cart
  await dispatch('x');             // remove
  assert.equal(tui.cart?.itemCount || 0, 0);
  assert.match(plainSnapshot(), /cart empty/);
}));

test('u — undoes the last cart removal', () => withDriver(async ({ tui, dispatch }) => {
  await dispatch('a');
  await dispatch('3');             // cart
  assert.equal(tui.cart.itemCount, 1);
  await dispatch('x');
  assert.equal(tui.cart?.itemCount || 0, 0);
  await dispatch('u');
  assert.equal(tui.cart?.itemCount, 1, 'undo should restore the removed item');
}));

test('u — undoes empty-cart as a batch (restores all items)', () => withDriver(async ({ tui, dispatch }) => {
  await dispatch('a');
  await dispatch('1'); await dispatch('j'); await dispatch('a');  // 2nd product
  await dispatch('3');
  const before = tui.cart.itemCount;
  assert.ok(before >= 2, `expected ≥2 cart items before clear, got ${before}`);
  await dispatch('e');
  assert.equal(tui.cart?.itemCount || 0, 0);
  await dispatch('u');
  assert.equal(tui.cart?.itemCount, before, 'undo of e should restore all items');
}));

test('u with empty undo stack — friendly no-op', () => withDriver(async ({ tui, dispatch }) => {
  await dispatch('3');             // cart (empty)
  await dispatch('u');
  assert.equal(tui.message, 'Nothing to undo');
}));

test('w on cart — saves item for later AND removes from cart', () => withDriver(async ({ tui, dispatch }) => {
  await dispatch('a');             // add spotlight (RTX)
  await dispatch('3');
  assert.equal(tui.cart.itemCount, 1);
  await dispatch('w');
  assert.equal(tui.cart?.itemCount || 0, 0);
  assert.ok(tui.savedSkus.has(RTX), 'RTX should now be in saved');
}));

test('A on saved — bulk-adds every in-stock saved product to cart', () => withDriver(async ({ tui, dispatch }) => {
  // Save two products
  await dispatch('w');                                      // save RTX (spotlight)
  await dispatch('j'); await dispatch('w');                 // save next product
  assert.equal(tui.savedSkus.size, 2);
  await dispatch('2');                                       // saved screen
  await dispatch('A');
  assert.equal(tui.cart?.itemCount, 2, 'both saved items should be in cart');
  assert.match(tui.message, /Added 2 saved items? to cart/);
}));

test('P (Buy Now) — adds spotlight + checks out, lands on orders screen', () => withDriver(async ({ tui, dispatch }) => {
  const ordersBefore = tui.orders.length;
  await dispatch('P');
  assert.equal(tui.screen, 'orders', 'should auto-switch to orders');
  assert.equal(tui.orders.length, ordersBefore + 1, 'should have one more order');
  assert.equal(tui.cart?.itemCount || 0, 0, 'cart should be empty after Buy Now');
}));

test('Q (quick checkout) — places order from existing cart', () => withDriver(async ({ tui, dispatch }) => {
  await dispatch('a');
  await dispatch('3');
  const ordersBefore = tui.orders.length;
  await dispatch('Q');
  assert.equal(tui.orders.length, ordersBefore + 1);
  assert.equal(tui.screen, 'orders');
}));

test('M (compare overlay) — opens, dismisses with Esc', () => withDriver(async ({ tui, dispatch, plainSnapshot }) => {
  await dispatch('m');             // add spotlight to compare
  await dispatch('j');
  await dispatch('m');             // add 2nd
  assert.equal(tui.compareSkus.size, 2);
  await dispatch('M');
  assert.ok(tui.compareOverlayOpen, 'compare overlay should be open');
  assert.match(plainSnapshot(), /Compare · 2 listings/);
  await dispatch('\x1b');          // Esc
  assert.ok(!tui.compareOverlayOpen, 'compare overlay should be dismissed');
}));

test('f on catalog — opens department picker', () => withDriver(async ({ tui, dispatch, plainSnapshot }) => {
  await dispatch('f');
  assert.ok(tui.menuPicker, 'menuPicker should be set');
  assert.equal(tui.menuPicker.title, 'Department');
  assert.match(plainSnapshot(), /Department · \d+\/\d+/);
}));

test('? — toggles the help overlay', () => withDriver(async ({ tui, dispatch, plainSnapshot }) => {
  assert.ok(!tui.helpOverlayOpen);
  await dispatch('?');
  assert.ok(tui.helpOverlayOpen);
  assert.match(plainSnapshot(), /Keyboard help/);
  await dispatch('?');
  assert.ok(!tui.helpOverlayOpen, '? again closes');
}));

test('z on catalog — clears query + category + sort', () => withDriver(async ({ tui, dispatch }) => {
  tui.query = 'rtx'; tui.category = 'compute'; tui.sort = 'rating';
  await dispatch('z');
  assert.equal(tui.query, '');
  assert.equal(tui.category, 'all');
  assert.equal(tui.sort, 'featured');
  assert.equal(tui.message, 'Filters cleared');
}));

test('catalog: opening product via Enter pushes to recentlyViewed', () => withDriver(async ({ tui, dispatch }) => {
  await dispatch('\r');                  // open spotlight
  assert.equal(tui.screen, 'product');
  assert.deepEqual(tui.recentlyViewedSkus, [RTX]);
}));

test('events screen f — opens type-filter picker; z clears it', () => withDriver(async ({ tui, dispatch }) => {
  // Place an order so there are some events to filter
  await dispatch('P');
  await dispatch('8');                   // events screen
  await dispatch('f');
  assert.equal(tui.menuPicker?.title, 'Event type');
  assert.ok(tui.menuPicker.items.length >= 2, 'should have ≥2 type prefixes');
  await dispatch('\x1b');                // close picker
  tui.eventsTypeFilter = 'order';
  await dispatch('z');
  assert.equal(tui.eventsTypeFilter, 'all');
}));

test('session persistence: state writes on screen switch', () => withDriver(async ({ tui, dispatch }) => {
  await dispatch('5');                   // payments
  // saveSessionState was called by switchScreen
  assert.equal(tui.screen, 'payments');
  // file existence check
  const fs = await import('fs');
  assert.ok(fs.existsSync(tui.sessionStatePath), 'session.json should exist after a switch');
  const parsed = JSON.parse(fs.readFileSync(tui.sessionStatePath, 'utf8'));
  assert.equal(parsed.screen, 'payments');
}));
