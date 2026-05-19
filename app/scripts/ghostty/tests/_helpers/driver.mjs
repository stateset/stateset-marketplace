/**
 * In-process driver for MarketplaceTui — instantiates the class directly and
 * exposes a synchronous-feeling API to dispatch keys + snapshot frames.
 *
 * No subprocess, no `script -qfc`, no cursor-decoding heuristics — we run the
 * real input handler and read the real frame buffer.
 *
 * Each driver gets a private SQLite DB so tests don't see each other's state.
 */

import { mkdirSync, rmSync, existsSync } from 'fs';
import path from 'path';
import { tmpdir } from 'os';

import { MarketplaceTui } from '../../../ghostty-marketplace.mjs';
import { stripAnsi } from '../../ansi.mjs';

let dbCounter = 0;

export async function newDriver(opts = {}) {
  // Private scratch dir per driver
  const scratch = path.join(tmpdir(), `tui-driver-${process.pid}-${++dbCounter}-${Date.now()}`);
  mkdirSync(scratch, { recursive: true });
  const dbPath = path.join(scratch, 'marketplace.db');
  process.env.STATESET_MARKETPLACE_DB_PATH = dbPath;

  const tui = new MarketplaceTui({
    url: null,
    once: true,          // skips raw-mode + render() side effects
    screen: opts.screen || null,
    ask: null,
    claude: false,
    claudePath: 'claude',
    claudeTimeoutMs: 5000,
  });

  // Override the per-instance data paths so each test is isolated
  tui.embedded.dbPath = dbPath;
  tui.embedded.dataDir = scratch;
  tui.embedded.sellerListingsPath = path.join(scratch, 'seller-listings.json');
  tui.embedded.auditPath = path.join(scratch, 'marketplace-audit.jsonl');
  tui.embedded.savedPath = path.join(scratch, 'ghostty-saved-items.json');
  tui.priceAlertsPath = path.join(scratch, 'ghostty-price-alerts.json');
  tui.sessionStatePath = path.join(scratch, 'ghostty-session.json');
  tui.supportCasesPath = path.join(scratch, 'ghostty-support-cases.json');
  tui.reviewsPath = path.join(scratch, 'product-reviews.json');
  tui.paymentsPath = path.join(scratch, 'marketplace-payments.json');
  tui.agentTranscriptPath = path.join(scratch, 'ghostty-agent-transcript.jsonl');
  tui.checkoutDefaultsPath = path.join(scratch, 'ghostty-checkout-defaults.json');

  // Seed the catalog so tests have products
  await tui.refreshAll();

  return {
    tui,
    scratch,
    dispatch: async (chunk) => {
      await tui.handleInput(chunk);
    },
    // Send a string of keystrokes one by one
    type: async (input) => {
      for (const ch of input) await tui.handleInput(ch);
    },
    snapshot: () => tui.buildFrame().join('\n'),
    plainSnapshot: () => stripAnsi(tui.buildFrame().join('\n')),
    cleanup: () => {
      try {
        // Close the SQLite connection
        if (tui.embedded?.commerce?.close) tui.embedded.commerce.close();
      } catch {}
      try {
        rmSync(scratch, { recursive: true, force: true });
      } catch {}
    },
  };
}

/** Convenience: run an action against a fresh driver and clean up. */
export async function withDriver(fn, opts = {}) {
  const driver = await newDriver(opts);
  try {
    await fn(driver);
  } finally {
    driver.cleanup();
  }
}
