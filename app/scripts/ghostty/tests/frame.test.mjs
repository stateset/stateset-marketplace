import { test } from 'node:test';
import assert from 'node:assert/strict';

import { windowIndices, viewportLine, diffFrame } from '../frame.mjs';
import { stripAnsi, visibleLength } from '../ansi.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// windowIndices
// ─────────────────────────────────────────────────────────────────────────────

test('windowIndices returns empty on empty list', () => {
  assert.deepEqual(windowIndices(0, 0, 5), []);
});

test('windowIndices centers around cursor when in middle', () => {
  // With even window size, cursor lands at floor(size/2) from the start
  assert.deepEqual(windowIndices(20, 10, 4), [8, 9, 10, 11]);
  // Odd window size: cursor lands exactly in the middle
  assert.deepEqual(windowIndices(20, 10, 5), [8, 9, 10, 11, 12]);
});

test('windowIndices clamps to start when cursor is near the top', () => {
  assert.deepEqual(windowIndices(20, 0, 4), [0, 1, 2, 3]);
  assert.deepEqual(windowIndices(20, 1, 4), [0, 1, 2, 3]);
});

test('windowIndices clamps to end when cursor is near the bottom', () => {
  assert.deepEqual(windowIndices(20, 19, 4), [16, 17, 18, 19]);
  assert.deepEqual(windowIndices(20, 18, 4), [16, 17, 18, 19]);
});

test('windowIndices shrinks the window if total < windowSize', () => {
  assert.deepEqual(windowIndices(3, 0, 5), [0, 1, 2]);
});

test('windowIndices with skipSelected omits the cursor index', () => {
  const out = windowIndices(10, 5, 4, { skipSelected: true });
  assert.ok(!out.includes(5), 'cursor index should be skipped');
  assert.equal(out.length, 4);
});

test('windowIndices skipSelected returns indices sorted ascending', () => {
  const out = windowIndices(20, 10, 5, { skipSelected: true });
  for (let i = 1; i < out.length; i += 1) {
    assert.ok(out[i] > out[i - 1], 'output must be sorted ascending');
  }
});

test('windowIndices skipSelected near the start picks surrounding indices', () => {
  const out = windowIndices(10, 0, 3, { skipSelected: true });
  assert.ok(!out.includes(0));
  assert.equal(out.length, 3);
  for (const i of out) assert.ok(i > 0 && i < 10);
});

test('windowIndices handles selected out of range', () => {
  // Cursor beyond list — should still produce something sensible
  const out = windowIndices(5, 99, 3);
  assert.equal(out.length, 3);
  for (const i of out) assert.ok(i >= 0 && i < 5);
});

// ─────────────────────────────────────────────────────────────────────────────
// viewportLine
// ─────────────────────────────────────────────────────────────────────────────

test('viewportLine returns empty string for empty list', () => {
  assert.equal(viewportLine([], 0, 0, 80, 'order'), '');
});

test('viewportLine shows "3–5 of 10 orders" range', () => {
  const out = stripAnsi(viewportLine([2, 3, 4], 10, 3, 100, 'order'));
  assert.match(out, /3–5 of 10 orders/);
});

test('viewportLine pluralises noun for >1 items', () => {
  const single = stripAnsi(viewportLine([0], 1, 0, 100, 'listing'));
  assert.match(single, /^1 of 1 listing/);
  assert.ok(!/listings/.test(single), 'should not pluralise on 1 of 1');
});

test('viewportLine shows ▸N pointer when cursor is outside window', () => {
  const out = stripAnsi(viewportLine([0, 1, 2], 10, 7, 200, 'order'));
  assert.match(out, /▸ 8/);
});

test('viewportLine omits ▸ pointer when cursor is inside window', () => {
  const out = stripAnsi(viewportLine([0, 1, 2], 10, 1, 200, 'order'));
  assert.ok(!out.includes('▸'));
});

test('viewportLine appends scroll hint when total > visible', () => {
  const out = stripAnsi(viewportLine([0, 1, 2], 10, 1, 200, 'order'));
  assert.match(out, /j\/k step/);
  assert.match(out, /PgUp\/PgDn jump/);
});

test('viewportLine omits scroll hint when everything fits', () => {
  const out = stripAnsi(viewportLine([0, 1, 2], 3, 0, 200, 'order'));
  assert.ok(!out.includes('j/k step'));
});

test('viewportLine truncates to the requested width', () => {
  const out = viewportLine([0, 1, 2, 3, 4], 100, 0, 30, 'listing');
  assert.ok(visibleLength(out) <= 30);
});

// ─────────────────────────────────────────────────────────────────────────────
// diffFrame
// ─────────────────────────────────────────────────────────────────────────────

test('diffFrame on first paint clears screen and writes all lines', () => {
  const out = diffFrame(null, ['a', 'b', 'c']);
  assert.ok(out.startsWith('\x1b[?25l\x1b[2J\x1b[H'), 'should hide cursor + clear screen');
  assert.ok(out.endsWith('a\nb\nc'), 'should join lines with newlines');
});

test('diffFrame emits nothing when frames are identical', () => {
  const out = diffFrame(['a', 'b', 'c'], ['a', 'b', 'c']);
  assert.equal(out, '');
});

test('diffFrame only rewrites changed lines', () => {
  const out = diffFrame(['a', 'b', 'c'], ['a', 'X', 'c']);
  // Should move to row 2, clear, write 'X' — and nothing else
  assert.match(out, /\x1b\[2;1H\x1b\[2KX/);
  assert.ok(!out.includes('\x1b[1;1H'), 'row 1 unchanged — no cursor move');
  assert.ok(!out.includes('\x1b[3;1H'), 'row 3 unchanged — no cursor move');
});

test('diffFrame clears vanished trailing lines', () => {
  // Previous frame had 5 lines, new frame has 3 — rows 4 and 5 must clear
  const out = diffFrame(['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c']);
  assert.match(out, /\x1b\[4;1H\x1b\[2K/);
  assert.match(out, /\x1b\[5;1H\x1b\[2K/);
});

test('diffFrame on first paint over previous null re-clears (resize path)', () => {
  // Simulates the resize path where caller wipes lastFrame to null
  const out = diffFrame(null, ['x']);
  assert.ok(out.includes('\x1b[2J'), 'full-screen clear required');
});

test('diffFrame emits one cursor-move per changed line, not full repaint', () => {
  const prev = Array.from({ length: 40 }, (_, i) => `row ${i}`);
  const next = [...prev];
  next[10] = 'changed-10';
  next[25] = 'changed-25';
  const out = diffFrame(prev, next);
  const moves = (out.match(/\x1b\[\d+;1H/g) || []).length;
  assert.equal(moves, 2, `expected exactly 2 cursor moves, got ${moves}`);
});
