import { colors, truncate } from './ansi.mjs';

/**
 * Pick which absolute indices to render in a windowed list.
 * - Keeps the cursor visible (centred when possible).
 * - With skipSelected=true, omits the cursor index (used when the selected
 *   item is rendered separately, e.g. in a Spotlight pane).
 */
export function windowIndices(total, selected, windowSize, { skipSelected = false } = {}) {
  if (total <= 0) return [];
  const cursor = Math.max(0, Math.min(selected, total - 1));
  const available = skipSelected ? Math.max(0, total - 1) : total;
  const size = Math.max(1, Math.min(windowSize, available));
  if (size === 0) return [];
  if (!skipSelected) {
    let start = Math.max(0, cursor - Math.floor(size / 2));
    start = Math.min(start, Math.max(0, total - size));
    const out = [];
    for (let i = start; i < total && out.length < size; i += 1) out.push(i);
    return out;
  }
  const order = [];
  let before = cursor - 1;
  let after = cursor + 1;
  while (order.length < size && (before >= 0 || after < total)) {
    if (after < total) {
      order.push(after);
      after += 1;
      if (order.length >= size) break;
    }
    if (before >= 0) {
      order.push(before);
      before -= 1;
    }
  }
  return order.sort((a, b) => a - b);
}

/**
 * One-line "3–7 of 24 listings" indicator above a windowed list.
 * Shows ▸N pointer when the cursor is outside the visible window,
 * and j/k/PgUp/PgDn hint when there's more to scroll.
 */
export function viewportLine(indices, total, selected, width, noun = 'item') {
  if (total === 0) return '';
  const cursor = Math.max(0, Math.min(selected, total - 1));
  const visibleSet = new Set(indices);
  const fromIndex = indices.length ? Math.min(...indices, cursor) : cursor;
  const toIndex = indices.length ? Math.max(...indices, cursor) : cursor;
  const selectedSuffix = visibleSet.has(cursor)
    ? ''
    : ` ${colors.yellow}▸ ${cursor + 1}${colors.reset}`;
  const range = total === 1
    ? `1 of 1`
    : `${fromIndex + 1}–${toIndex + 1} of ${total}`;
  const hint = total > indices.length
    ? `${colors.dim} · j/k step · PgUp/PgDn jump · g/G ends${colors.reset}`
    : '';
  return truncate(`${colors.dim}${range} ${noun}${total === 1 ? '' : 's'}${colors.reset}${selectedSuffix}${hint}`, width);
}

/**
 * Compute the minimal escape sequence to transform `prev` into `next`
 * on a terminal whose cursor is anywhere.
 *
 * - First frame (prev=null): hide cursor, clear screen, write `next`.
 * - Subsequent frames: only emit cursor-move + line-clear + content for lines
 *   whose text changed. Lines that vanished (prev longer than next) get
 *   cleared in place.
 *
 * Pure function — no I/O. Caller is responsible for writing the result to
 * stdout.
 */
export function diffFrame(prev, next) {
  if (!prev) {
    return `\x1b[?25l\x1b[2J\x1b[H${next.join('\n')}`;
  }
  let out = '';
  const limit = Math.max(prev.length, next.length);
  for (let i = 0; i < limit; i += 1) {
    if (prev[i] === next[i]) continue;
    out += `\x1b[${i + 1};1H\x1b[2K`;
    if (next[i] !== undefined) out += next[i];
  }
  return out;
}
