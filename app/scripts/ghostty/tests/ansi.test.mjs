import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  colors,
  stripAnsi,
  visibleLength,
  truncate,
  pad,
  wrapText,
  badge,
  box,
  joinColumns,
  segmentedRail,
} from '../ansi.mjs';

test('stripAnsi removes SGR codes', () => {
  assert.equal(stripAnsi(`${colors.red}hello${colors.reset}`), 'hello');
  assert.equal(stripAnsi('plain'), 'plain');
});

test('visibleLength counts only visible chars', () => {
  assert.equal(visibleLength(`${colors.green}abc${colors.reset}`), 3);
  assert.equal(visibleLength(''), 0);
});

test('truncate respects width and uses ellipsis (not tilde)', () => {
  const out = truncate('1234567890', 5);
  assert.ok(out.endsWith('…'), `expected ellipsis suffix, got ${JSON.stringify(out)}`);
  assert.ok(!out.includes('~'), 'should not use tilde');
  assert.equal(visibleLength(out), 5);
});

test('truncate is a no-op when text fits', () => {
  assert.equal(truncate('hi', 10), 'hi');
});

test('truncate preserves ANSI sequences inside the window', () => {
  const input = `${colors.bold}hello${colors.reset} world`;
  const out = truncate(input, 6);
  assert.ok(out.startsWith(colors.bold), 'should keep leading SGR');
  assert.equal(visibleLength(out), 6);
});

test('pad right-pads to exact visible width', () => {
  assert.equal(visibleLength(pad('hi', 5)), 5);
  assert.equal(pad('hi', 5), 'hi   ');
});

test('pad truncates when text exceeds width', () => {
  const out = pad('1234567890', 4);
  assert.equal(visibleLength(out), 4);
});

test('wrapText breaks at word boundaries', () => {
  const out = wrapText('one two three four five', 10);
  for (const line of out) assert.ok(visibleLength(line) <= 10, `line over width: ${line}`);
  assert.ok(out.length >= 2);
});

test('wrapText respects maxLines', () => {
  const out = wrapText('a b c d e f g h i j k', 3, 2);
  assert.equal(out.length, 2);
});

test('wrapText returns empty string when value is empty', () => {
  assert.deepEqual(wrapText('', 10), ['']);
});

test('badge wraps content in brackets with colour', () => {
  const out = badge('ok', colors.green);
  assert.ok(out.includes('[ok]'));
  assert.ok(out.includes(colors.green));
  assert.ok(out.endsWith(colors.reset));
});

test('box produces a top/body/bottom triple', () => {
  const out = box('Title', ['line one', 'line two'], 30);
  assert.equal(out.length, 4); // top + 2 body + bottom
  assert.ok(out[0].includes(' Title '));
  assert.ok(out[0].includes('╭'));
  assert.ok(out[out.length - 1].includes('╰'));
});

test('joinColumns aligns columns with consistent left width', () => {
  const out = joinColumns(['short', 'longer text'], ['A', 'B'], 2);
  assert.equal(out.length, 2);
  // Both right halves should start at the same column
  const aPos = stripAnsi(out[0]).indexOf('A');
  const bPos = stripAnsi(out[1]).indexOf('B');
  assert.equal(aPos, bPos);
});

test('segmentedRail highlights the active item differently', () => {
  const out = segmentedRail(['a', 'b', 'c'], 'b');
  assert.ok(out.includes(' b '), 'active item is wrapped in spaces');
  assert.ok(out.includes(colors.dim), 'inactive items are dimmed');
});
