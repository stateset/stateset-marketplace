import test from 'node:test';
import assert from 'node:assert/strict';
import { ReputationManager } from '../reputation.mjs';

function setup() {
  const manager = new ReputationManager();
  const events = [];
  const ctx = { agentId: 'buyer', appendEvent(event) { events.push(event); } };
  const review = { orderId: 'order', subjectId: 'seller', rating: 4, content: 'Good' };
  return { manager, events, ctx, review };
}

test('an order match never manufactures a proof or adds verification credit', async () => {
  const { manager, events, ctx, review } = setup();
  manager.markOrderCompleted('order', 'buyer', 'seller');
  const result = await manager.submitReview(ctx, review);
  assert.deepEqual(result, { purchaseMatched: true, verified: false });
  assert.equal(manager.getReviews('seller')[0].verified, false);
  assert.equal(events.length, 1);
  assert.equal(events[0].eventType, 'review.submitted');
  assert.equal(events[0].payload.purchaseProofHash, null);
  assert.deepEqual(manager.getReputation('seller'), {
    totalReviews: 1, averageRating: 4,
    purchaseMatchedReviews: 1, purchaseMatchedAverage: 4,
    verifiedReviews: 0, verifiedAverage: 0,
  });
  await assert.rejects(manager.submitReview(ctx, review), /already submitted/);
  assert.equal(events.length, 1);
});

for (const [name, order] of [
  ['unknown order', null],
  ['another buyer', ['order', 'other', 'seller']],
  ['another seller', ['order', 'buyer', 'other']],
]) {
  test(name + ' cannot obtain a match or verified status from submitted metadata', async () => {
    const { manager, events, ctx, review } = setup();
    if (order) manager.markOrderCompleted(...order);
    const result = await manager.submitReview(ctx, {
      ...review, verified: true, purchaseMatched: true, purchaseProofHash: 'a'.repeat(64),
    });
    assert.deepEqual(result, { purchaseMatched: false, verified: false });
    assert.equal(events[0].payload.purchaseProofHash, null);
    assert.equal(manager.getReputation('seller').purchaseMatchedReviews, 0);
    assert.equal(manager.getReputation('seller').verifiedReviews, 0);
  });
}

test('mixed reviews keep ordinary and order-matched ratings separate', async () => {
  const { manager, ctx, review } = setup();
  manager.markOrderCompleted('order', 'buyer', 'seller');
  await manager.submitReview(ctx, review);
  await manager.submitReview(ctx, { ...review, orderId: 'other-order', rating: 1 });
  const score = manager.getReputation('seller');
  assert.equal(score.averageRating, 2.5);
  assert.equal(score.purchaseMatchedAverage, 4);
  assert.equal(score.verifiedAverage, 0);
});

test('failed event append cannot leave a new score or review', async () => {
  const { manager, ctx, review } = setup();
  manager.markOrderCompleted('order', 'buyer', 'seller');
  ctx.appendEvent = () => { throw Error('offline'); };
  await assert.rejects(manager.submitReview(ctx, review), /offline/);
  assert.equal(manager.getReputation('seller').totalReviews, 0);
  assert.deepEqual(manager.getReviews('seller'), []);
});
