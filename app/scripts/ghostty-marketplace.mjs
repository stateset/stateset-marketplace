#!/usr/bin/env node

import { spawn } from 'child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { readFile, rename, writeFile } from 'fs/promises';
import path from 'path';

import {
  colors,
  fg,
  bg,
  stripAnsi,
  visibleLength,
  truncate,
  pad,
  wrapText,
  badge,
  stars,
  progressBar,
  sparkline,
  box,
  joinColumns,
  segmentedRail,
} from './ghostty/ansi.mjs';
import {
  screens,
  categoryFilters,
  sortModes,
  returnReasons,
  supportTopics,
  defaultPromotions,
  defaultBundles,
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
  defaultReviewTemplates,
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
  nowIso,
  dateOrNow,
  addHours,
  shortDate,
  shortDateTime,
} from './ghostty/format.mjs';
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
} from './ghostty/product.mjs';
import { APP_ROOT, EmbeddedMarketplace } from './ghostty/embedded.mjs';
import { windowIndices, viewportLine, diffFrame } from './ghostty/frame.mjs';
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
} from './ghostty/agent-intent.mjs';


function parseArgs(argv) {
  const args = {
    url: process.env.MARKETPLACE_TUI_URL || null,
    once: false,
    screen: null,
    ask: null,
    claude:
      process.env.MARKETPLACE_TUI_CLAUDE === '0'
        ? false
        : process.env.MARKETPLACE_TUI_CLAUDE === '1'
          ? true
          : true,
    claudePath: process.env.CLAUDE_PATH || 'claude',
    claudeTimeoutMs: Number(process.env.MARKETPLACE_TUI_CLAUDE_TIMEOUT_MS || 45000),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--url' && argv[index + 1]) {
      args.url = argv[index + 1];
      index += 1;
    } else if (arg.startsWith('--url=')) {
      args.url = arg.slice('--url='.length);
    } else if (arg === '--once') {
      args.once = true;
    } else if (arg === '--screen' && argv[index + 1]) {
      args.screen = argv[index + 1];
      index += 1;
    } else if (arg.startsWith('--screen=')) {
      args.screen = arg.slice('--screen='.length);
    } else if ((arg === '--ask' || arg === '--agent-command') && argv[index + 1]) {
      args.ask = argv[index + 1];
      index += 1;
    } else if (arg.startsWith('--ask=')) {
      args.ask = arg.slice('--ask='.length);
    } else if (arg.startsWith('--agent-command=')) {
      args.ask = arg.slice('--agent-command='.length);
    } else if (arg === '--claude') {
      args.claude = true;
    } else if (arg === '--no-claude') {
      args.claude = false;
    } else if (arg === '--claude-path' && argv[index + 1]) {
      args.claudePath = argv[index + 1];
      index += 1;
    } else if (arg.startsWith('--claude-path=')) {
      args.claudePath = arg.slice('--claude-path='.length);
    } else if (arg === '--claude-timeout-ms' && argv[index + 1]) {
      args.claudeTimeoutMs = Number(argv[index + 1]);
      index += 1;
    } else if (arg.startsWith('--claude-timeout-ms=')) {
      args.claudeTimeoutMs = Number(arg.slice('--claude-timeout-ms='.length));
    }
  }
  return args;
}

class CookieJar {
  constructor() {
    this.cookies = new Map();
  }

  header() {
    return Array.from(this.cookies.entries())
      .map(([key, value]) => `${key}=${value}`)
      .join('; ');
  }

  get(name) {
    return this.cookies.get(name) || '';
  }

  store(headers) {
    const getSetCookie = headers.getSetCookie?.bind(headers);
    const values = getSetCookie ? getSetCookie() : [headers.get('set-cookie')].filter(Boolean);
    for (const value of values) {
      for (const part of splitSetCookie(value)) {
        const [pair] = part.split(';');
        const equals = pair.indexOf('=');
        if (equals > 0) {
          this.cookies.set(pair.slice(0, equals).trim(), pair.slice(equals + 1).trim());
        }
      }
    }
  }
}

function splitSetCookie(value) {
  if (!value || !value.includes(',')) {
    return value ? [value] : [];
  }

  const parts = [];
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === ',' && /\s*[A-Za-z0-9_.-]+=/.test(value.slice(index + 1, index + 80))) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(value.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

export class MarketplaceTui {
  constructor({ url, once, screen, ask, claude, claudePath, claudeTimeoutMs }) {
    this.apiUrl = url ? url.replace(/\/$/, '') : null;
    this.embedded = this.apiUrl ? null : new EmbeddedMarketplace();
    this.baseUrl = this.apiUrl || this.embedded.label;
    this.once = once;
    this.agentCommand = ask;
    this.claudeEnabled = Boolean(claude);
    this.claudePath = claudePath || 'claude';
    this.claudeTimeoutMs = Number.isFinite(claudeTimeoutMs) && claudeTimeoutMs > 1000 ? claudeTimeoutMs : 45000;
    this.claudeLastError = '';
    this.jar = new CookieJar();
    this.screen = screens.includes(screen) ? screen : 'catalog';
    this.previousScreen = 'catalog';
    this.selected = 0;
    this.query = '';
    this.category = 'all';
    this.sort = 'featured';
    this.message = 'Loading marketplace...';
    this.error = '';
    this.loading = false;
    this.products = [];
    this.allProducts = [];
    this.savedProducts = [];
    this.savedSkus = new Set();
    this.compareSkus = new Set();
    this.priceAlerts = [];
    this.priceAlertsPath = path.join(APP_ROOT, 'data', 'ghostty-price-alerts.json');
    this.sessionStatePath = path.join(APP_ROOT, 'data', 'ghostty-session.json');
    this.pendingSelectedSku = null;
    this.pendingDetailSku = null;
    this.sessionRestored = false;
    this.cart = null;
    this.promotions = [];
    this.orders = [];
    this.paymentAuthorizations = [];
    this.paymentsPath = path.join(APP_ROOT, 'data', 'marketplace-payments.json');
    this.sellerOrders = [];
    this.returns = [];
    this.supportCases = [];
    this.supportCasesPath = path.join(APP_ROOT, 'data', 'ghostty-support-cases.json');
    this.events = [];
    this.eventsTypeFilter = 'all';
    this.recentlyViewedSkus = [];
    this.previousSessionAt = null;
    this.recentSearches = [];
    this.cartUndoStack = [];
    this.checkoutDefaultsPath = path.join(APP_ROOT, 'data', 'ghostty-checkout-defaults.json');
    this.checkoutDefaults = null;
    this.productReviews = new Map();
    this.reviewsPath = path.join(APP_ROOT, 'data', 'product-reviews.json');
    this.detailProduct = null;
    this.detailOrder = null;
    this.detailOrderMeta = null;
    this.prompt = null;
    this.form = null;
    this.agentInput = '';
    this.agentBusy = false;
    this.agentHistory = [];
    this.agentHistoryIndex = null;
    this.agentContextProduct = null;
    this.agentCompletionSeed = null;
    this.agentCompletionItems = [];
    this.agentCompletionIndex = 0;
    this.agentTranscriptPath = path.join(APP_ROOT, 'data', 'ghostty-agent-transcript.jsonl');
    this.agentPersistedCount = 0;
    this.agentTranscriptLastError = '';
    this.agentMessages = [
      {
        role: 'agent',
        text:
          'Marketplace agent online. Local tools can search, save, compare, cart, fulfill, and checkout. Open-ended chat is piped to Claude when Claude is enabled. Press Tab for command completion.',
      },
    ];
    this.stopped = false;
    this.lastFrame = null;
    this.resizeTimer = null;
    this.lastQuitAt = 0;
    this.paletteResult = null;
    this.helpOverlayOpen = false;
    this.menuPicker = null;
    this.compareOverlayOpen = false;
  }

  async start() {
    // Session restore is only useful for interactive runs. --once invocations
    // (used for screenshots and the regression suite) should always show the
    // explicitly-requested state.
    if (!this.once && process.stdin.isTTY) {
      this.loadSessionState();
      await this.seedAgentHistoryFromTranscript();
    }
    await this.refreshAll();
    this.applyPendingSelection();
    this.applyResumeBanner();
    if (this.agentCommand) {
      await this.runInitialAgentCommand(this.agentCommand);
    }
    if (this.once || !process.stdin.isTTY) {
      process.stdout.write(this.renderToString());
      return;
    }

    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    process.stdout.write('\x1b[?25l');
    process.on('exit', () => process.stdout.write('\x1b[?25h\x1b[0m'));
    process.stdout.on('resize', () => {
      if (this.resizeTimer) clearTimeout(this.resizeTimer);
      this.resizeTimer = setTimeout(() => {
        this.resizeTimer = null;
        this.lastFrame = null;
        this.render();
      }, 80);
    });
    process.stdin.on('data', (chunk) => {
      void this.handleInput(chunk);
    });
    this.render();
  }

  async runInitialAgentCommand(command) {
    this.screen = 'agent';
    this.appendAgentMessage('user', command);
    this.agentBusy = true;
    this.loading = true;
    try {
      const response = await this.runAgentCommand(command);
      if (response) this.appendAgentMessage('agent', response);
      this.error = '';
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Agent command failed';
      this.error = message;
      this.appendAgentMessage('agent', `Command failed: ${message}`);
    } finally {
      this.agentBusy = false;
      this.loading = false;
      this.clampSelection();
    }
  }

  stop() {
    this.stopped = true;
    this.saveSessionState();
    if (process.stdin.isTTY) {
      process.stdin.setRawMode(false);
    }
    process.stdout.write('\x1b[?25h\x1b[0m\x1b[2J\x1b[H');
    process.exit(0);
  }

  loadSessionState() {
    try {
      const raw = readFileSync(this.sessionStatePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      if (typeof parsed.screen === 'string' && screens.includes(parsed.screen)) {
        this.screen = parsed.screen;
      } else if (parsed.screen === 'product') {
        // Detail screen — restore catalog as the visible screen + remember the product
        this.screen = 'catalog';
      }
      if (typeof parsed.query === 'string') this.query = parsed.query;
      if (typeof parsed.category === 'string' && categoryFilters.includes(parsed.category)) {
        this.category = parsed.category;
      }
      if (typeof parsed.sort === 'string' && sortModes.includes(parsed.sort)) {
        this.sort = parsed.sort;
      }
      if (Array.isArray(parsed.compareSkus)) {
        this.compareSkus = new Set(parsed.compareSkus.filter((s) => typeof s === 'string'));
      }
      if (typeof parsed.selectedSku === 'string') this.pendingSelectedSku = parsed.selectedSku;
      if (typeof parsed.detailSku === 'string') this.pendingDetailSku = parsed.detailSku;
      if (typeof parsed.eventsTypeFilter === 'string') this.eventsTypeFilter = parsed.eventsTypeFilter;
      if (Array.isArray(parsed.recentlyViewedSkus)) {
        this.recentlyViewedSkus = parsed.recentlyViewedSkus.filter((s) => typeof s === 'string').slice(0, 8);
      }
      if (Array.isArray(parsed.recentSearches)) {
        this.recentSearches = parsed.recentSearches.filter((s) => typeof s === 'string').slice(0, 8);
      }
      if (typeof parsed.savedAt === 'string') {
        const parsedTime = Date.parse(parsed.savedAt);
        if (Number.isFinite(parsedTime)) this.previousSessionAt = parsed.savedAt;
      }
      this.sessionRestored = true;
    } catch {
      // Missing or unparseable file — first run.
    }
  }

  applyPendingSelection() {
    // After refreshAll loads products/orders, map the saved SKU back to an index.
    if (this.pendingSelectedSku) {
      const list = this.currentListItems();
      const idx = list.findIndex((item) => item?.sku === this.pendingSelectedSku);
      if (idx >= 0) this.selected = idx;
      this.pendingSelectedSku = null;
    }
    if (this.pendingDetailSku && this.products.length) {
      const product = this.products.find((p) => p.sku === this.pendingDetailSku);
      if (product) {
        this.detailProduct = product;
        this.previousScreen = this.screen;
        this.screen = 'product';
      }
      this.pendingDetailSku = null;
    }
    this.clampSelection();
  }

  currentListItems() {
    if (this.screen === 'catalog') return this.products;
    if (this.screen === 'saved') return this.savedProducts;
    if (this.screen === 'inventory') return this.inventoryProducts();
    return [];
  }

  applyResumeBanner() {
    if (!this.previousSessionAt) return;
    const since = Date.parse(this.previousSessionAt);
    if (!Number.isFinite(since)) return;

    const newEvents = (this.events || []).filter((event) => {
      const t = Date.parse(event.createdAt || event.time || '');
      return Number.isFinite(t) && t > since;
    });
    const newOrders = (this.orders || []).filter((order) => {
      const t = Date.parse(order.createdAt || order.updatedAt || '');
      return Number.isFinite(t) && t > since;
    });
    const newSpend = newOrders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);

    if (newEvents.length === 0 && newOrders.length === 0) return;

    // Format gap: minutes/hours/days
    const gap = Date.now() - since;
    const gapLabel = gap >= 86400000
      ? `${Math.round(gap / 86400000)}d ago`
      : gap >= 3600000
        ? `${Math.round(gap / 3600000)}h ago`
        : gap >= 60000
          ? `${Math.round(gap / 60000)}m ago`
          : 'just now';

    const parts = [];
    if (newEvents.length) parts.push(`${newEvents.length} event${newEvents.length === 1 ? '' : 's'}`);
    if (newOrders.length) parts.push(`${newOrders.length} order${newOrders.length === 1 ? '' : 's'} (${money(newSpend)})`);
    this.message = `Since ${gapLabel}: ${parts.join(' · ')}`;
  }

  recordRecentSearch(query) {
    const term = String(query || '').trim();
    if (!term) return;
    const next = [term, ...this.recentSearches.filter((q) => q !== term)].slice(0, 8);
    this.recentSearches = next;
    this.saveSessionState();
  }

  searchSuggestions(seed) {
    const needle = String(seed || '').trim().toLowerCase();
    const sources = this.marketplaceProducts();
    const scored = [];

    for (const product of sources) {
      const title = product.shortTitle || product.title || '';
      const sku = product.sku || '';
      const category = product.categoryName || '';
      if (!needle) {
        scored.push({ value: title, score: Number(product.rating || 0) });
        continue;
      }
      const titleHit = title.toLowerCase().includes(needle);
      const skuHit = sku.toLowerCase().includes(needle);
      const catHit = category.toLowerCase().includes(needle);
      if (!titleHit && !skuHit && !catHit) continue;
      const score =
        (skuHit ? 100 : 0) +
        (titleHit && title.toLowerCase().startsWith(needle) ? 50 : titleHit ? 20 : 0) +
        (catHit ? 5 : 0) +
        Number(product.rating || 0);
      scored.push({ value: title, score });
      if (skuHit) scored.push({ value: sku, score: score + 10 });
    }
    // Dedup, sort, cap
    const seen = new Set();
    return scored
      .sort((a, b) => b.score - a.score)
      .map((s) => s.value)
      .filter((v) => {
        const k = v.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      })
      .slice(0, 10);
  }

  recordRecentlyViewed(sku) {
    if (!sku || typeof sku !== 'string') return;
    const next = [sku, ...this.recentlyViewedSkus.filter((s) => s !== sku)].slice(0, 8);
    this.recentlyViewedSkus = next;
    this.saveSessionState();
  }

  recentlyViewedProducts() {
    if (!this.recentlyViewedSkus.length) return [];
    const bySku = new Map(this.marketplaceProducts().map((p) => [p.sku, p]));
    return this.recentlyViewedSkus.map((sku) => bySku.get(sku)).filter(Boolean);
  }

  saveSessionState() {
    try {
      const list = this.currentListItems();
      const selectedSku = list[this.selected]?.sku || null;
      const payload = {
        version: 1,
        screen: this.screen,
        selectedSku,
        detailSku: this.screen === 'product' ? this.detailProduct?.sku || null : null,
        query: this.query || '',
        category: this.category || 'all',
        sort: this.sort || 'featured',
        eventsTypeFilter: this.eventsTypeFilter || 'all',
        compareSkus: Array.from(this.compareSkus),
        recentlyViewedSkus: this.recentlyViewedSkus.slice(0, 8),
        recentSearches: this.recentSearches.slice(0, 8),
        savedAt: new Date().toISOString(),
      };
      mkdirSync(path.dirname(this.sessionStatePath), { recursive: true });
      writeFileSync(this.sessionStatePath, `${JSON.stringify(payload, null, 2)}\n`);
    } catch {
      // Best-effort persistence — never crash on save failures.
    }
  }

  async request(path, options = {}) {
    if (!this.apiUrl) {
      throw new Error('HTTP API mode is not enabled');
    }
    const headers = {
      Accept: 'application/json',
      ...(options.headers || {}),
    };
    const cookieHeader = this.jar.header();
    if (cookieHeader) {
      headers.cookie = cookieHeader;
    }

    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.method && options.method !== 'GET') {
      headers['x-marketplace-csrf'] = this.jar.get('ss_marketplace_csrf');
    }

    const response = await fetch(`${this.apiUrl}${path}`, {
      ...options,
      headers,
    });
    this.jar.store(response.headers);
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) {
      throw new Error(data?.error || `${response.status} ${response.statusText}`);
    }
    return data;
  }

  async refreshAll() {
    this.loading = true;
    this.render();
    try {
      await Promise.all([
        this.fetchCatalog(),
        this.fetchSaved(),
        this.fetchPriceAlerts(),
        this.fetchCart(),
        this.fetchPromotions(),
        this.fetchOrders(),
        this.fetchPayments(),
        this.fetchSellerOrders(),
        this.fetchReturns(),
        this.fetchSupportCases(),
        this.fetchEvents(),
        this.fetchReviews(),
      ]);
      this.message = `Connected to ${this.baseUrl}`;
      this.error = '';
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Failed to load marketplace';
      this.message = `Could not reach ${this.baseUrl}`;
    } finally {
      this.loading = false;
      this.clampSelection();
      this.render();
    }
  }

  async fetchCatalog() {
    if (this.embedded) {
      const needsAll = this.query || this.category !== 'all' || this.sort !== 'featured';
      const [products, allProducts] = await Promise.all([
        this.embedded.products(this.query, this.category, this.sort),
        needsAll ? this.embedded.products('', 'all', 'featured') : Promise.resolve(null),
      ]);
      this.products = products;
      this.allProducts = allProducts || products;
      return;
    }
    const params = new URLSearchParams();
    if (this.query) params.set('q', this.query);
    if (this.category !== 'all') params.set('category', this.category);
    if (this.sort) params.set('sort', this.sort);
    const data = await this.request(`/api/catalog${params.toString() ? `?${params}` : ''}`);
    this.products = data.products || [];
    if (!this.query && this.category === 'all') {
      this.allProducts = this.products;
    } else {
      const allData = await this.request('/api/catalog?sort=featured');
      this.allProducts = allData.products || this.products;
    }
  }

  async fetchSaved() {
    if (this.embedded) {
      const skus = await this.embedded.savedSkus();
      this.savedSkus = new Set(skus);
      this.savedProducts = await this.embedded.savedProducts(this.query, this.category, this.sort);
      return;
    }
    this.savedProducts = this.products.filter((product) => this.savedSkus.has(product.sku));
  }

  async fetchPriceAlerts() {
    try {
      const raw = await readFile(this.priceAlertsPath, 'utf8');
      const parsed = JSON.parse(raw);
      this.priceAlerts = Array.isArray(parsed) ? parsed.filter((alert) => alert?.sku && alert.active !== false) : [];
    } catch {
      this.priceAlerts = [];
    }
  }

  async writePriceAlerts(alerts) {
    mkdirSync(path.dirname(this.priceAlertsPath), { recursive: true });
    const tempPath = `${this.priceAlertsPath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(alerts, null, 2)}\n`);
    await rename(tempPath, this.priceAlertsPath);
    this.priceAlerts = alerts.filter((alert) => alert?.sku && alert.active !== false);
  }

  async fetchCart() {
    if (this.embedded) {
      this.cart = await this.embedded.cart();
      return;
    }
    const data = await this.request('/api/cart');
    this.cart = data.cart || null;
  }

  async fetchPromotions() {
    if (this.embedded) {
      this.promotions = await this.embedded.promotions();
      return;
    }
    this.promotions = [];
  }

  async fetchOrders() {
    if (this.embedded) {
      this.orders = await this.embedded.orders();
      return;
    }
    const data = await this.request('/api/orders');
    this.orders = data.orders || [];
  }

  async fetchPayments() {
    try {
      const raw = await readFile(this.paymentsPath, 'utf8');
      const parsed = JSON.parse(raw);
      const authorizations = Array.isArray(parsed?.authorizations) ? parsed.authorizations : [];
      this.paymentAuthorizations = authorizations.sort(
        (a, b) => Date.parse(b.capturedAt || b.createdAt || 0) - Date.parse(a.capturedAt || a.createdAt || 0),
      );
    } catch {
      this.paymentAuthorizations = [];
    }
  }

  async fetchSellerOrders() {
    if (this.embedded) {
      this.sellerOrders = await this.embedded.sellerOrders();
      return;
    }
    const data = await this.request('/api/seller/orders');
    this.sellerOrders = data.orders || [];
  }

  async fetchReturns() {
    if (this.embedded) {
      this.returns = await this.embedded.returns();
      return;
    }
    this.returns = this.detailOrderMeta?.returns || [];
  }

  async fetchSupportCases() {
    try {
      const raw = await readFile(this.supportCasesPath, 'utf8');
      const parsed = JSON.parse(raw);
      this.supportCases = Array.isArray(parsed)
        ? parsed
            .filter((entry) => entry?.id)
            .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0))
        : [];
    } catch {
      this.supportCases = [];
    }
  }

  async writeSupportCases(cases) {
    mkdirSync(path.dirname(this.supportCasesPath), { recursive: true });
    const sorted = cases
      .filter((entry) => entry?.id)
      .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0));
    const tempPath = `${this.supportCasesPath}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tempPath, `${JSON.stringify(sorted, null, 2)}\n`);
    await rename(tempPath, this.supportCasesPath);
    this.supportCases = sorted;
  }

  async fetchEvents() {
    if (this.embedded) {
      // Pull a bigger window so client-side filtering by event-type prefix
      // (events screen `f` picker) still has rows to display.
      this.events = await this.embedded.events(200);
      return;
    }
    const data = await this.request('/api/events?limit=25');
    this.events = data.events || [];
  }

  async fetchReviews() {
    try {
      const raw = await readFile(this.reviewsPath, 'utf8');
      const parsed = JSON.parse(raw);
      const reviews = Array.isArray(parsed) ? parsed : [];
      const bySku = new Map();
      for (const review of reviews) {
        if (!review?.sku) continue;
        const current = bySku.get(review.sku) || [];
        current.push(review);
        bySku.set(review.sku, current);
      }
      for (const entries of bySku.values()) {
        entries.sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
      }
      this.productReviews = bySku;
    } catch {
      this.productReviews = new Map();
    }
  }

  async handleInput(chunk) {
    if (this.stopped) return;
    if (chunk === '\u0003') {
      this.stop();
      return;
    }
    if (this.prompt) {
      await this.handlePromptInput(chunk);
      return;
    }

    if (this.screen === 'agent') {
      await this.handleAgentInput(chunk);
      return;
    }

    if (this.menuPicker) {
      await this.handleMenuPickerInput(chunk);
      return;
    }
    if (chunk === '\x1b' && (this.paletteResult || this.helpOverlayOpen || this.compareOverlayOpen)) {
      this.paletteResult = null;
      this.helpOverlayOpen = false;
      this.compareOverlayOpen = false;
      this.message = '';
      this.render();
      return;
    }
    if (chunk === 'q') {
      const now = Date.now();
      if (now - this.lastQuitAt < 1500) {
        this.stop();
        return;
      }
      this.lastQuitAt = now;
      this.message = 'Press q again to quit (Ctrl-C to force)';
      this.render();
      return;
    }
    if (chunk === '\t') {
      this.switchScreen(screens[(screens.indexOf(this.screen) + 1) % screens.length]);
      return;
    }
    if (chunk === '\x1b[A' || chunk === 'k') {
      this.selected = Math.max(0, this.selected - 1);
      this.render();
      return;
    }
    if (chunk === '\x1b[B' || chunk === 'j') {
      this.selected += 1;
      this.clampSelection();
      this.render();
      return;
    }
    if (chunk === '\x1b[5~') {
      this.selected = Math.max(0, this.selected - 5);
      this.render();
      return;
    }
    if (chunk === '\x1b[6~') {
      this.selected += 5;
      this.clampSelection();
      this.render();
      return;
    }
    if (chunk === '\x1b[H') {
      this.selected = 0;
      this.render();
      return;
    }
    if (chunk === 'G' || chunk === '\x1b[F') {
      this.selected = Math.max(0, this.currentItemsCount() - 1);
      this.render();
      return;
    }
    if (/^[1-9]$/.test(chunk) && Number(chunk) <= Math.min(9, screens.length)) {
      this.switchScreen(screens[Number(chunk) - 1]);
      return;
    }
    if (chunk === '0' && screens.length >= 10) {
      this.switchScreen(screens[9]);
      return;
    }
    if (chunk === 'r') {
      await this.refreshAll();
      return;
    }
    if (chunk === 'g') {
      this.switchScreen('agent');
      return;
    }
    if (chunk === '?') {
      this.helpOverlayOpen = !this.helpOverlayOpen;
      this.paletteResult = null;
      this.message = this.helpOverlayOpen ? 'Keyboard help — Esc dismiss' : '';
      this.render();
      return;
    }
    if (chunk === ':') {
      this.openCommandPalette();
      return;
    }
    if (chunk === 'i') {
      this.switchScreen('insights');
      return;
    }
    if (chunk === 'I') {
      this.switchScreen('inventory');
      return;
    }
    if (chunk === 'P' && !['catalog', 'saved', 'product'].includes(this.screen)) {
      this.switchScreen('payments');
      return;
    }
    if (chunk === '/') {
      this.ask('Search catalog', this.query, async (value) => {
        const query = value.trim();
        this.query = query;
        this.selected = 0;
        if (query) this.recordRecentSearch(query);
        await Promise.all([this.fetchCatalog(), this.fetchSaved()]);
        this.switchScreen('catalog');
      }, {
        history: this.recentSearches,
        completions: (seed) => this.searchSuggestions(seed),
      });
      return;
    }
    if (chunk === 'f' && (this.screen === 'catalog' || this.screen === 'saved')) {
      this.openCategoryPicker();
      return;
    }
    if (chunk === 'f' && this.screen === 'events') {
      this.openEventsTypeFilterPicker();
      return;
    }
    if (chunk === 'o' && (this.screen === 'catalog' || this.screen === 'saved')) {
      this.openSortPicker();
      return;
    }
    if (chunk === 'z' && (this.screen === 'catalog' || this.screen === 'saved')) {
      const hadFilters = Boolean(this.query) || this.category !== 'all' || this.sort !== 'featured';
      this.query = '';
      this.category = 'all';
      this.sort = 'featured';
      this.selected = 0;
      await Promise.all([this.fetchCatalog(), this.fetchSaved()]);
      this.message = hadFilters ? 'Filters cleared' : 'No filters were active';
      this.render();
      return;
    }
    if (chunk === 'z' && this.screen === 'events') {
      const had = this.eventsTypeFilter && this.eventsTypeFilter !== 'all';
      this.eventsTypeFilter = 'all';
      this.selected = 0;
      this.saveSessionState();
      this.message = had ? 'Event filter cleared' : 'No event filter was active';
      this.render();
      return;
    }
    if (chunk === '\r') {
      await this.activateSelected();
      return;
    }
    if (chunk === 'b' && (this.screen === 'product' || this.screen === 'orderDetail')) {
      this.switchScreen(this.previousScreen);
      return;
    }
    if (this.screen === 'catalog' || this.screen === 'saved' || this.screen === 'product') {
      if (chunk === 'a') await this.addSelectedProduct();
      if (chunk === 'A' && this.screen === 'saved') {
        await this.addAllSavedToCart();
        return;
      }
      if (chunk === 'P') {
        await this.buyNowSelected();
        return;
      }
      if (chunk === 'n') this.startListingForm();
      if (chunk === 'w') await this.toggleSavedSelected();
      if (chunk === 'm') this.toggleCompareSelected();
      if (chunk === 'M') {
        this.compareOverlayOpen = !this.compareOverlayOpen;
        this.paletteResult = null;
        this.helpOverlayOpen = false;
        this.message = this.compareOverlayOpen ? 'Compare overlay — Esc dismiss' : '';
        this.render();
        return;
      }
      if (chunk === 'B') await this.addSelectedBundle();
      if (chunk === 'R') this.startReviewForm();
      if (chunk === 'S') this.startSupportForm();
      if (chunk === '!') this.startPriceAlertPrompt();
      if (chunk === 'v') this.switchScreen('saved');
      return;
    }
    if (this.screen === 'cart') {
      if (chunk === 'Q') {
        await this.quickCheckout();
        return;
      }
      if (chunk === 'w') {
        await this.saveSelectedCartItemForLater();
        return;
      }
      if (chunk === 'u') {
        await this.undoCartRemoval();
        return;
      }
      if (chunk === '+') await this.updateCartQuantity(1);
      if (chunk === '-') await this.updateCartQuantity(-1);
      if (chunk === 'x') await this.removeCartItem();
      if (chunk === 'e') await this.clearCart();
      if (chunk === 'C') this.startCouponPrompt();
      if (chunk === 'U') {
        await this.runMutation(async () => {
          await this.removeCouponCode('keyboard');
        });
      }
      if (chunk === 'c') this.startCheckoutForm();
      return;
    }
    if (this.screen === 'orders' || this.screen === 'orderDetail') {
      if (chunk === 'R') this.startReturnForm();
      if (chunk === 'S') this.startSupportForm();
      return;
    }
    if (this.screen === 'seller') {
      if (chunk === 'c') await this.fulfillSelected('confirm');
      if (chunk === 'p') await this.fulfillSelected('process');
      if (chunk === 's') this.startShipPrompt();
      if (chunk === 'd') await this.fulfillSelected('deliver');
      if (chunk === 'x') await this.fulfillSelected('cancel');
      if (chunk === 'n') this.startListingForm();
    }
    if (this.screen === 'inventory') {
      if (chunk === '+') await this.adjustSelectedInventory(5, 'keyboard restock');
      if (chunk === '-') await this.adjustSelectedInventory(-1, 'keyboard decrement');
      if (chunk === 'A') this.startInventoryAdjustPrompt();
      if (chunk === 'n') this.startListingForm();
    }
  }

  async handlePromptInput(chunk) {
    if (chunk === '\u0003') {
      this.stop();
      return;
    }
    if (chunk === '\x1b') {
      this.prompt = null;
      this.form = null;
      this.render();
      return;
    }
    if (chunk === '\r') {
      const prompt = this.prompt;
      this.prompt = null;
      await prompt.onSubmit(prompt.value);
      this.render();
      return;
    }
    if (chunk === '\x7f' || chunk === '\b') {
      this.prompt.value = this.prompt.value.slice(0, -1);
      this.render();
      return;
    }
    if (chunk === '\t' && typeof this.prompt.completions === 'function') {
      this.completePromptInput();
      return;
    }
    if ((chunk === '\x1b[A' || chunk === '\x1b[B') && Array.isArray(this.prompt.history) && this.prompt.history.length > 0) {
      const history = this.prompt.history;
      if (chunk === '\x1b[A') {
        if (this.prompt.historyIndex === null || this.prompt.historyIndex === undefined) {
          this.prompt.savedValue = this.prompt.value;
          this.prompt.historyIndex = history.length - 1;
        } else {
          this.prompt.historyIndex = Math.max(0, this.prompt.historyIndex - 1);
        }
        this.prompt.value = history[this.prompt.historyIndex] || '';
      } else {
        if (this.prompt.historyIndex === null || this.prompt.historyIndex === undefined) return;
        this.prompt.historyIndex += 1;
        if (this.prompt.historyIndex >= history.length) {
          this.prompt.historyIndex = null;
          this.prompt.value = this.prompt.savedValue || '';
        } else {
          this.prompt.value = history[this.prompt.historyIndex] || '';
        }
      }
      this.render();
      return;
    }
    if (chunk >= ' ' && chunk !== '\x7f') {
      this.prompt.value += chunk;
      this.prompt.completionSeed = null;
      this.prompt.completionItems = [];
      this.prompt.completionIndex = 0;
      this.render();
    }
  }

  completePromptInput() {
    const p = this.prompt;
    // If the user's current value matches a previous completion result, cycle
    // through the same suggestion list. Otherwise treat the current value as
    // the seed for a fresh suggestion query.
    const seedCandidate =
      p.completionSeed !== null && p.completionItems.includes(p.value)
        ? p.completionSeed
        : p.value;
    if (seedCandidate !== p.completionSeed) {
      p.completionSeed = seedCandidate;
      p.completionItems = (p.completions(seedCandidate) || []).slice(0, 12);
      p.completionIndex = 0;
    } else if (p.completionItems.length > 0) {
      p.completionIndex = (p.completionIndex + 1) % p.completionItems.length;
    }
    if (p.completionItems.length === 0) {
      this.message = 'No completions';
      this.render();
      return;
    }
    p.value = p.completionItems[p.completionIndex];
    this.message = `Completion ${p.completionIndex + 1}/${p.completionItems.length}`;
    this.render();
  }

  async handleAgentInput(chunk) {
    if (this.agentBusy) return;
    if (chunk === '\t') {
      this.completeAgentInput();
      return;
    }
    if (chunk === '\x1b[A') {
      if (this.agentHistory.length === 0) return;
      this.agentHistoryIndex =
        this.agentHistoryIndex === null
          ? this.agentHistory.length - 1
          : Math.max(0, this.agentHistoryIndex - 1);
      this.agentInput = this.agentHistory[this.agentHistoryIndex] || '';
      this.resetAgentCompletion();
      this.render();
      return;
    }
    if (chunk === '\x1b[B') {
      if (this.agentHistoryIndex === null) return;
      this.agentHistoryIndex += 1;
      if (this.agentHistoryIndex >= this.agentHistory.length) {
        this.agentHistoryIndex = null;
        this.agentInput = '';
      } else {
        this.agentInput = this.agentHistory[this.agentHistoryIndex] || '';
      }
      this.resetAgentCompletion();
      this.render();
      return;
    }
    if (chunk === '\x1b') {
      if (this.agentInput) {
        this.agentInput = '';
        this.resetAgentCompletion();
        this.render();
        return;
      }
      this.switchScreen(this.previousScreen && this.previousScreen !== 'agent' ? this.previousScreen : 'catalog');
      return;
    }
    if (chunk === '\u000c') {
      this.agentMessages = [];
      this.agentInput = '';
      this.resetAgentCompletion();
      this.render();
      return;
    }
    if (chunk === '\r') {
      await this.submitAgentInput();
      return;
    }
    if (chunk === '\x7f' || chunk === '\b') {
      this.agentInput = this.agentInput.slice(0, -1);
      this.resetAgentCompletion();
      this.render();
      return;
    }
    if (chunk >= ' ' && chunk !== '\x7f') {
      this.agentInput += chunk;
      this.resetAgentCompletion();
      this.render();
    }
  }

  resetAgentCompletion() {
    this.agentCompletionSeed = null;
    this.agentCompletionItems = [];
    this.agentCompletionIndex = 0;
  }

  completeAgentInput() {
    const seed =
      this.agentCompletionSeed !== null && this.agentCompletionItems.includes(this.agentInput)
        ? this.agentCompletionSeed
        : this.agentInput;
    if (seed !== this.agentCompletionSeed) {
      this.agentCompletionSeed = seed;
      this.agentCompletionItems = this.agentSuggestions(10, seed);
      this.agentCompletionIndex = 0;
    } else {
      this.agentCompletionIndex = (this.agentCompletionIndex + 1) % Math.max(1, this.agentCompletionItems.length);
    }
    if (this.agentCompletionItems.length === 0) {
      this.message = 'No agent completions available';
      this.render();
      return;
    }
    this.agentInput = this.agentCompletionItems[this.agentCompletionIndex];
    this.message = `Completion ${this.agentCompletionIndex + 1}/${this.agentCompletionItems.length}`;
    this.render();
  }

  appendAgentMessage(role, text) {
    const message = {
      id: `msg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      role,
      text,
      createdAt: nowIso(),
    };
    this.agentMessages.push(message);
    this.persistAgentMessage(message);
    if (this.agentMessages.length > 80) {
      this.agentMessages = this.agentMessages.slice(-80);
    }
  }

  persistAgentMessage(message) {
    try {
      mkdirSync(path.dirname(this.agentTranscriptPath), { recursive: true });
      appendFileSync(
        this.agentTranscriptPath,
        `${JSON.stringify({ ...message, text: stripAnsi(message.text) })}\n`,
      );
      this.agentPersistedCount += 1;
      this.agentTranscriptLastError = '';
    } catch (error) {
      this.agentTranscriptLastError = error instanceof Error ? error.message : 'Could not persist transcript';
    }
  }

  appendToolTrace(name, detail, metadata = {}) {
    const fields = Object.entries(metadata)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(', ') : value}`);
    const body = fields.length ? `${detail}\n${fields.join('\n')}` : detail;
    this.appendAgentMessage('tool', `${name}\n${body}`);
  }

  async seedAgentHistoryFromTranscript() {
    try {
      // Pull a generous slice and keep only user-role turns; dedupe consecutive
      // duplicates so ↑ doesn't repeat the same command.
      const messages = await this.readAgentTranscript(200);
      const seen = [];
      for (const message of messages) {
        if (message.role !== 'user') continue;
        const text = String(message.text || '').trim();
        if (!text) continue;
        if (seen[seen.length - 1] === text) continue;
        seen.push(text);
      }
      this.agentHistory = seen.slice(-50);
    } catch {
      // Missing/unreadable transcript — start fresh.
    }
  }

  async readAgentTranscript(limit = 30) {
    try {
      const raw = await readFile(this.agentTranscriptPath, 'utf8');
      const messages = raw
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          try {
            return JSON.parse(line);
          } catch {
            return null;
          }
        })
        .filter((message) => message && typeof message.text === 'string' && typeof message.role === 'string');
      return messages.slice(-limit);
    } catch {
      return [];
    }
  }

  async agentTranscriptSummary() {
    const messages = await this.readAgentTranscript(1000);
    this.appendToolTrace('transcript.inspect', 'Read persistent Ghostty agent transcript metadata.', {
      path: path.relative(APP_ROOT, this.agentTranscriptPath),
      messages: messages.length,
    });
    return [
      `Transcript: ${path.relative(APP_ROOT, this.agentTranscriptPath)}`,
      `Persisted messages visible to this session: ${messages.length}. New messages this run: ${this.agentPersistedCount}.`,
      this.agentTranscriptLastError ? `Last persistence error: ${this.agentTranscriptLastError}` : 'Last persistence error: none.',
      'Restore recent messages with /restore or /restore 40.',
    ].join('\n');
  }

  async restoreAgentTranscript(limit = 30) {
    const safeLimit = Math.min(80, Math.max(1, Number(limit) || 30));
    const messages = await this.readAgentTranscript(safeLimit);
    if (messages.length === 0) {
      this.appendToolTrace('transcript.restore', 'No persisted messages were available to restore.', {
        path: path.relative(APP_ROOT, this.agentTranscriptPath),
      });
      return 'No persisted transcript messages found.';
    }
    this.agentMessages = [
      {
        role: 'system',
        text: `Restored ${messages.length} persisted transcript messages from ${path.relative(APP_ROOT, this.agentTranscriptPath)}.`,
        createdAt: nowIso(),
      },
      ...messages,
    ];
    this.appendToolTrace('transcript.restore', 'Loaded persisted REPL messages into the visible conversation.', {
      messages: messages.length,
    });
    return `Restored ${messages.length} transcript message${messages.length === 1 ? '' : 's'}.`;
  }

  clearAgentTranscriptFile() {
    try {
      mkdirSync(path.dirname(this.agentTranscriptPath), { recursive: true });
      writeFileSync(this.agentTranscriptPath, '');
      this.agentPersistedCount = 0;
      this.agentTranscriptLastError = '';
      return `Persistent transcript reset at ${path.relative(APP_ROOT, this.agentTranscriptPath)}. This confirmation will be stored as the first new entry.`;
    } catch (error) {
      this.agentTranscriptLastError = error instanceof Error ? error.message : 'Could not clear transcript';
      return `Could not clear transcript: ${this.agentTranscriptLastError}`;
    }
  }

  async submitAgentInput() {
    const input = this.agentInput.trim();
    if (!input) return;
    this.appendAgentMessage('user', input);
    this.agentHistory.push(input);
    this.agentHistory = this.agentHistory.slice(-50);
    this.agentHistoryIndex = null;
    this.agentInput = '';
    this.resetAgentCompletion();
    this.agentBusy = true;
    this.loading = true;
    this.render();
    try {
      const response = await this.runAgentCommand(input);
      if (response) this.appendAgentMessage('agent', response);
      this.error = '';
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Agent command failed';
      this.error = message;
      this.appendAgentMessage('agent', `Command failed: ${message}`);
    } finally {
      this.agentBusy = false;
      this.loading = false;
      this.clampSelection();
      this.render();
    }
  }

  async handleSlashCommand(intent) {
    switch (intent.type) {
      case 'help':
        return [
          'Agent commands:',
          'search rtx, find warehouse sensors, recommend compute',
          'add selected, add rtx qty 2, save selected, unsave rtx, compare top 3',
          'bundles, add bundle warehouse ops, add bundle selected',
          'promotions, apply promo GHOSTTY10, remove coupon',
          'price alerts, watch price selected below 1500, clear price alert selected',
          'reviews selected, review selected stars 5 accurate listing',
          'cart, orders, returns, request return selected defective, seller queue, audit events',
          'track orders, track selected order, where is my order',
          'support cases, open support selected delayed, contact support about selected',
          'payments, payment ledger, refund readiness',
          'inventory, restock selected qty 5, reduce stock SS-SKU qty 2',
          'confirm seller order, ship seller order',
          'open catalog, open insights, open cart, open saved, open seller, checkout demo',
          '/claude why should I buy the edge node?, /claude status, /claude on, /claude off',
          '/suggest, /history, /context, /transcript, /restore',
        ].join('\n');
      case 'clear':
        this.agentMessages = [];
        return 'Transcript cleared. Marketplace state is unchanged.';
      case 'suggest': {
        const suggestions = this.agentSuggestions(10);
        return suggestions.length
          ? `Suggestions:\n${suggestions.map((item, index) => `${index + 1}. ${item}`).join('\n')}`
          : 'No suggestions are available.';
      }
      case 'history':
        return this.agentHistory.length
          ? `Recent commands:\n${this.agentHistory.slice(-12).map((item, index) => `${index + 1}. ${item}`).join('\n')}`
          : 'No command history yet.';
      case 'context':
        this.appendToolTrace('context.snapshot', 'Compiled the live product, cart, order, seller, and Claude bridge state.');
        return this.agentContextSummary();
      case 'transcript':
        return this.agentTranscriptSummary();
      case 'transcript-clear':
        return this.clearAgentTranscriptFile();
      case 'restore':
        return this.restoreAgentTranscript(intent.limit);
      case 'claude-status':
        this.appendToolTrace('claude.status', 'Inspected Claude CLI bridge configuration.', {
          enabled: this.claudeEnabled,
          command: `${this.claudePath} --cwd ${APP_ROOT} --print`,
        });
        return this.claudeStatus();
      case 'claude-on':
        this.claudeEnabled = true;
        this.message = 'Claude bridge enabled';
        return this.claudeStatus();
      case 'claude-off':
        this.claudeEnabled = false;
        this.message = 'Claude bridge disabled';
        return this.claudeStatus();
      case 'claude-ask':
        return this.askClaude(intent.text);
      default:
        return undefined;
    }
  }

  async runAgentCommand(input) {
    const lower = input.toLowerCase().trim();

    const slashIntent = classifySlashCommand(input);
    if (slashIntent) {
      const handled = await this.handleSlashCommand(slashIntent);
      if (handled !== undefined) return handled;
    }
    if (/^(?:ask\s+)?claude[:,\s]/.test(lower)) {
      return this.askClaude(input.replace(/^(?:ask\s+)?claude[:,\s]+/i, '').trim() || input);
    }

    const destination = this.agentDestination(lower);
    if (destination) {
      this.message = `Agent opened ${destination}`;
      this.switchScreen(destination);
      return `Opened ${destination}. Press g to return to the agent REPL.`;
    }

    const gotoToken = classifyProductGoto(lower);
    if (gotoToken) {
      const product = this.marketplaceProducts().find(
        (p) => p.sku.toUpperCase() === gotoToken,
      );
      if (product) {
        this.detailProduct = product;
        this.recordRecentlyViewed(product.sku);
        this.appendToolTrace('product.goto', 'Opened product detail directly via SKU.', { sku: product.sku });
        this.switchScreen('product');
        return `Opened ${product.shortTitle || product.title} (${product.sku}).`;
      }
      // Token looked like a SKU but didn't match anything — fall through to
      // search so users still get something useful.
      return `No product matches SKU "${gotoToken}". Try /search ${gotoToken.toLowerCase()} or open catalog.`;
    }

    if (/\b(status|summary|dashboard|state)\b/.test(lower)) {
      this.appendToolTrace('context.snapshot', 'Compiled marketplace status from embedded iCommerce state.', {
        listings: this.products.length,
        cartItems: this.cart?.itemCount || 0,
        orders: this.orders.length,
      });
      return this.agentMarketplaceSummary();
    }

    if (/\b(cart|basket)\b/.test(lower) && !/\b(add|buy|purchase)\b/.test(lower)) {
      this.appendToolTrace('cart.inspect', 'Inspected the active buyer cart.', {
        items: this.cart?.itemCount || 0,
        total: this.cart ? money(this.cart.grandTotal, this.cart.currency) : money(0),
      });
      return this.agentCartSummary();
    }

    if (/\b(?:payment|payments|ledger|capture|captures|refund readiness|refund exposure|refunds)\b/.test(lower) && !/\b(request|create|start|open|file)\s+(?:a\s+)?return\b/.test(lower)) {
      this.appendToolTrace('payments.inspect', 'Inspected simulated USDC payment authorizations, captures, returns, and refund exposure.', {
        payments: this.paymentLedger().length,
        returns: this.returns.length,
      });
      return this.agentPaymentsSummary();
    }

    const promotionAction = classifyPromotionIntent(lower);
    if (promotionAction === 'apply') {
      const couponCode = extractCouponCode(input);
      if (!couponCode) return 'Add a coupon code, for example: apply promo GHOSTTY10.';
      if (!this.cart || this.cart.items.length === 0) return 'Cart is empty. Add a product before applying a coupon.';
      const promotion = await this.applyCouponCode(couponCode, 'agent');
      this.appendToolTrace('promotions.apply', 'Applied a native embedded iCommerce coupon to the active cart.', {
        coupon: couponCode,
        discount: money(this.cart?.discountAmount || 0, this.cart?.currency),
        total: money(this.cart?.grandTotal || 0, this.cart?.currency),
      });
      return `Applied ${couponCode}${promotion ? ` (${promotionValueLabel(promotion)})` : ''}. Cart discount is ${money(this.cart?.discountAmount || 0, this.cart?.currency)} and total is ${money(this.cart?.grandTotal || 0, this.cart?.currency)}.`;
    }

    if (promotionAction === 'remove') {
      if (!this.cart || this.cart.items.length === 0) return 'Cart is empty. There is no coupon to remove.';
      if (!this.cart.couponCode && Number(this.cart.discountAmount || 0) <= 0) return 'No coupon is currently applied to the cart.';
      const couponCode = await this.removeCouponCode('agent');
      this.appendToolTrace('promotions.remove', 'Removed the active coupon from the embedded cart.', {
        coupon: couponCode,
        total: money(this.cart?.grandTotal || 0, this.cart?.currency),
      });
      return `Removed ${couponCode}. Cart total is ${money(this.cart?.grandTotal || 0, this.cart?.currency)}.`;
    }

    if (promotionAction === 'list') {
      this.appendToolTrace('promotions.inspect', 'Inspected active native embedded iCommerce promotions and cart discount state.', {
        promotions: this.promotions.length,
        cartCoupon: this.cart?.couponCode || 'none',
      });
      return this.agentPromotionsSummary();
    }

    const bundleAction = classifyBundleIntent(lower);
    if (bundleAction === 'add') {
      const bundle = this.resolveBundle(input);
      if (!bundle) return 'I could not resolve a bundle. Try "bundles" or "add bundle warehouse ops".';
      const result = await this.addBundleToCart(bundle, 'agent');
      this.appendToolTrace('bundles.add', 'Added a curated marketplace bundle to the embedded cart.', {
        bundle: bundle.id,
        items: result.products.map((product) => product.sku),
        coupon: result.promoApplied || result.promoSkipped || 'none',
        total: this.cart ? money(this.cart.grandTotal, this.cart.currency) : null,
      });
      return [
        `Added ${bundle.title}: ${result.products.map((product) => product.shortTitle || product.title).join(', ')}.`,
        result.promoApplied
          ? `Applied bundle coupon ${result.promoApplied}. Cart total is ${money(this.cart?.grandTotal || 0, this.cart?.currency)}.`
          : result.promoSkipped
            ? `Bundle coupon ${result.promoSkipped} was not applied because ${result.promoSkippedReason}.`
            : `Cart total is ${money(this.cart?.grandTotal || 0, this.cart?.currency)}.`,
      ].join('\n');
    }

    if (bundleAction === 'list') {
      this.appendToolTrace('bundles.inspect', 'Inspected curated bundles and frequently bought together kits.', {
        bundles: this.bundleEntries().length,
        cartItems: this.cart?.itemCount || 0,
      });
      return this.agentBundlesSummary();
    }

    const trackingAction = classifyTrackingIntent(lower);
    if (trackingAction) {
      const order = trackingAction === 'all' ? null : this.resolveAgentOrder(input);
      this.appendToolTrace('tracking.inspect', 'Synthesized shipment tracking events, carrier state, and ETA from order fulfillment context.', {
        orders: this.orders.length,
        order: order?.orderNumber || 'all',
      });
      return this.agentTrackingSummary(order);
    }

    const supportAction = classifySupportIntent(lower);
    if (supportAction === 'create') {
      return this.agentCreateSupportCase(input);
    }
    if (supportAction) {
      const order = supportAction === 'list-order' ? this.resolveAgentOrder(input) : null;
      const product = supportAction === 'list-product' ? this.resolveAgentProduct(input) : null;
      this.appendToolTrace('support.inspect', 'Inspected local Ghostty marketplace support cases and concierge queue.', {
        cases: this.supportCases.length,
        open: this.openSupportCases().length,
        context: order?.orderNumber || product?.sku || 'all',
      });
      return this.agentSupportSummary(order, product);
    }

    const priceTarget = extractPriceTarget(input);
    const priceAlertAction = classifyPriceAlertIntent(lower, priceTarget);
    if (priceAlertAction === 'clear') {
      const product = this.resolveAgentProduct(input);
      if (!product) return 'I could not resolve a product for the price alert. Try "clear price alert selected" or include a SKU.';
      const removed = await this.clearPriceAlert(product);
      this.appendToolTrace('price_alerts.clear', removed ? 'Cleared a local price alert.' : 'No local price alert existed for the resolved product.', {
        sku: product.sku,
        removed,
      });
      return removed
        ? `Cleared price alert for ${product.shortTitle || product.title}.`
        : `${product.shortTitle || product.title} did not have an active price alert.`;
    }

    if (priceAlertAction === 'set') {
      const product = this.resolveAgentProduct(input);
      if (!product) return 'I could not resolve a product for the price alert. Try "watch price selected below 1500" or include a SKU.';
      if (!priceTarget) {
        return `Add a target price, for example: watch price selected below ${Math.max(1, Math.floor(Number(product.price || 0) * 0.92))}.`;
      }
      const alert = await this.setPriceAlert(product, priceTarget, 'agent');
      const status = Number(product.price || 0) <= alert.targetPrice ? 'target is already hit' : `${money(Number(product.price || 0) - alert.targetPrice, alert.currency)} above target`;
      this.appendToolTrace('price_alerts.write', 'Persisted a local price alert and refreshed audit events.', {
        sku: product.sku,
        target: money(alert.targetPrice, alert.currency),
        current: money(product.price, product.currency),
      });
      return `Watching ${product.shortTitle || product.title} below ${money(alert.targetPrice, alert.currency)}. Current price is ${money(product.price, product.currency)}; ${status}.`;
    }

    if (priceAlertAction === 'list') {
      this.appendToolTrace('price_alerts.inspect', 'Inspected local deal-watch targets against current catalog prices.', {
        alerts: this.priceAlerts.length,
        triggered: this.triggeredPriceAlerts().length,
      });
      return this.agentPriceAlertsSummary();
    }

    const inventoryDelta = extractInventoryDelta(input);
    const inventoryAction = classifyInventoryIntent(lower, inventoryDelta);
    if (inventoryAction === 'adjust') {
      return this.agentAdjustInventory(input, inventoryDelta);
    }
    if (inventoryAction === 'list') {
      this.appendToolTrace('inventory.inspect', 'Inspected marketplace inventory health and low-stock listings.', {
        listings: this.inventoryProducts().length,
        lowStock: this.lowStockProducts().length,
      });
      return this.agentInventorySummary();
    }

    const returnsAction = classifyReturnsIntent(lower);
    if (returnsAction === 'list') {
      this.appendToolTrace('returns.inspect', 'Inspected buyer return cases attached to marketplace orders.', {
        returns: this.returns.length,
      });
      return this.agentReturnsSummary();
    }
    if (returnsAction === 'create') {
      return this.agentCreateReturn(input);
    }

    const fulfillmentAction = this.agentFulfillmentAction(lower);
    if (fulfillmentAction) {
      return this.agentFulfillSellerOrder(fulfillmentAction, input);
    }

    if (/\b(order|orders|purchases)\b/.test(lower) && !/\bcheckout|place\b/.test(lower)) {
      this.appendToolTrace('orders.inspect', 'Inspected recent buyer orders.', {
        orders: this.orders.length,
      });
      return this.agentOrdersSummary();
    }

    if (/\b(seller|fulfillment|queue)\b/.test(lower)) {
      this.appendToolTrace('seller.queue.inspect', 'Inspected seller fulfillment queue.', {
        orders: this.sellerOrders.length,
      });
      return this.agentSellerSummary();
    }

    if (/\b(audit|event|events|ves)\b/.test(lower)) {
      this.appendToolTrace('events.inspect', 'Inspected audit and VES event stream.', {
        events: this.events.length,
      });
      return this.agentEventsSummary();
    }

    if (/\b(insights|analytics|pulse|deal radar|deals|low stock|inventory risk)\b/.test(lower)) {
      this.appendToolTrace('insights.compute', 'Computed marketplace pulse, deal radar, inventory risk, fulfillment, and audit signals.', {
        listings: this.marketplaceProducts().length,
        lowStock: this.lowStockProducts().length,
        deals: this.dealRadarProducts().length,
      });
      return this.agentInsightsSummary();
    }

    if (/^(?:reviews|show reviews?|customer reviews?|buyer trust)\b/.test(lower) || /\b(review signal|buyer trust)\b/.test(lower)) {
      const product = this.resolveAgentProduct(input);
      if (!product) return 'I could not resolve a product for reviews. Try "reviews selected" or "reviews rtx".';
      this.appendToolTrace('reviews.inspect', 'Loaded review summary and local Ghostty TUI review entries.', {
        sku: product.sku,
        localReviews: this.productReviews.get(product.sku)?.length || 0,
      });
      return this.agentReviewSummary(product);
    }

    if (/^(?:rate|write review)\b/.test(lower) || (/^review\b/.test(lower) && extractReviewRating(input))) {
      const product = this.resolveAgentProduct(input);
      if (!product) return 'I could not resolve a product to review. Try "review selected stars 5 excellent packaging".';
      const rating = extractReviewRating(input);
      if (!rating) return 'Add a rating to write a review, for example: review selected stars 5 excellent packaging.';
      const body = input
        .replace(/\b(?:rate|write review|review|selected|current|this|that|stars?|rating|for)\b/gi, ' ')
        .replace(/\b[1-5]\s*(?:stars?|\/5)?\b/gi, ' ')
        .replace(product.sku, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      await this.addProductReview(product, {
        rating,
        title: rating >= 4 ? 'Recommended from Ghostty' : 'Needs review from Ghostty',
        body: body || 'Reviewed from the Ghostty marketplace agent.',
      });
      this.appendToolTrace('reviews.write', 'Persisted a local buyer review and refreshed marketplace audit state.', {
        sku: product.sku,
        rating,
      });
      return `Added a ${rating}/5 review for ${product.shortTitle || product.title}.`;
    }

    if (/\b(checkout|place order|complete order)\b/.test(lower)) {
      if (!/\b(demo|simulated|simulate|test)\b/.test(lower)) {
        return 'Checkout is available as a simulated local flow. Run "checkout demo" when you want the agent to place the current cart as a test order.';
      }
      return this.agentCheckoutDemo();
    }

    if (/\b(recommend|suggest|best|top)\b/.test(lower) && !/\b(compare)\b/.test(lower)) {
      const topMatch = lower.match(/\btop\s+(\d+)\b/);
      const count = Math.min(6, Math.max(1, Number(topMatch?.[1] || 5)));
      const term = topMatch ? extractAgentTerm(input).replace(new RegExp(`\\b${topMatch[1]}\\b`), '').trim() : extractAgentTerm(input);
      if (term) {
        this.query = term;
        this.selected = 0;
        await Promise.all([this.fetchCatalog(), this.fetchSaved()]);
      }
      const products = this.recommendAgentProducts(term, count);
      await this.recordAgentEvent('agent.recommend', 'catalog', term || 'current-catalog', `Agent recommended ${products.length} listings.`, {
        query: term || null,
        count: products.length,
      });
      this.appendToolTrace('recommend.rank', 'Ranked listings by text match, rating, stock, verification, and deal price.', {
        query: term || 'current catalog',
        results: products.length,
        skus: products.map((product) => product.sku),
      });
      return products.length
        ? `Recommended ${products.length} listing${products.length === 1 ? '' : 's'}${term ? ` for "${term}"` : ''}:\n${this.agentProductList(products)}`
        : 'I could not find products to recommend under the current filters.';
    }

    if (/\b(compare)\b/.test(lower) && !isQuestionLike(input)) {
      const topMatch = lower.match(/\btop\s+(\d+)\b/);
      if (topMatch || /\b(best|recommend)\b/.test(lower)) {
        const count = Math.min(3, Math.max(1, Number(topMatch?.[1] || 3)));
        const term = topMatch ? extractAgentTerm(input).replace(new RegExp(`\\b${topMatch[1]}\\b`), '').trim() : extractAgentTerm(input);
        const products = this.recommendAgentProducts(term, count);
        if (products.length === 0) return 'I could not find products to compare.';
        this.compareSkus = new Set(products.map((product) => product.sku));
        await this.recordAgentEvent(
          'agent.compare',
          'listing',
          products.map((product) => product.sku).join(','),
          `Agent compared ${products.length} listings.`,
          { skus: products.map((product) => product.sku) },
        );
        this.appendToolTrace('compare.update', 'Replaced the compare tray with ranked products.', {
          skus: products.map((product) => product.sku),
        });
        return `Compare tray updated:\n${this.agentProductList(products)}`;
      }
      const product = this.resolveAgentProduct(input);
      if (!product) return 'I could not resolve a product to compare. Try "compare selected" or "compare rtx".';
      this.addCompareProduct(product);
      await this.recordAgentEvent('agent.compare', 'listing', product.sku, `Agent added ${product.sku} to compare.`, {
        sku: product.sku,
      });
      this.appendToolTrace('compare.update', 'Added a product to the compare tray.', {
        sku: product.sku,
        compareCount: this.compareSkus.size,
      });
      return `Added to compare: ${formatProductSummary(product)}`;
    }

    if (/^(?:unsave|remove saved|unwatch)\b/.test(lower) && !isQuestionLike(input)) {
      const product = this.resolveAgentProduct(input);
      if (!product) return 'I could not resolve a saved product to remove.';
      await this.setAgentSaved(product, false);
      return `Removed from saved items: ${formatProductSummary(product)}`;
    }

    if (/^(?:save|watch|bookmark)\b/.test(lower) && !isQuestionLike(input)) {
      const product = this.resolveAgentProduct(input);
      if (!product) return 'I could not resolve a product to save.';
      await this.setAgentSaved(product, true);
      return `Saved for later: ${formatProductSummary(product)}`;
    }

    if (/^(?:add|buy|purchase)\b/.test(lower) && !isQuestionLike(input)) {
      const product = this.resolveAgentProduct(input);
      if (!product) return 'I could not resolve a product to add. Try "add selected" or "add rtx qty 2".';
      const quantity = extractQuantity(input);
      await this.agentAddToCart(product, quantity);
      return `Added ${quantity} x ${product.shortTitle || product.title} to cart. Cart total is ${this.cart ? money(this.cart.grandTotal, this.cart.currency) : money(product.price * quantity)}.`;
    }

    if (/\b(search|find|look for|query)\b/.test(lower)) {
      const term = extractAgentTerm(input) || input;
      this.query = term;
      this.selected = 0;
      await Promise.all([this.fetchCatalog(), this.fetchSaved()]);
      await this.recordAgentEvent('agent.search', 'catalog', term, `Agent searched marketplace catalog for "${term}".`, {
        query: term,
      });
      const matches = this.recommendAgentProducts(term, 5);
      this.appendToolTrace('catalog.search', 'Searched catalog and refreshed saved item state.', {
        query: term,
        results: matches.length,
      });
      return matches.length
        ? `Searched for "${term}". Best matches:\n${this.agentProductList(matches)}`
        : `Searched for "${term}", but no matching listings are available in the current department filter.`;
    }

    if (this.shouldRouteToClaude(input)) {
      return this.askClaude(input);
    }

    if (extractAgentTerm(input)) {
      const term = extractAgentTerm(input);
      this.query = term;
      this.selected = 0;
      await Promise.all([this.fetchCatalog(), this.fetchSaved()]);
      const matches = this.recommendAgentProducts(term, 5);
      this.appendToolTrace('catalog.search', 'Resolved a bare product query against the catalog.', {
        query: term,
        results: matches.length,
      });
      return matches.length
        ? `Searched for "${term}". Best matches:\n${this.agentProductList(matches)}`
        : this.claudeEnabled
          ? await this.askClaude(input)
          : `I could not match "${term}" to current listings. Type help for commands.`;
    }

    return this.claudeEnabled
      ? this.askClaude(input)
      : 'I can search, recommend, save, compare, add to cart, inspect orders, and run a simulated checkout. Type help for examples.';
  }

  agentDestination(lower) {
    return agentDestination(lower);
  }

  shouldRouteToClaude(input) {
    return shouldRouteToClaude(input, this.claudeEnabled);
  }

  agentSuggestions(limit = 8, input = this.agentInput) {
    const normalized = stripAnsi(input || '').trim().toLowerCase();
    const selected = this.agentContextProduct || this.currentMarketplaceProduct() || this.products[this.selected] || null;
    const topProduct = this.products[0] || null;
    const product = selected || topProduct;
    const sellerOrder = this.sellerOrders.find((order) => !['cancelled', 'delivered'].includes(order.status)) || this.sellerOrders[0];
    const dynamic = [
      'marketplace status',
      'recommend compute',
      'search rtx',
      'search sensors',
      'compare top 3',
      'bundles',
      'add bundle warehouse ops',
      'promotions',
      'apply promo GHOSTTY10',
      'price alerts',
      'reviews selected',
      'review selected stars 5 accurate listing',
      'cart',
      'orders',
      'payments',
      'payment ledger',
      'refund readiness',
      'track orders',
      'support cases',
      'open support selected delayed',
      'returns',
      'request return selected defective',
      'inventory',
      'restock selected qty 5',
      'reduce stock selected qty 1',
      'seller queue',
      'audit events',
      'marketplace insights',
      'deal radar',
      '/context',
      '/history',
      '/suggest',
      '/transcript',
      '/restore 30',
      '/claude status',
      '/claude why should I buy the edge node?',
    ];

    if (product) {
      dynamic.unshift(
        `add ${product.sku} qty 1`,
        `save ${product.sku}`,
        `compare ${product.sku}`,
        `add bundle selected`,
        `watch price selected below ${Math.max(1, Math.floor(Number(product.price || 0) * 0.92))}`,
        `contact support about ${product.sku}`,
        `/claude should I buy ${product.shortTitle || product.title}?`,
      );
    } else {
      dynamic.unshift('add selected', 'save selected');
    }
    // Recently-viewed SKUs as one-shot palette completions
    for (const recentSku of this.recentlyViewedSkus.slice(0, 4)) {
      dynamic.unshift(`add ${recentSku} qty 1`);
    }
    if (this.cart?.items?.length) {
      dynamic.unshift('checkout demo', 'cart', `apply promo ${promotionCode(this.promotions[0]) || 'GHOSTTY10'}`);
      if (this.cart.couponCode) dynamic.unshift('remove coupon');
    }
    const order = this.selectedOrder();
    if (order) {
      dynamic.push(`where is my order`);
      dynamic.push(`open support ${order.orderNumber || order.id} delayed`);
    }
    if (sellerOrder) {
      dynamic.push(`confirm seller order ${sellerOrder.orderNumber || sellerOrder.id}`);
      dynamic.push(`ship seller order ${sellerOrder.orderNumber || sellerOrder.id}`);
      dynamic.push(`deliver seller order ${sellerOrder.orderNumber || sellerOrder.id}`);
    }
    if (this.claudeLastError) {
      dynamic.unshift('/claude status');
    }

    const seen = new Set();
    const candidates = dynamic.filter((item) => {
      const key = item.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const scored = candidates
      .map((item, index) => {
        const key = item.toLowerCase();
        let score = 0;
        if (!normalized) score = 100 - index;
        else if (key === normalized) score = 500;
        else if (key.startsWith(normalized)) score = 300 - index;
        else if (key.includes(normalized)) score = 200 - index;
        else {
          const tokens = normalized.split(/\s+/).filter(Boolean);
          score = tokens.reduce((sum, token) => sum + (key.includes(token) ? 30 : 0), 0) - index;
        }
        return { item, score };
      })
      .filter((entry) => !normalized || entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((entry) => entry.item);
    return scored;
  }

  agentContextSummary() {
    const product = this.agentContextProduct || this.currentMarketplaceProduct() || this.products[this.selected] || null;
    const context = [
      `Screen: ${this.screen}. Previous screen: ${this.previousScreen}.`,
      `Catalog: ${this.products.length} visible products, filter "${this.query || 'none'}", department ${categoryLabel(this.category)}, sort ${sortLabel(this.sort)}.`,
      `Saved: ${this.savedSkus.size}. Compare: ${this.compareSkus.size}/3. Price alerts: ${this.priceAlerts.length} active, ${this.triggeredPriceAlerts().length} target hits. Cart: ${this.cart?.itemCount || 0} items.`,
      `Promotions: ${this.promotions.length} active. Cart coupon: ${this.cart?.couponCode || 'none'}.`,
      `Orders: ${this.orders.length}. Payments: ${this.paymentLedger().length}. Returns: ${this.returns.length}. Support cases: ${this.supportCases.length} (${this.openSupportCases().length} open). Seller queue: ${this.sellerOrders.length}. Events: ${this.events.length}.`,
      `Claude: ${this.claudeEnabled ? 'enabled' : 'disabled'}${this.claudeLastError ? `, last error ${this.claudeLastError}` : ''}.`,
    ];
    if (product) {
      context.push(`Current product: ${formatProductSummary(product)} from ${product.seller}.`);
    }
    return context.join('\n');
  }

  claudeStatus() {
    return [
      `Claude bridge: ${this.claudeEnabled ? 'enabled' : 'disabled'}.`,
      `Command: ${this.claudePath} --cwd ${APP_ROOT} --print`,
      `Timeout: ${this.claudeTimeoutMs}ms.`,
      this.claudeLastError ? `Last error: ${this.claudeLastError}` : 'Last error: none.',
    ].join('\n');
  }

  async askClaude(input) {
    if (!this.claudeEnabled) {
      return 'Claude bridge is disabled. Run /claude on to enable it.';
    }

    this.appendToolTrace('claude.print', 'Sent live marketplace context and recent REPL transcript to Claude CLI.', {
      command: `${this.claudePath} --cwd ${APP_ROOT} --print`,
      timeoutMs: this.claudeTimeoutMs,
    });
    const prompt = this.claudePrompt(input);
    try {
      const output = await this.runClaudePrint(prompt);
      this.claudeLastError = '';
      await this.recordAgentEvent('agent.claude.chat', 'agent', 'claude', 'Marketplace REPL exchanged a message with Claude.', {
        prompt: input.slice(0, 500),
      });
      return output ? `Claude:\n${output}` : 'Claude returned an empty response.';
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Claude bridge failed';
      this.claudeLastError = message;
      this.appendToolTrace('claude.error', 'Claude CLI bridge failed.', {
        error: message,
      });
      return [
        `Claude bridge failed: ${message}`,
        'Local marketplace commands are still available. Try /claude status, or use search/recommend/cart commands while Claude is unavailable.',
      ].join('\n');
    }
  }

  claudePrompt(input) {
    const products = this.agentProducts()
      .slice(0, 12)
      .map((product) => `- ${formatProductSummary(product)} | seller ${product.seller} | ${product.categoryName} | ${product.badges?.join(', ') || 'no badges'}`)
      .join('\n');
    const cart = this.cart?.items?.length
      ? this.cart.items.map((item) => `- ${item.quantity} x ${item.name} (${item.sku}) = ${money(item.total, this.cart.currency)}`).join('\n')
      : '- empty';
    const orders = this.orders
      .slice(0, 5)
      .map((order) => `- ${order.orderNumber}: ${order.status}, ${order.paymentStatus}, ${money(order.totalAmount, order.currency)}`)
      .join('\n') || '- none';
    const sellerQueue = this.sellerOrders
      .slice(0, 5)
      .map((order) => `- ${order.orderNumber}: ${order.status}, ${order.items.length} seller items`)
      .join('\n') || '- none';
    const returns = this.returns
      .slice(0, 5)
      .map((entry) => `- ${entry.id}: ${entry.status}, ${returnReasonLabel(entry.reason)}, order ${entry.orderId}`)
      .join('\n') || '- none';
    const support = this.supportQueue(5)
      .map((entry) => `- ${entry.id}: ${entry.status}, ${entry.priority}, ${supportTopicLabel(entry.topic)}, ${entry.orderNumber || entry.sku || 'marketplace'} | ${entry.subject}`)
      .join('\n') || '- none';
    const payments = this.paymentLedger()
      .slice(0, 5)
      .map((entry) => `- ${entry.id}: ${entry.status}, ${money(entry.amount, entry.currency)}, ${entry.orderNumber}`)
      .join('\n') || '- none';
    const priceAlerts = this.priceAlertEntries()
      .slice(0, 5)
      .map((entry) => {
        const title = entry.product?.shortTitle || entry.product?.title || entry.title || entry.sku;
        const current = Number.isFinite(entry.currentPrice) ? money(entry.currentPrice, entry.currency) : 'unknown';
        return `- ${entry.sku}: ${title}, current ${current}, target ${money(entry.targetPrice, entry.currency)}, ${entry.triggered ? 'target hit' : 'watching'}`;
      })
      .join('\n') || '- none';
    const promotions = this.promotions
      .slice(0, 6)
      .map((promotion) => `- ${promotionCode(promotion)}: ${promotionValueLabel(promotion)} | ${promotion.description || promotion.name}`)
      .join('\n') || '- none';
    const compare = this.products
      .filter((product) => this.compareSkus.has(product.sku))
      .map((product) => `- ${formatProductSummary(product)}`)
      .join('\n') || '- empty';
    const bundles = this.bundleEntries(4)
      .map((bundle) => `- ${bundle.id}: ${bundle.title}, ${money(bundle.subtotal)}, ${bundle.promoCode ? `coupon ${bundle.promoCode}` : 'no coupon'}, ${bundle.products.map((product) => product.sku).join(', ')}`)
      .join('\n') || '- none';
    const saved = this.agentProducts()
      .filter((product) => this.savedSkus.has(product.sku))
      .map((product) => `- ${formatProductSummary(product)}`)
      .join('\n') || '- empty';
    const transcript = this.agentMessages
      .slice(-8)
      .map((message) => `${message.role}: ${stripAnsi(message.text).slice(0, 1000)}`)
      .join('\n');

    return [
      'You are Claude, connected to a Ghostty terminal marketplace REPL for StateSet iCommerce.',
      'Respond conversationally but concisely. Keep the response under 12 lines unless the user explicitly asks for detail.',
      'You are receiving a live snapshot of the marketplace. Do not claim you executed actions yourself.',
      'If the user asks to mutate marketplace state, recommend the exact local REPL command to run, such as "add selected", "save selected", "compare top 3", "checkout demo", or "ship seller order".',
      'Do not run shell commands, edit files, browse, or use external tools. Answer from the provided context.',
      '',
      'Current marketplace state:',
      `Mode: ${this.embedded ? 'embedded StateSet iCommerce' : 'HTTP API'}`,
      `Catalog filter: ${this.query || 'none'} | Department: ${categoryLabel(this.category)} | Sort: ${sortLabel(this.sort)}`,
      `Counts: ${this.products.length} visible products, ${this.inventoryProducts().length} inventory SKUs, ${this.savedSkus.size} saved, ${this.compareSkus.size}/3 compare, ${this.bundleEntries().length} bundles, ${this.promotions.length} promotions, ${this.priceAlerts.length} price alerts, ${this.triggeredPriceAlerts().length} target hits, ${this.cart?.itemCount || 0} cart items, ${this.orders.length} orders, ${this.paymentLedger().length} payments, ${this.returns.length} returns, ${this.supportCases.length} support cases, ${this.sellerOrders.length} seller orders, ${this.events.length} events`,
      '',
      'Visible products:',
      products || '- none',
      '',
      'Saved products:',
      saved,
      '',
      'Compare tray:',
      compare,
      '',
      'Cart:',
      cart,
      '',
      'Active promotions:',
      promotions,
      '',
      'Curated bundles:',
      bundles,
      '',
      'Buyer orders:',
      orders,
      '',
      'Payment ledger:',
      payments,
      '',
      'Price alerts:',
      priceAlerts,
      '',
      'Return cases:',
      returns,
      '',
      'Support cases:',
      support,
      '',
      'Seller queue:',
      sellerQueue,
      '',
      'Available local REPL commands:',
      'help, search <term>, recommend <term>, add selected, add <term> qty 2, save selected, unsave <term>, compare top 3, bundles, add bundle warehouse ops, promotions, apply promo GHOSTTY10, remove coupon, price alerts, watch price selected below 1500, clear price alert selected, cart, orders, track orders, support cases, open support selected delayed, returns, request return selected defective, inventory, restock selected qty 5, seller queue, audit events, checkout demo, confirm seller order, ship seller order, deliver seller order',
      '',
      'Recent REPL transcript:',
      transcript || '- none',
      '',
      `User message: ${input}`,
    ].join('\n');
  }

  runClaudePrint(prompt) {
    return new Promise((resolve, reject) => {
      const child = spawn(this.claudePath, ['--cwd', APP_ROOT, '--print'], {
        cwd: APP_ROOT,
        env: { ...process.env, NO_COLOR: '1' },
        stdio: ['pipe', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';
      let settled = false;
      const maxBytes = 64 * 1024;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill('SIGTERM');
        reject(new Error(`Claude timed out after ${this.claudeTimeoutMs}ms`));
      }, this.claudeTimeoutMs);

      child.stdout.on('data', (chunk) => {
        stdout = `${stdout}${chunk.toString('utf8')}`.slice(-maxBytes);
      });
      child.stderr.on('data', (chunk) => {
        stderr = `${stderr}${chunk.toString('utf8')}`.slice(-maxBytes);
      });
      child.on('error', (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const output = cleanClaudeOutput(stdout);
        const errorOutput = cleanClaudeOutput(stderr);
        const combined = `${output}\n${errorOutput}`;
        if (/invalid api key|please run \/login|not logged in|login required|authentication/i.test(combined)) {
          reject(new Error('Claude CLI is not authenticated. Run `claude /login` or fix the Claude API key, then try /claude again.'));
          return;
        }
        if (code === 0) {
          resolve(output);
        } else {
          reject(new Error(errorOutput || output || `Claude exited with code ${code}`));
        }
      });

      child.stdin.end(prompt);
    });
  }

  agentFulfillmentAction(lower) {
    return agentFulfillmentAction(lower);
  }

  agentProducts() {
    const bySku = new Map();
    for (const product of [...this.products, ...this.savedProducts]) {
      if (product?.sku && !bySku.has(product.sku)) bySku.set(product.sku, product);
    }
    return Array.from(bySku.values());
  }

  marketplaceProducts() {
    const bySku = new Map();
    for (const product of [...this.allProducts, ...this.products, ...this.savedProducts]) {
      if (product?.sku && !bySku.has(product.sku)) bySku.set(product.sku, product);
    }
    return Array.from(bySku.values());
  }

  inventoryProducts() {
    return this.marketplaceProducts().sort((a, b) => {
      const sellerA = a.seller === 'Ghostty Seller' ? 0 : 1;
      const sellerB = b.seller === 'Ghostty Seller' ? 0 : 1;
      return sellerA - sellerB || Number(a.stock || 0) - Number(b.stock || 0) || a.sku.localeCompare(b.sku);
    });
  }

  paymentLedger() {
    const orderById = new Map(this.orders.map((order) => [order.id, order]));
    const authorizedOrderIds = new Set(this.paymentAuthorizations.map((authorization) => authorization.orderId).filter(Boolean));
    const rows = this.paymentAuthorizations.map((authorization) => {
      const order = authorization.orderId ? orderById.get(authorization.orderId) : null;
      const returnCount = authorization.orderId
        ? this.returns.filter((entry) => entry.orderId === authorization.orderId).length
        : 0;
      const refundEvents = this.events.filter(
        (event) =>
          String(event.eventType || '').includes('refund') &&
          (event.entityId === authorization.id || event.entityId === authorization.orderId),
      );
      return {
        id: authorization.id,
        source: 'payment store',
        provider: authorization.provider || 'simulated_usdc',
        status: authorization.status || 'authorized',
        amount: Number(authorization.amount || order?.totalAmount || 0),
        currency: authorization.currency || order?.currency || 'USD',
        orderId: authorization.orderId || '',
        orderNumber: order?.orderNumber || authorization.orderId || 'Pending order',
        email: authorization.email || 'buyer@example.com',
        createdAt: authorization.createdAt,
        capturedAt: authorization.capturedAt,
        returnCount,
        refundCount: refundEvents.length,
      };
    });

    for (const order of this.orders) {
      if (authorizedOrderIds.has(order.id)) continue;
      const paid = ['paid', 'captured', 'authorized'].includes(String(order.paymentStatus || '').toLowerCase());
      if (!paid) continue;
      const returnCount = this.returns.filter((entry) => entry.orderId === order.id).length;
      const refundEvents = this.events.filter(
        (event) => String(event.eventType || '').includes('refund') && event.entityId === order.id,
      );
      rows.push({
        id: `embedded-${order.id}`,
        source: 'embedded audit',
        provider: 'simulated_usdc',
        status: order.paymentStatus === 'paid' ? 'captured' : order.paymentStatus,
        amount: Number(order.totalAmount || 0),
        currency: order.currency || 'USD',
        orderId: order.id,
        orderNumber: order.orderNumber,
        email: 'buyer@example.com',
        createdAt: order.createdAt,
        capturedAt: order.updatedAt || order.createdAt,
        returnCount,
        refundCount: refundEvents.length,
      });
    }

    return rows.sort((a, b) => Date.parse(b.capturedAt || b.createdAt || 0) - Date.parse(a.capturedAt || a.createdAt || 0));
  }

  paymentSummary() {
    const ledger = this.paymentLedger();
    const captured = ledger.filter((entry) => ['captured', 'paid'].includes(String(entry.status).toLowerCase()));
    const authorized = ledger.filter((entry) => String(entry.status).toLowerCase() === 'authorized');
    const voided = ledger.filter((entry) => String(entry.status).toLowerCase() === 'voided');
    const capturedTotal = captured.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    const authorizedTotal = authorized.reduce((sum, entry) => sum + Number(entry.amount || 0), 0);
    const refundExposure = this.orders
      .filter((order) => this.returns.some((entry) => entry.orderId === order.id))
      .reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
    return { ledger, captured, authorized, voided, capturedTotal, authorizedTotal, refundExposure };
  }

  promotionByCode(code) {
    const normalized = String(code || '').trim().toUpperCase();
    if (!normalized) return null;
    return this.promotions.find((promotion) => promotionCode(promotion) === normalized || String(promotion.code || '').toUpperCase() === normalized) || null;
  }

  activePromotionLines(limit = 5) {
    return this.promotions.slice(0, limit).map((promotion) => {
      const code = promotionCode(promotion);
      const cap = promotion.maxDiscountAmount ? `, cap ${money(promotion.maxDiscountAmount, promotion.currency)}` : '';
      return `${badge(code, colors.green)} ${promotionValueLabel(promotion)} ${truncate(promotion.name, 26)}${cap}`;
    });
  }

  bundleEntries(limit = defaultBundles.length) {
    const productBySku = new Map(this.marketplaceProducts().map((product) => [product.sku, product]));
    return defaultBundles
      .map((bundle) => {
        const products = bundle.skus.map((sku) => productBySku.get(sku)).filter(Boolean);
        const missingSkus = bundle.skus.filter((sku) => !productBySku.has(sku));
        const subtotal = products.reduce((sum, product) => sum + Number(product.price || 0), 0);
        const stockFloor = products.length ? Math.min(...products.map((product) => Number(product.stock || 0))) : 0;
        const rating = products.length
          ? products.reduce((sum, product) => sum + Number(product.rating || 0), 0) / products.length
          : 0;
        return {
          ...bundle,
          products,
          missingSkus,
          subtotal,
          stockFloor,
          rating,
          ready: products.length === bundle.skus.length && stockFloor > 0,
        };
      })
      .sort((a, b) => Number(b.ready) - Number(a.ready) || b.rating - a.rating || a.subtotal - b.subtotal)
      .slice(0, limit);
  }

  bundlesForProduct(product, limit = 3) {
    if (!product?.sku) return this.bundleEntries(limit);
    return this.bundleEntries()
      .filter((bundle) => bundle.skus.includes(product.sku))
      .slice(0, limit);
  }

  cartBundleRecommendations(limit = 3) {
    const cartSkus = new Set((this.cart?.items || []).map((item) => item.sku));
    if (cartSkus.size === 0) return this.bundleEntries(limit);
    return this.bundleEntries()
      .map((bundle) => ({
        ...bundle,
        overlap: bundle.skus.filter((sku) => cartSkus.has(sku)).length,
        missingProducts: bundle.products.filter((product) => !cartSkus.has(product.sku)),
      }))
      .filter((bundle) => bundle.overlap > 0 && bundle.missingProducts.length > 0)
      .sort((a, b) => b.overlap - a.overlap || a.missingProducts.length - b.missingProducts.length)
      .slice(0, limit);
  }

  bundleLine(bundle, width = 80) {
    const skus = bundle.products.map((product) => product.shortTitle || product.title).join(' + ');
    const promo = bundle.promoCode ? ` ${badge(bundle.promoCode, colors.green)}` : '';
    const state = bundle.ready ? badge('ready', colors.cyan) : badge('partial', colors.yellow);
    return `${state} ${colors.bold}${truncate(bundle.title, 24)}${colors.reset}${promo} ${colors.yellow}${money(bundle.subtotal)}${colors.reset} ${colors.dim}${truncate(skus || bundle.skus.join(' + '), Math.max(20, width - 54))}${colors.reset}`;
  }

  priceAlertForProduct(product) {
    if (!product?.sku) return null;
    return this.priceAlerts.find((alert) => alert.sku === product.sku && alert.active !== false) || null;
  }

  priceAlertStatus(product) {
    const alert = this.priceAlertForProduct(product);
    if (!alert) return null;
    const targetPrice = Number(alert.targetPrice || 0);
    const currentPrice = Number(product?.price ?? alert.lastSeenPrice ?? 0);
    const triggered = Number.isFinite(currentPrice) && Number.isFinite(targetPrice) && currentPrice <= targetPrice;
    return {
      alert,
      targetPrice,
      currentPrice,
      triggered,
      distance: currentPrice - targetPrice,
    };
  }

  priceAlertEntries() {
    const productBySku = new Map(this.marketplaceProducts().map((product) => [product.sku, product]));
    return this.priceAlerts
      .map((alert) => {
        const product = productBySku.get(alert.sku) || null;
        const currentPrice = Number(product?.price ?? alert.lastSeenPrice ?? 0);
        const targetPrice = Number(alert.targetPrice || 0);
        const triggered = Boolean(product && Number.isFinite(currentPrice) && Number.isFinite(targetPrice) && currentPrice <= targetPrice);
        return {
          ...alert,
          product,
          currentPrice,
          targetPrice,
          triggered,
          distance: currentPrice - targetPrice,
        };
      })
      .filter((entry) => entry.sku && Number.isFinite(entry.targetPrice) && entry.targetPrice > 0)
      .sort(
        (a, b) =>
          Number(b.triggered) - Number(a.triggered) ||
          a.distance - b.distance ||
          Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0),
      );
  }

  triggeredPriceAlerts() {
    return this.priceAlertEntries().filter((entry) => entry.triggered);
  }

  dealRadarProducts(limit = 5) {
    return this.marketplaceProducts()
      .filter((product) => discountPercent(product) > 0 || product.badges?.includes('Agent verified'))
      .sort((a, b) => discountPercent(b) - discountPercent(a) || productScore(b) - productScore(a))
      .slice(0, limit);
  }

  lowStockProducts(limit = 5) {
    return this.marketplaceProducts()
      .filter((product) => Number(product.stock || 0) <= 12)
      .sort((a, b) => Number(a.stock || 0) - Number(b.stock || 0) || productScore(b) - productScore(a))
      .slice(0, limit);
  }

  reviewsForProduct(product) {
    if (!product?.sku) return [];
    const local = this.productReviews.get(product.sku) || [];
    return [...local, ...defaultReviewTemplates(product)].sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0));
  }

  reviewStats(product) {
    const local = this.productReviews.get(product.sku) || [];
    const catalogCount = Math.max(0, Number(product.reviews || 0));
    const localTotal = local.reduce((sum, review) => sum + Number(review.rating || 0), 0);
    const totalCount = catalogCount + local.length;
    const average = totalCount > 0
      ? (Number(product.rating || 0) * catalogCount + localTotal) / totalCount
      : Number(product.rating || 0);
    const histogram = new Map([[5, 0], [4, 0], [3, 0], [2, 0], [1, 0]]);
    const baseCount = catalogCount;
    const rounded = Math.max(1, Math.min(5, Math.round(Number(product.rating || 4))));
    histogram.set(rounded, histogram.get(rounded) + baseCount);
    for (const review of local) {
      const rating = Math.max(1, Math.min(5, Math.round(Number(review.rating || 0))));
      histogram.set(rating, histogram.get(rating) + 1);
    }
    return { average, count: totalCount, localCount: local.length, histogram };
  }

  recommendAgentProducts(term = '', limit = 5) {
    const products = this.agentProducts();
    const scored = products
      .map((product) => ({ product, score: productScore(product, term) }))
      .filter((entry) => !term || entry.score > 0 || productSearchText(entry.product).includes(term.toLowerCase()))
      .sort((a, b) => b.score - a.score || a.product.price - b.product.price)
      .slice(0, limit)
      .map((entry) => entry.product);
    return scored;
  }

  resolveBundle(input) {
    const lower = input.toLowerCase();
    const product = /\b(selected|current|this|that)\b/.test(lower)
      ? this.agentContextProduct || this.currentMarketplaceProduct() || this.products[this.selected] || null
      : null;
    const productBundle = product ? this.bundlesForProduct(product, 1)[0] : null;
    if (productBundle) return productBundle;

    const entries = this.bundleEntries();
    const exact = entries.find((bundle) => {
      const title = bundle.title.toLowerCase();
      return lower.includes(bundle.id) || lower.includes(title) || title.split(/\s+/).every((token) => lower.includes(token));
    });
    if (exact) return exact;

    const term = extractAgentTerm(input);
    if (!term) return entries[0] || null;
    const tokens = term.split(/\s+/).filter(Boolean);
    return entries
      .map((bundle) => {
        const search = bundleSearchText(bundle);
        const score = tokens.reduce((sum, token) => sum + (search.includes(token) ? 20 : 0), 0);
        return { bundle, score };
      })
      .sort((a, b) => b.score - a.score || Number(b.bundle.ready) - Number(a.bundle.ready))[0]?.bundle || null;
  }

  resolveAgentProduct(input) {
    const lower = input.toLowerCase();
    if (/\b(selected|current|this|that)\b/.test(lower)) {
      return this.agentContextProduct || this.currentMarketplaceProduct() || this.products[this.selected] || this.products[0] || null;
    }
    const term = extractAgentTerm(input);
    if (!term) return this.agentContextProduct || this.currentMarketplaceProduct() || this.products[this.selected] || this.products[0] || null;
    const containedSku = this.marketplaceProducts().find((product) => lower.includes(product.sku.toLowerCase()));
    if (containedSku) return containedSku;
    const exact = this.marketplaceProducts().find((product) => product.sku.toLowerCase() === term || product.slug === term);
    if (exact) return exact;
    return this.recommendAgentProducts(term, 1)[0] || null;
  }

  addCompareProduct(product) {
    if (this.compareSkus.has(product.sku)) return;
    if (this.compareSkus.size >= 3) {
      const first = this.compareSkus.values().next().value;
      this.compareSkus.delete(first);
    }
    this.compareSkus.add(product.sku);
  }

  agentProductList(products) {
    return products.map((product, index) => `${index + 1}. ${formatProductSummary(product)}`).join('\n');
  }

  agentMarketplaceSummary() {
    const totalInventory = this.products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
    const cartTotal = this.cart ? money(this.cart.grandTotal, this.cart.currency) : money(0);
    return [
      `Catalog: ${this.products.length} listings, ${totalInventory} units, department ${categoryLabel(this.category)}, sort ${sortLabel(this.sort)}.`,
      `Saved: ${this.savedSkus.size} products. Compare tray: ${this.compareSkus.size}/3. Bundles: ${this.bundleEntries().length}. Price alerts: ${this.priceAlerts.length} active, ${this.triggeredPriceAlerts().length} target hits.`,
      `Cart: ${this.cart?.itemCount || 0} items, ${cartTotal}${this.cart?.couponCode ? ` with coupon ${this.cart.couponCode}` : ''}. Promotions: ${this.promotions.length}. Orders: ${this.orders.length}. Payments: ${this.paymentLedger().length}. Returns: ${this.returns.length}. Support: ${this.supportCases.length} cases (${this.openSupportCases().length} open). Seller queue: ${this.sellerOrders.length}.`,
      `Mode: ${this.embedded ? 'embedded StateSet iCommerce' : 'HTTP API'}.`,
    ].join('\n');
  }

  agentInsightsSummary() {
    const products = this.marketplaceProducts();
    const inventory = products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
    const catalogValue = products.reduce((sum, product) => sum + Number(product.stock || 0) * Number(product.price || 0), 0);
    const deals = this.dealRadarProducts(3);
    const triggeredAlerts = this.triggeredPriceAlerts();
    const lowStock = this.lowStockProducts(3);
    const eventCounts = countBy(this.events, (event) => String(event.eventType || 'event').split('.')[0]);
    const topEvent = Array.from(eventCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    return [
      `Marketplace pulse: ${products.length} listings, ${inventory} units, ${money(catalogValue)} catalog value.`,
      `Orders: ${this.orders.length} buyer orders, ${this.returns.length} returns, ${this.supportCases.length} support cases (${this.openSupportCases().length} open), ${this.sellerOrders.length} seller orders, ${this.cart?.itemCount || 0} cart items.`,
      `Deal radar: ${deals.length ? deals.map((product) => `${product.shortTitle || product.title} ${discountPercent(product) ? `${discountPercent(product)}% off` : 'verified'}`).join('; ') : 'no current deal candidates'}.`,
      `Price alerts: ${this.priceAlerts.length} active, ${triggeredAlerts.length} target hits${triggeredAlerts.length ? ` (${triggeredAlerts.map((entry) => entry.sku).join(', ')})` : ''}.`,
      `Inventory risk: ${lowStock.length ? lowStock.map((product) => `${product.sku} ${product.stock} left`).join('; ') : 'no low-stock listings'}.`,
      `Audit pulse: ${this.events.length} events${topEvent ? `, busiest stream ${topEvent[0]} (${topEvent[1]})` : ''}.`,
    ].join('\n');
  }

  agentPriceAlertsSummary() {
    const entries = this.priceAlertEntries();
    const triggered = entries.filter((entry) => entry.triggered);
    if (entries.length === 0) {
      const product = this.currentMarketplaceProduct() || this.products[0] || null;
      const example = product
        ? `watch price selected below ${Math.max(1, Math.floor(Number(product.price || 0) * 0.92))}`
        : 'watch price selected below 100';
      return `No price alerts are active. Create one with "${example}".`;
    }
    const rows = entries.slice(0, 7).map((entry) => {
      const product = entry.product;
      const title = product?.shortTitle || product?.title || entry.title || entry.sku;
      const current = Number.isFinite(entry.currentPrice) ? money(entry.currentPrice, entry.currency) : 'unknown';
      const target = money(entry.targetPrice, entry.currency);
      const status = entry.triggered
        ? 'target hit'
        : `${money(Math.max(0, entry.distance), entry.currency)} above target`;
      return `${entry.sku}: ${title} current ${current}, target ${target}, ${status}`;
    });
    return [
      `Price alerts: ${entries.length} active, ${triggered.length} target hit${triggered.length === 1 ? '' : 's'}.`,
      ...rows,
    ].join('\n');
  }

  agentReviewSummary(product) {
    const stats = this.reviewStats(product);
    const reviews = this.reviewsForProduct(product).slice(0, 4);
    return [
      `${product.shortTitle || product.title} review signal: ${stats.average.toFixed(1)}/5 across ${stats.count} marketplace reviews (${stats.localCount} local TUI).`,
      ...reviews.map((review) => `${review.rating}/5 ${review.title} - ${review.body}`),
    ].join('\n');
  }

  agentCartSummary() {
    if (!this.cart || this.cart.items.length === 0) return 'Cart is empty. Try "add selected" or "add rtx qty 2".';
    const items = this.cart.items
      .map((item) => `${item.quantity} x ${item.name} (${item.sku}) - ${money(item.total, this.cart.currency)}`)
      .join('\n');
    const discount = Number(this.cart.discountAmount || 0) > 0
      ? ` Coupon ${this.cart.couponCode}: -${money(this.cart.discountAmount, this.cart.currency)}.`
      : '';
    return `Cart ${this.cart.cartNumber || this.cart.id}: ${this.cart.itemCount} items, total ${money(this.cart.grandTotal, this.cart.currency)}.${discount}\n${items}`;
  }

  agentPromotionsSummary() {
    if (this.promotions.length === 0) return 'No active embedded promotions are available.';
    const rows = this.promotions
      .slice(0, 8)
      .map((promotion) => `${promotionCode(promotion)}: ${promotionValueLabel(promotion)} - ${promotion.description || promotion.name}`);
    const cartLine = this.cart?.couponCode
      ? `Cart coupon: ${this.cart.couponCode}, discount ${money(this.cart.discountAmount, this.cart.currency)}, total ${money(this.cart.grandTotal, this.cart.currency)}.`
      : 'Cart coupon: none. Apply one with "apply promo GHOSTTY10".';
    return [`Promotions: ${this.promotions.length} active coupon${this.promotions.length === 1 ? '' : 's'}.`, cartLine, ...rows].join('\n');
  }

  agentBundlesSummary() {
    const bundles = this.cartBundleRecommendations(4);
    const entries = bundles.length ? bundles : this.bundleEntries(4);
    if (entries.length === 0) return 'No bundles are available against the current catalog.';
    const rows = entries.map((bundle) => {
      const products = bundle.products.map((product) => product.shortTitle || product.title).join(' + ');
      const missing = bundle.missingProducts?.length
        ? `; missing from cart: ${bundle.missingProducts.map((product) => product.shortTitle || product.title).join(', ')}`
        : '';
      return `${bundle.id}: ${bundle.title}, ${money(bundle.subtotal)}, ${bundle.promoCode ? `coupon ${bundle.promoCode}, ` : ''}${products}${missing}`;
    });
    return [
      `Bundles: ${this.bundleEntries().length} curated kits. Add one with "add bundle warehouse ops" or "add bundle selected".`,
      ...rows,
    ].join('\n');
  }

  agentPaymentsSummary() {
    const summary = this.paymentSummary();
    if (summary.ledger.length === 0) return 'No payment authorizations or embedded captures are available yet.';
    const rows = summary.ledger
      .slice(0, 6)
      .map((entry) => `${entry.id}: ${entry.status}, ${money(entry.amount, entry.currency)}, ${entry.orderNumber}${entry.returnCount ? `, ${entry.returnCount} return case` : ''}`);
    return [
      `Payments: ${summary.ledger.length} ledger entries, captured ${money(summary.capturedTotal)}, authorized ${money(summary.authorizedTotal)}, refund exposure ${money(summary.refundExposure)}.`,
      ...rows,
    ].join('\n');
  }

  agentInventorySummary() {
    const products = this.inventoryProducts();
    if (products.length === 0) return 'No inventory listings are loaded yet.';
    const totalUnits = products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
    const lowStock = this.lowStockProducts(5);
    const outOfStock = products.filter((product) => Number(product.stock || 0) <= 0);
    const topValue = [...products]
      .sort((a, b) => Number(b.stock || 0) * Number(b.price || 0) - Number(a.stock || 0) * Number(a.price || 0))
      .slice(0, 3)
      .map((product) => `${product.sku}: ${product.stock} units (${money(Number(product.stock || 0) * Number(product.price || 0), product.currency)})`);
    return [
      `Inventory: ${products.length} listings, ${totalUnits} units, ${lowStock.length} low-stock, ${outOfStock.length} out-of-stock.`,
      `Low stock: ${lowStock.length ? lowStock.map((product) => `${product.sku} ${product.stock} left`).join('; ') : 'none'}.`,
      `Highest inventory value: ${topValue.join('; ')}.`,
      'Adjust stock with "restock selected qty 5" or "reduce stock SS-SKU qty 2".',
    ].join('\n');
  }

  async agentAdjustInventory(input, delta) {
    const product = this.resolveAgentProduct(input) || this.selectedInventoryProduct();
    if (!product) return 'I could not resolve an inventory product. Try "restock selected qty 5" or include a SKU.';
    const stock = await this.submitInventoryAdjustment(product, delta, 'agent inventory adjustment');
    this.appendToolTrace('inventory.adjust', 'Adjusted product inventory through the marketplace engine.', {
      sku: product.sku,
      delta,
      totalAvailable: stock?.totalAvailable ?? 'updated',
    });
    return `Adjusted ${product.sku} by ${delta}. Available inventory is ${stock?.totalAvailable ?? 'updated'}.`;
  }

  agentOrdersSummary() {
    if (this.orders.length === 0) return 'No buyer orders exist for this marketplace session yet.';
    return this.orders
      .slice(0, 5)
      .map((order) => {
        const tracking = this.trackingForOrder(order);
        return `${order.orderNumber}: ${order.status}, ${order.paymentStatus}, ${money(order.totalAmount, order.currency)}, ${tracking.stateLabel}${tracking.etaAt ? `, ETA ${shortDate(tracking.etaAt)}` : ''}`;
      })
      .join('\n');
  }

  agentTrackingSummary(order = null) {
    if (this.orders.length === 0) return 'No buyer orders exist for tracking yet.';
    if (!order) {
      return this.orders
        .slice(0, 6)
        .map((entry) => {
          const tracking = this.trackingForOrder(entry);
          return `${entry.orderNumber}: ${tracking.stateLabel}, ${tracking.carrier} ${tracking.trackingNumber}, latest ${tracking.latestEvent.label}${tracking.etaAt ? `, ETA ${shortDate(tracking.etaAt)}` : ''}`;
        })
        .join('\n');
    }
    const tracking = this.trackingForOrder(order);
    const events = tracking.events
      .filter((event) => event.complete || event.current)
      .slice(-5)
      .map((event) => `${event.complete ? 'done' : 'next'} ${event.label} at ${shortDateTime(event.at)} (${event.location})`);
    return [
      `${order.orderNumber}: ${tracking.stateLabel}. Carrier ${tracking.carrier}, tracking ${tracking.trackingNumber}.`,
      tracking.etaAt ? `Estimated delivery: ${shortDate(tracking.etaAt)}.` : 'No delivery ETA because the order is cancelled.',
      `Progress: ${tracking.percent}%. Latest event: ${tracking.latestEvent.label}.`,
      ...events,
    ].join('\n');
  }

  agentSupportSummary(order = null, product = null) {
    const cases = order
      ? this.supportCasesForOrder(order)
      : product
        ? this.supportCasesForProduct(product)
        : this.supportQueue(8);
    const open = cases.filter((entry) => !['resolved', 'closed'].includes(String(entry.status || '').toLowerCase()));
    if (cases.length === 0) {
      const target = order?.orderNumber || product?.sku || 'the marketplace';
      return `No support cases are open for ${target}. Create one with "open support selected delayed" or "contact support about selected".`;
    }
    const rows = cases
      .slice(0, 7)
      .map((entry) => `${entry.id}: ${entry.status}, ${entry.priority}, ${supportTopicLabel(entry.topic)}, ${entry.orderNumber || entry.sku || 'marketplace'} - ${entry.subject}`);
    return [
      `Support: ${cases.length} case${cases.length === 1 ? '' : 's'}, ${open.length} open.`,
      ...rows,
    ].join('\n');
  }

  async agentCreateSupportCase(input) {
    const lower = input.toLowerCase();
    const orderContext =
      /\b(?:order|delivery|shipment|tracking|eta|where is|return|refund|delayed|late|missing)\b/.test(lower) ||
      this.screen === 'orders' ||
      this.screen === 'orderDetail';
    const order = orderContext ? this.resolveAgentOrder(input) : null;
    const product = order ? null : this.resolveAgentProduct(input);
    if (!order && !product && this.orders.length === 0 && this.products.length === 0) {
      return 'I could not find an order or product to attach a support case to.';
    }
    const topic = extractSupportTopic(input);
    const priority = extractSupportPriority(input);
    const targetOrder = order || (!product ? this.orders[0] || null : null);
    const targetProduct = product || (!targetOrder ? this.currentMarketplaceProduct() || this.products[0] || null : null);
    const message = input
      .replace(/\b(?:open|create|start|file|contact|message|ask|escalate|support|case|ticket|help desk|customer service|about|selected|current|this|that|please)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const supportCase = await this.createSupportCase({
      order: targetOrder,
      product: targetProduct,
      topic,
      priority,
      message: message || `Support requested from the Ghostty marketplace agent for ${targetOrder?.orderNumber || targetProduct?.sku || 'marketplace'}.`,
      source: 'agent',
    });
    this.appendToolTrace('support.create', 'Created a local marketplace support case and refreshed audit state.', {
      supportCase: supportCase.id,
      topic,
      priority,
      target: supportCase.orderNumber || supportCase.sku || 'marketplace',
    });
    return `Opened support case ${supportCase.id} (${supportTopicLabel(topic)}, ${priority}) for ${supportCase.orderNumber || supportCase.sku || 'marketplace'}. Status: ${supportCase.status}.`;
  }

  agentReturnsSummary() {
    if (this.returns.length === 0) return 'No return cases exist yet. Try "request return selected defective" from an order context.';
    const orderById = new Map(this.orders.map((order) => [order.id, order]));
    return this.returns
      .slice(0, 6)
      .map((entry) => {
        const order = orderById.get(entry.orderId);
        return `${entry.id}: ${entry.status}, ${returnReasonLabel(entry.reason)}${order ? `, ${order.orderNumber}` : ''}`;
      })
      .join('\n');
  }

  resolveAgentOrder(input) {
    const lower = input.toLowerCase();
    return (
      this.orders.find((order) => {
        const orderNumber = String(order.orderNumber || '').toLowerCase();
        const id = String(order.id || '').toLowerCase();
        return (orderNumber && lower.includes(orderNumber)) || (id && lower.includes(id));
      }) ||
      this.selectedOrder() ||
      this.orders[0] ||
      null
    );
  }

  async agentCreateReturn(input) {
    const order = this.resolveAgentOrder(input);
    if (!order) return 'No buyer orders exist yet. Place an order before requesting a return.';
    const item = order.items?.find((entry) => input.toLowerCase().includes(String(entry.sku || '').toLowerCase())) || order.items?.[0];
    if (!item) return `Order ${order.orderNumber || order.id} has no returnable items.`;
    const quantity = extractQuantity(input);
    const reason = extractReturnReason(input);
    const detail = input
      .replace(/\b(?:request|create|start|file|open|return|selected|order|reason|because|for|item|qty|quantity)\b/gi, ' ')
      .replace(/\b(?:wrong_item|defective|not_as_described|changed_mind|other|wrong|broken|damaged|faulty)\b/gi, ' ')
      .replace(item.sku, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const returnCase = await this.submitReturnRequest(
      order,
      item,
      Math.min(quantity, item.quantity || 1),
      reason,
      detail || `Return requested from Ghostty agent for ${returnReasonLabel(reason)}.`,
    );
    this.appendToolTrace('returns.create', 'Created a buyer return request through the marketplace engine.', {
      returnId: returnCase.id,
      order: order.orderNumber || order.id,
      sku: item.sku,
      reason,
    });
    return `Return ${returnCase.id} requested for ${item.sku} on ${order.orderNumber || order.id}. Status: ${returnCase.status}.`;
  }

  agentSellerSummary() {
    if (this.sellerOrders.length === 0) return 'Seller queue is empty. Create a listing, buy it, then fulfill it from the seller screen.';
    return this.sellerOrders
      .slice(0, 5)
      .map((order) => `${order.orderNumber}: ${order.status}, ${order.items.length} seller item${order.items.length === 1 ? '' : 's'}`)
      .join('\n');
  }

  resolveAgentSellerOrder(input) {
    const lower = input.toLowerCase();
    return (
      this.sellerOrders.find((order) => {
        const orderNumber = String(order.orderNumber || '').toLowerCase();
        const id = String(order.id || '').toLowerCase();
        return (orderNumber && lower.includes(orderNumber)) || (id && lower.includes(id));
      }) ||
      this.sellerOrders.find((order) => !['cancelled', 'delivered'].includes(order.status)) ||
      this.sellerOrders[0] ||
      null
    );
  }

  async agentFulfillSellerOrder(action, input) {
    const order = this.resolveAgentSellerOrder(input);
    if (!order) return 'Seller queue is empty. There is no seller order for the agent to fulfill.';
    const trackingNumber =
      input.match(/\btracking\s+([A-Za-z0-9_-]+)/i)?.[1] || `GHOSTTY-${Date.now().toString(36).toUpperCase()}`;
    const updated = this.embedded
      ? await this.embedded.fulfill(order.id, action, action === 'ship' ? trackingNumber : undefined)
      : (await this.request(`/api/seller/orders/${encodeURIComponent(order.id)}/fulfillment`, {
          method: 'POST',
          body: JSON.stringify({ action, trackingNumber: action === 'ship' ? trackingNumber : undefined }),
        })).order;
    await Promise.all([this.fetchSellerOrders(), this.fetchOrders(), this.fetchEvents()]);
    this.message = `Agent marked ${updated.orderNumber} as ${updated.status}`;
    this.appendToolTrace('seller.fulfillment', 'Updated seller order fulfillment state.', {
      order: updated.orderNumber,
      status: updated.status,
      tracking: action === 'ship' ? trackingNumber : null,
    });
    return action === 'ship'
      ? `Seller order ${updated.orderNumber} shipped with tracking ${trackingNumber}.`
      : `Seller order ${updated.orderNumber} is now ${updated.status}.`;
  }

  agentEventsSummary() {
    if (this.events.length === 0) return 'No audit or VES events are recorded yet.';
    return this.events
      .slice(0, 6)
      .map((event) => `${event.eventType || 'event'}: ${event.message || event.entityId || ''}`)
      .join('\n');
  }

  async agentAddToCart(product, quantity) {
    if (this.embedded) {
      this.cart = await this.embedded.addCartItem(product.sku, quantity);
    } else {
      const data = await this.request('/api/cart', {
        method: 'POST',
        body: JSON.stringify({ sku: product.sku, quantity }),
      });
      this.cart = data.cart;
    }
    this.message = `Agent added ${quantity} x ${product.shortTitle || product.title}`;
    await this.recordAgentEvent('agent.cart.added', 'cart', this.cart?.id || product.sku, `Agent added ${product.sku} to cart.`, {
      sku: product.sku,
      quantity,
    });
    this.appendToolTrace('cart.add', 'Added a product to the embedded marketplace cart.', {
      sku: product.sku,
      quantity,
      cartItems: this.cart?.itemCount || 0,
      total: this.cart ? money(this.cart.grandTotal, this.cart.currency) : null,
    });
  }

  async addBundleToCart(bundle, source = 'agent') {
    if (!bundle?.products?.length) throw new Error('Bundle has no available products');
    const products = bundle.products.filter((product) => Number(product.stock || 0) > 0);
    if (products.length === 0) throw new Error('Bundle products are out of stock');

    for (const product of products) {
      if (this.embedded) {
        this.cart = await this.embedded.addCartItem(product.sku, 1);
      } else {
        const data = await this.request('/api/cart', {
          method: 'POST',
          body: JSON.stringify({ sku: product.sku, quantity: 1 }),
        });
        this.cart = data.cart;
      }
    }

    let promoApplied = '';
    let promoSkipped = '';
    let promoSkippedReason = '';
    if (bundle.promoCode && this.embedded) {
      if (this.cart?.couponCode) {
        promoSkipped = bundle.promoCode;
        promoSkippedReason = `coupon ${this.cart.couponCode} is already active`;
      } else {
        try {
          await this.applyCouponCode(bundle.promoCode, source);
          promoApplied = bundle.promoCode;
        } catch (error) {
          promoSkipped = bundle.promoCode;
          promoSkippedReason = error instanceof Error ? error.message : 'the embedded promotions engine rejected it';
        }
      }
    }

    await this.recordAgentEvent('bundle.added', 'cart', this.cart?.id || bundle.id, `Bundle ${bundle.id} added from Ghostty.`, {
      bundleId: bundle.id,
      skus: products.map((product) => product.sku),
      promoApplied,
      source,
    });
    this.message = `Added ${bundle.title}`;
    return { products, promoApplied, promoSkipped, promoSkippedReason };
  }

  async setAgentSaved(product, saved) {
    if (this.embedded) {
      const isSaved = this.savedSkus.has(product.sku);
      if (isSaved !== saved) await this.embedded.toggleSavedSku(product.sku);
    } else if (saved) {
      this.savedSkus.add(product.sku);
    } else {
      this.savedSkus.delete(product.sku);
    }
    await this.fetchSaved();
    this.message = saved ? `Agent saved ${product.shortTitle || product.title}` : `Agent unsaved ${product.shortTitle || product.title}`;
    await this.recordAgentEvent(saved ? 'agent.saved' : 'agent.unsaved', 'listing', product.sku, `Agent ${saved ? 'saved' : 'unsaved'} ${product.sku}.`, {
      sku: product.sku,
    });
    this.appendToolTrace('saved.write', saved ? 'Saved a product for later.' : 'Removed a product from saved items.', {
      sku: product.sku,
      saved,
    });
  }

  async setPriceAlert(product, targetPrice, source = 'agent') {
    if (!product?.sku) throw new Error('Product is required to create a price alert');
    const target = Number(targetPrice);
    if (!Number.isFinite(target) || target <= 0) throw new Error('Price alert target must be a positive number');

    const now = nowIso();
    const existing = this.priceAlertForProduct(product);
    const alert = {
      id: existing?.id || `price_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      sku: product.sku,
      title: product.shortTitle || product.title,
      targetPrice: Math.round(target * 100) / 100,
      currency: product.currency || existing?.currency || 'USD',
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      active: true,
      source,
      lastSeenPrice: Number(product.price || existing?.lastSeenPrice || 0),
    };
    const nextAlerts = [alert, ...this.priceAlerts.filter((entry) => entry.sku !== product.sku)];
    await this.writePriceAlerts(nextAlerts);
    await this.recordAgentEvent('price_alert.set', 'listing', product.sku, `Price alert set for ${product.sku}.`, {
      sku: product.sku,
      targetPrice: alert.targetPrice,
      currentPrice: alert.lastSeenPrice,
      source,
    });
    this.message = `Watching ${product.sku} below ${money(alert.targetPrice, alert.currency)}`;
    return alert;
  }

  async clearPriceAlert(product) {
    if (!product?.sku) throw new Error('Product is required to clear a price alert');
    const existing = this.priceAlertForProduct(product);
    if (!existing) return false;
    await this.writePriceAlerts(this.priceAlerts.filter((entry) => entry.sku !== product.sku));
    await this.recordAgentEvent('price_alert.cleared', 'listing', product.sku, `Price alert cleared for ${product.sku}.`, {
      sku: product.sku,
      previousTargetPrice: existing.targetPrice,
    });
    this.message = `Cleared price alert for ${product.sku}`;
    return true;
  }

  async applyCouponCode(code, source = 'agent') {
    const couponCode = String(code || '').trim().toUpperCase();
    if (!couponCode) throw new Error('Coupon code is required');
    if (!this.cart || this.cart.items.length === 0) throw new Error('Cart is empty');
    if (!this.embedded) throw new Error('Promotions are only available in embedded mode');
    this.cart = await this.embedded.applyDiscount(couponCode);
    await Promise.all([this.fetchCart(), this.fetchPromotions()]);
    const promotion = this.promotionByCode(couponCode);
    this.message = `Applied ${couponCode}`;
    await this.recordAgentEvent('promotion.applied', 'cart', this.cart?.id || couponCode, `Promotion ${couponCode} applied from Ghostty.`, {
      couponCode,
      source,
      discountAmount: this.cart?.discountAmount || 0,
      grandTotal: this.cart?.grandTotal || 0,
    });
    return promotion;
  }

  async removeCouponCode(source = 'agent') {
    if (!this.cart || this.cart.items.length === 0) throw new Error('Cart is empty');
    if (!this.embedded) throw new Error('Promotions are only available in embedded mode');
    if (!this.cart.couponCode && Number(this.cart.discountAmount || 0) <= 0) throw new Error('No coupon is applied');
    const couponCode = this.cart.couponCode || 'coupon';
    this.cart = await this.embedded.removeDiscount();
    await Promise.all([this.fetchCart(), this.fetchPromotions()]);
    this.message = `Removed ${couponCode}`;
    await this.recordAgentEvent('promotion.removed', 'cart', this.cart?.id || couponCode, `Promotion ${couponCode} removed from Ghostty.`, {
      couponCode,
      source,
    });
    return couponCode;
  }

  async agentCheckoutDemo() {
    if (!this.cart || this.cart.items.length === 0) return 'Cart is empty, so there is nothing to check out.';
    const values = {
      email: 'buyer@example.com',
      fullName: 'Ghostty Buyer',
      line1: '1 Market St',
      city: 'San Francisco',
      state: 'CA',
      postalCode: '94105',
      country: 'US',
    };
    const data = this.embedded
      ? await this.embedded.checkout(values)
      : await this.request('/api/checkout', {
          method: 'POST',
          body: JSON.stringify({ cartId: this.cart.id, ...values }),
        });
    await Promise.all([this.fetchCart(), this.fetchOrders(), this.fetchSellerOrders(), this.fetchEvents()]);
    this.message = `Agent placed simulated order ${data.orderNumber || data.orderId || data.id}`;
    this.appendToolTrace('checkout.complete', 'Placed a simulated buyer checkout through the marketplace engine.', {
      order: data.orderNumber || data.orderId || data.id,
    });
    return `Simulated checkout complete. Order ${data.orderNumber || data.orderId || data.id} was placed and the audit stream was refreshed.`;
  }

  async recordAgentEvent(eventType, entityType, entityId, message, metadata = {}) {
    if (!this.embedded) return;
    await this.embedded.appendAudit({
      eventType,
      actorType: 'agent',
      actorId: 'ghostty-marketplace-agent',
      entityType,
      entityId,
      message,
      metadata,
    });
    await this.fetchEvents();
  }

  ask(label, initialValue, onSubmit, { history = null, completions = null } = {}) {
    this.prompt = {
      label,
      value: initialValue || '',
      onSubmit,
      history: Array.isArray(history) && history.length ? history.slice() : null,
      historyIndex: null,
      savedValue: '',
      completions: typeof completions === 'function' ? completions : null,
      completionSeed: null,
      completionItems: [],
      completionIndex: 0,
    };
    this.render();
  }

  openCommandPalette() {
    this.paletteResult = null;
    this.ask(': agent', '', async (value) => {
      const command = String(value || '').trim();
      if (!command) return;
      this.appendAgentMessage('user', command);
      this.agentHistory.push(command);
      this.agentHistory = this.agentHistory.slice(-50);
      this.agentBusy = true;
      this.loading = true;
      this.render();
      try {
        const response = await this.runAgentCommand(command);
        if (response) {
          this.appendAgentMessage('agent', response);
          const plain = stripAnsi(response);
          const lines = plain.split('\n');
          if (this.screen !== 'agent' && lines.length > 1) {
            // Multi-line response: surface as overlay so user keeps their screen.
            this.paletteResult = { command, text: plain, at: Date.now() };
            this.message = `Reply ready (${lines.length} lines) — Esc to dismiss · g for transcript`;
          } else {
            const firstLine = lines[0] || '';
            this.message = firstLine.length > 70
              ? `${firstLine.slice(0, 67)}… (g for full reply)`
              : firstLine;
          }
        }
        this.error = '';
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Agent command failed';
        this.error = msg;
        this.appendAgentMessage('agent', `Command failed: ${msg}`);
      } finally {
        this.agentBusy = false;
        this.loading = false;
        this.clampSelection();
        this.render();
      }
    }, {
      history: this.agentHistory,
      completions: (seed) => this.agentSuggestions(12, seed),
    });
  }

  openCategoryPicker() {
    const items = categoryFilters.map((value) => ({ value, label: categoryLabel(value) }));
    const selected = Math.max(0, categoryFilters.indexOf(this.category));
    this.openMenuPicker('Department', items, selected, async (item) => {
      this.category = item.value;
      this.selected = 0;
      await Promise.all([this.fetchCatalog(), this.fetchSaved()]);
      this.message = `Department: ${item.label}`;
    });
  }

  openSortPicker() {
    const items = sortModes.map((value) => ({ value, label: sortLabel(value) }));
    const selected = Math.max(0, sortModes.indexOf(this.sort));
    this.openMenuPicker('Sort', items, selected, async (item) => {
      this.sort = item.value;
      this.selected = 0;
      await Promise.all([this.fetchCatalog(), this.fetchSaved()]);
      this.message = `Sort: ${item.label}`;
    });
  }

  filteredEvents() {
    if (!this.eventsTypeFilter || this.eventsTypeFilter === 'all') return this.events;
    const prefix = `${this.eventsTypeFilter}.`;
    return this.events.filter((event) => {
      const type = String(event.eventType || event.type || '');
      return type === this.eventsTypeFilter || type.startsWith(prefix);
    });
  }

  eventsTypePrefixes() {
    const set = new Set();
    for (const event of this.events) {
      const type = String(event.eventType || event.type || '');
      const prefix = type.split('.')[0];
      if (prefix) set.add(prefix);
    }
    return Array.from(set).sort();
  }

  openEventsTypeFilterPicker() {
    const prefixes = this.eventsTypePrefixes();
    const items = [{ value: 'all', label: `All (${this.events.length})` }];
    for (const prefix of prefixes) {
      const count = this.events.filter((e) => String(e.eventType || e.type || '').startsWith(`${prefix}.`)).length;
      items.push({ value: prefix, label: `${prefix}.* (${count})` });
    }
    const selected = Math.max(0, items.findIndex((item) => item.value === this.eventsTypeFilter));
    this.openMenuPicker('Event type', items, selected === -1 ? 0 : selected, async (item) => {
      this.eventsTypeFilter = item.value;
      this.selected = 0;
      this.saveSessionState();
      this.message = `Event filter: ${item.label}`;
    });
  }

  openMenuPicker(title, items, selected, onPick) {
    this.paletteResult = null;
    this.helpOverlayOpen = false;
    this.menuPicker = { title, items, selected: Math.max(0, Math.min(selected, items.length - 1)), onPick };
    this.render();
  }

  async handleMenuPickerInput(chunk) {
    if (chunk === '') {
      this.stop();
      return;
    }
    if (chunk === '\x1b' || chunk === 'q') {
      this.menuPicker = null;
      this.message = '';
      this.render();
      return;
    }
    if (chunk === '\x1b[A' || chunk === 'k') {
      this.menuPicker.selected = Math.max(0, this.menuPicker.selected - 1);
      this.render();
      return;
    }
    if (chunk === '\x1b[B' || chunk === 'j') {
      this.menuPicker.selected = Math.min(this.menuPicker.items.length - 1, this.menuPicker.selected + 1);
      this.render();
      return;
    }
    if (chunk === '\x1b[H') {
      this.menuPicker.selected = 0;
      this.render();
      return;
    }
    if (chunk === '\x1b[F' || chunk === 'G') {
      this.menuPicker.selected = this.menuPicker.items.length - 1;
      this.render();
      return;
    }
    if (chunk === '\r') {
      const picker = this.menuPicker;
      this.menuPicker = null;
      const item = picker.items[picker.selected];
      this.loading = true;
      this.render();
      try {
        await picker.onPick(item);
      } catch (error) {
        this.error = error instanceof Error ? error.message : 'Picker action failed';
      } finally {
        this.loading = false;
        this.render();
      }
      return;
    }
    // Quick-select by first letter: type 'c' to jump to "Compute", 's' for "Security", etc.
    if (/^[a-z]$/.test(chunk)) {
      const match = this.menuPicker.items.findIndex((item) =>
        String(item.label).toLowerCase().startsWith(chunk),
      );
      if (match >= 0) {
        this.menuPicker.selected = match;
        this.render();
      }
      return;
    }
  }

  buildMenuPickerOverlay(width) {
    if (!this.menuPicker) return [];
    const { title, items, selected } = this.menuPicker;
    const cursor = (i) => i === selected ? `${colors.yellow}▸${colors.reset}` : ' ';
    const label = (item, i) => i === selected
      ? `${colors.bold}${colors.yellow}${item.label}${colors.reset}`
      : item.label;
    const rows = items.map((item, i) => `${cursor(i)} ${label(item, i)}`);
    const footer = `${colors.dim}j/k move · Enter pick · Esc cancel · letter to jump${colors.reset}`;
    return box(`${title} · ${selected + 1}/${items.length}`, [...rows, footer], width, colors.yellow);
  }

  buildCompareOverlay(width) {
    if (!this.compareOverlayOpen) return [];
    const products = this.marketplaceProducts().filter((p) => this.compareSkus.has(p.sku));
    if (products.length === 0) {
      return box('Compare', [
        `${colors.dim}Compare tray is empty.${colors.reset}`,
        `Press ${colors.yellow}m${colors.reset} on a product (catalog, saved, or detail) to add it.`,
        `${colors.dim}Esc dismiss${colors.reset}`,
      ], width, colors.yellow);
    }

    const cols = products.length;
    const colWidth = Math.max(20, Math.floor((width - 8 - (cols - 1) * 2) / cols));

    // Best-of badges
    const minPriceSku = products.reduce((a, b) => (Number(a.price) <= Number(b.price) ? a : b)).sku;
    const maxRatingSku = products.reduce((a, b) => (Number(a.rating || 0) >= Number(b.rating || 0) ? a : b)).sku;
    const maxStockSku = products.reduce((a, b) => (Number(a.stock || 0) >= Number(b.stock || 0) ? a : b)).sku;
    const maxDiscountSku = products.reduce((a, b) => (discountPercent(a) >= discountPercent(b) ? a : b)).sku;

    const cell = (text, color = '') => pad(`${color}${truncate(text, colWidth)}${colors.reset}`, colWidth);
    const headerRow = (label) => `${colors.dim}${pad(label, 14)}${colors.reset}  ` + products.map((p) => pad('', colWidth)).join('  ');
    const dataRow = (label, fn) =>
      `${colors.dim}${pad(label, 14)}${colors.reset}  ` + products.map((p) => cell(fn(p))).join('  ');

    const rows = [
      `${colors.bold}${pad('Listing', 14)}${colors.reset}  ` + products.map((p) =>
        pad(`${colors.bold}${truncate(p.shortTitle || p.title, colWidth)}${colors.reset}`, colWidth)
      ).join('  '),
      `${colors.dim}${pad('SKU', 14)}${colors.reset}  ` + products.map((p) => pad(p.sku, colWidth)).join('  '),
      `${colors.dim}${pad('Seller', 14)}${colors.reset}  ` + products.map((p) => pad(truncate(p.seller, colWidth), colWidth)).join('  '),
      `${colors.dim}${pad('Category', 14)}${colors.reset}  ` + products.map((p) => pad(p.categoryName, colWidth)).join('  '),
      '',
      `${colors.dim}${pad('Price', 14)}${colors.reset}  ` + products.map((p) => {
        const text = `${colors.yellow}${money(p.price, p.currency)}${colors.reset}${p.sku === minPriceSku ? ` ${badge('LOW', colors.green)}` : ''}`;
        return pad(text, colWidth);
      }).join('  '),
      `${colors.dim}${pad('Discount', 14)}${colors.reset}  ` + products.map((p) => {
        const d = discountPercent(p);
        if (!d) return pad(`${colors.dim}—${colors.reset}`, colWidth);
        const text = `${colors.red}${d}% off${colors.reset}${p.sku === maxDiscountSku && d > 0 ? ` ${badge('BEST', colors.green)}` : ''}`;
        return pad(text, colWidth);
      }).join('  '),
      `${colors.dim}${pad('Rating', 14)}${colors.reset}  ` + products.map((p) => {
        const text = `${stars(p.rating)} ${colors.dim}${p.reviews || 0}${colors.reset}${p.sku === maxRatingSku ? ` ${badge('TOP', colors.green)}` : ''}`;
        return pad(text, colWidth);
      }).join('  '),
      `${colors.dim}${pad('Stock', 14)}${colors.reset}  ` + products.map((p) => {
        const stockColor = p.stock > 10 ? colors.green : p.stock > 0 ? colors.yellow : colors.red;
        const text = `${stockColor}${p.stock} avail${colors.reset}${p.sku === maxStockSku && p.stock > 0 ? ` ${badge('MOST', colors.green)}` : ''}`;
        return pad(text, colWidth);
      }).join('  '),
      `${colors.dim}${pad('Condition', 14)}${colors.reset}  ` + products.map((p) => pad(p.condition || 'new', colWidth)).join('  '),
      `${colors.dim}${pad('Delivery', 14)}${colors.reset}  ` + products.map((p) => pad(truncate(p.delivery || '', colWidth), colWidth)).join('  '),
      `${colors.dim}${pad('Returns', 14)}${colors.reset}  ` + products.map((p) => pad(truncate(p.returnWindow || '', colWidth), colWidth)).join('  '),
      `${colors.dim}${pad('Fulfillment', 14)}${colors.reset}  ` + products.map((p) => pad(truncate(p.fulfillment || '', colWidth), colWidth)).join('  '),
      `${colors.dim}${pad('Badges', 14)}${colors.reset}  ` + products.map((p) =>
        pad(truncate((p.badges || []).slice(0, 2).map((b) => badge(b, colors.green)).join(' ') || `${colors.dim}—${colors.reset}`, colWidth), colWidth)
      ).join('  '),
      '',
      `${colors.dim}Esc dismiss · m toggles tray membership${colors.reset}`,
    ];
    return box(`Compare · ${cols} listing${cols === 1 ? '' : 's'}`, rows, width, colors.yellow);
  }

  buildHelpOverlay(width) {
    if (!this.helpOverlayOpen) return [];
    const SCREEN_KEYS = {
      catalog:    [['enter', 'open detail'], ['a', 'add to cart'], ['P', 'Buy Now (add + checkout)'], ['B', 'add bundle'], ['w', 'save'], ['m', 'compare'], ['M', 'open compare overlay'], ['!', 'price alert'], ['R', 'review'], ['f', 'cycle department'], ['o', 'cycle sort'], ['z', 'clear all filters']],
      saved:      [['enter', 'open detail'], ['a', 'add to cart'], ['A', 'add ALL saved to cart'], ['P', 'Buy Now (add + checkout)'], ['B', 'add bundle'], ['w', 'unsave'], ['m', 'compare'], ['M', 'open compare overlay'], ['!', 'price alert'], ['R', 'review'], ['f', 'pick department'], ['o', 'pick sort'], ['z', 'clear all filters']],
      product:    [['a', 'add to cart'], ['P', 'Buy Now (add + checkout)'], ['B', 'add bundle'], ['w', 'save'], ['m', 'compare'], ['M', 'open compare overlay'], ['!', 'price alert'], ['R', 'review'], ['S', 'support'], ['b', 'back']],
      cart:       [['+ / -', 'change quantity'], ['w', 'save item for later'], ['x', 'remove item'], ['u', 'undo last remove/save/empty'], ['e', 'empty cart'], ['C', 'apply coupon'], ['U', 'remove coupon'], ['c', 'checkout (form)'], ['Q', 'quick checkout (saved defaults)']],
      orders:     [['enter', 'open detail'], ['R', 'request return'], ['S', 'open support']],
      orderDetail:[['R', 'request return'], ['S', 'open support'], ['b', 'back']],
      payments:   [['enter', 'open order'], ['(view-only ledger)', '']],
      seller:     [['c', 'confirm'], ['p', 'process'], ['s', 'ship'], ['d', 'deliver'], ['x', 'cancel'], ['n', 'new listing']],
      inventory:  [['+', 'restock 5'], ['-', 'subtract 1'], ['A', 'adjust by N'], ['n', 'new listing']],
      events:     [['f', 'filter by event-type prefix'], ['z', 'clear filter']],
      insights:   [['(read-only marketplace pulse)', '']],
      agent:      [['enter', 'send'], ['Tab', 'completion'], ['↑ / ↓', 'history'], ['Ctrl-L', 'clear transcript'], ['/help, /context, /transcript', 'meta']],
    };
    const GLOBAL_KEYS = [
      ['tab',                    'next screen'],
      ['1-9 / 0',                'jump to screen'],
      ['j / k (or ↑ ↓)',         'move selection'],
      ['PgUp / PgDn',            'page 5 rows'],
      ['Home / G',               'top / bottom'],
      ['/',                      'search'],
      [':',                      'agent palette (any screen)'],
      ['?',                      'toggle this help'],
      ['g',                      'agent screen'],
      ['r',                      'refresh'],
      ['Esc',                    'dismiss overlay / cancel prompt'],
      ['qq',                     'quit (or Ctrl-C)'],
    ];
    const screenKeys = SCREEN_KEYS[this.screen] || [];
    const colWidth = Math.max(6, ...[...screenKeys, ...GLOBAL_KEYS].map(([k]) => visibleLength(k)));
    const fmt = ([k, v]) => `${colors.yellow}${pad(k, colWidth)}${colors.reset}  ${v}`;
    const lines = [
      `${colors.bold}This screen — ${this.screen}${colors.reset}`,
      ...screenKeys.map(fmt),
      '',
      `${colors.bold}Global${colors.reset}`,
      ...GLOBAL_KEYS.map(fmt),
    ];
    return box(`Keyboard help · ? toggle · Esc dismiss`, lines, width, colors.cyan);
  }

  buildPaletteOverlay(width) {
    if (!this.paletteResult) return [];
    const maxLines = Math.min(8, Math.max(3, Math.floor((process.stdout.rows || 36) / 5)));
    const allLines = String(this.paletteResult.text || '').split('\n');
    const shown = allLines.slice(0, maxLines);
    const overflow = allLines.length - shown.length;
    const innerWidth = Math.max(20, width - 6);
    const command = truncate(this.paletteResult.command || '', Math.max(8, innerWidth - 12));
    const title = `Palette · ${command}`;
    const footer = overflow > 0
      ? `${colors.dim}+${overflow} more · g for full transcript · Esc dismiss${colors.reset}`
      : `${colors.dim}Esc dismiss · g for transcript${colors.reset}`;
    return box(title, [...shown, footer], width, colors.magenta);
  }

  startForm(title, fields, onDone) {
    this.form = { title, fields, index: 0, values: {}, onDone };
    this.askNextFormField();
  }

  askNextFormField() {
    const field = this.form.fields[this.form.index];
    this.ask(`${this.form.title}: ${field.label}`, field.defaultValue || '', async (value) => {
      this.form.values[field.name] = value.trim() || field.defaultValue || '';
      this.form.index += 1;
      if (this.form.index >= this.form.fields.length) {
        const form = this.form;
        this.form = null;
        await form.onDone(form.values);
      } else {
        this.askNextFormField();
      }
    });
  }

  loadCheckoutDefaults() {
    try {
      const raw = readFileSync(this.checkoutDefaultsPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') this.checkoutDefaults = parsed;
    } catch {
      this.checkoutDefaults = null;
    }
  }

  saveCheckoutDefaults(values) {
    try {
      const next = {
        email: values.email || '',
        fullName: values.fullName || '',
        line1: values.line1 || '',
        city: values.city || '',
        state: values.state || '',
        postalCode: values.postalCode || '',
      };
      mkdirSync(path.dirname(this.checkoutDefaultsPath), { recursive: true });
      writeFileSync(this.checkoutDefaultsPath, `${JSON.stringify(next, null, 2)}\n`);
      this.checkoutDefaults = next;
    } catch {}
  }

  checkoutFieldDefault(name, fallback) {
    if (!this.checkoutDefaults) this.loadCheckoutDefaults();
    return (this.checkoutDefaults && this.checkoutDefaults[name]) || fallback;
  }

  startCheckoutForm() {
    if (!this.cart || this.cart.items.length === 0) {
      this.error = 'Cart is empty';
      this.render();
      return;
    }
    this.loadCheckoutDefaults();
    const usingSaved = Boolean(this.checkoutDefaults);
    if (usingSaved) this.message = 'Pre-filled from your last checkout — Enter accepts each field';
    this.startForm(
      'Checkout',
      [
        { name: 'email', label: 'Email', defaultValue: this.checkoutFieldDefault('email', 'buyer@example.com') },
        { name: 'fullName', label: 'Full name', defaultValue: this.checkoutFieldDefault('fullName', 'Ghostty Buyer') },
        { name: 'line1', label: 'Address', defaultValue: this.checkoutFieldDefault('line1', '1 Market St') },
        { name: 'city', label: 'City', defaultValue: this.checkoutFieldDefault('city', 'San Francisco') },
        { name: 'state', label: 'State', defaultValue: this.checkoutFieldDefault('state', 'CA') },
        { name: 'postalCode', label: 'Postal code', defaultValue: this.checkoutFieldDefault('postalCode', '94105') },
      ],
      async (values) => {
        await this.checkout(values);
      },
    );
  }

  async quickCheckout() {
    if (!this.cart || this.cart.items.length === 0) {
      this.error = 'Cart is empty';
      this.render();
      return;
    }
    this.loadCheckoutDefaults();
    const values = {
      email: this.checkoutFieldDefault('email', 'buyer@example.com'),
      fullName: this.checkoutFieldDefault('fullName', 'Ghostty Buyer'),
      line1: this.checkoutFieldDefault('line1', '1 Market St'),
      city: this.checkoutFieldDefault('city', 'San Francisco'),
      state: this.checkoutFieldDefault('state', 'CA'),
      postalCode: this.checkoutFieldDefault('postalCode', '94105'),
    };
    this.message = `Quick checkout as ${values.email}`;
    await this.checkout(values);
  }

  startListingForm() {
    this.startForm(
      'New listing',
      [
        { name: 'title', label: 'Title', defaultValue: 'Ghostty Seller Kit' },
        { name: 'sku', label: 'SKU', defaultValue: `GHOSTTY-${Date.now().toString(36).toUpperCase()}` },
        { name: 'price', label: 'Price', defaultValue: '99.00' },
        { name: 'description', label: 'Description', defaultValue: 'Created from the Ghostty marketplace TUI' },
      ],
      async (values) => {
        await this.createListing(values);
      },
    );
  }

  startReviewForm() {
    const product = this.selectedProduct();
    if (!product) {
      this.error = 'Select a product before writing a review';
      this.render();
      return;
    }
    this.startForm(
      `Review ${product.shortTitle || product.title}`,
      [
        { name: 'rating', label: 'Rating 1-5', defaultValue: '5' },
        { name: 'title', label: 'Review title', defaultValue: 'Strong marketplace listing' },
        { name: 'body', label: 'Review', defaultValue: 'Accurate listing, clear fulfillment details, and good buyer confidence.' },
      ],
      async (values) => {
        await this.addProductReview(product, values);
      },
    );
  }

  startReturnForm() {
    const order = this.selectedOrder();
    if (!order || !order.items?.length) {
      this.error = 'Select an order before requesting a return';
      this.render();
      return;
    }
    const itemSummary = order.items.map((item, index) => `${index + 1}:${item.sku}`).join(' ');
    this.startForm(
      `Return ${order.orderNumber || order.id}`,
      [
        { name: 'itemNumber', label: `Item ${itemSummary}`, defaultValue: '1' },
        { name: 'quantity', label: 'Quantity', defaultValue: '1' },
        { name: 'reason', label: `Reason ${returnReasons.join('/')}`, defaultValue: 'not_as_described' },
        { name: 'reasonDetails', label: 'Details', defaultValue: 'Requested from the Ghostty marketplace TUI' },
      ],
      async (values) => {
        await this.createReturnRequest(order, values);
      },
    );
  }

  startSupportForm() {
    const order = this.screen === 'orders' || this.screen === 'orderDetail' ? this.selectedOrder() : null;
    const product = order ? null : this.selectedProduct();
    if (!order && !product) {
      this.error = 'Select an order or product before opening support';
      this.render();
      return;
    }
    const target = order?.orderNumber || product?.sku;
    this.startForm(
      `Support ${target}`,
      [
        { name: 'topic', label: `Topic ${supportTopics.join('/')}`, defaultValue: order ? 'delivery' : 'product' },
        { name: 'priority', label: 'Priority low/normal/high/urgent', defaultValue: 'normal' },
        { name: 'message', label: 'Message', defaultValue: order ? 'Please check the delivery status for this order.' : 'I have a question about this listing.' },
      ],
      async (values) => {
        await this.createSupportCase({
          order,
          product,
          topic: extractSupportTopic(values.topic || ''),
          priority: extractSupportPriority(values.priority || ''),
          message: values.message,
          source: 'keyboard',
        });
      },
    );
  }

  startPriceAlertPrompt() {
    const product = this.selectedProduct();
    if (!product) {
      this.error = 'Select a product before creating a price alert';
      this.render();
      return;
    }
    const defaultTarget = Math.max(1, Math.floor(Number(product.price || 0) * 0.92));
    this.ask(`Alert when ${product.sku} falls below`, String(defaultTarget), async (value) => {
      const target = Number(String(value).replace(/[$,]/g, ''));
      if (!Number.isFinite(target) || target <= 0) {
        this.error = 'Price alert target must be a positive number';
        this.render();
        return;
      }
      await this.setPriceAlert(product, target, 'keyboard');
    });
  }

  startCouponPrompt() {
    if (!this.cart || this.cart.items.length === 0) {
      this.error = 'Cart is empty';
      this.render();
      return;
    }
    const defaultCode = promotionCode(this.promotions[0]) || 'GHOSTTY10';
    this.ask('Coupon code', defaultCode, async (value) => {
      await this.runMutation(async () => {
        await this.applyCouponCode(value, 'keyboard');
      });
    });
  }

  startShipPrompt() {
    const order = this.sellerOrders[this.selected];
    if (!order) return;
    this.ask('Tracking number', `GHOSTTY-${Date.now().toString(36).toUpperCase()}`, async (trackingNumber) => {
      await this.fulfillSelected('ship', trackingNumber);
    });
  }

  startInventoryAdjustPrompt() {
    const product = this.selectedInventoryProduct();
    if (!product) {
      this.error = 'Select inventory before adjusting stock';
      this.render();
      return;
    }
    this.ask(`Adjust ${product.sku} by`, '5', async (value) => {
      const delta = Number(value);
      if (!Number.isFinite(delta) || delta === 0) {
        this.error = 'Inventory adjustment must be a non-zero number';
        this.render();
        return;
      }
      await this.adjustInventoryProduct(product, Math.trunc(delta), 'manual TUI adjustment');
    });
  }

  switchScreen(screen) {
    if (screen === 'agent') {
      this.agentContextProduct = this.currentMarketplaceProduct() || this.agentContextProduct;
    }
    this.previousScreen = this.screen;
    this.screen = screen;
    this.selected = 0;
    this.error = '';
    this.paletteResult = null;
    this.clampSelection();
    this.saveSessionState();
    this.render();
  }

  clampSelection() {
    const count = this.currentItemsCount();
    this.selected = Math.max(0, Math.min(this.selected, Math.max(0, count - 1)));
  }

  windowIndices(...args) {
    return windowIndices(...args);
  }

  viewportLine(...args) {
    return viewportLine(...args);
  }

  currentItemsCount() {
    if (this.screen === 'catalog') return this.products.length;
    if (this.screen === 'saved') return this.savedProducts.length;
    if (this.screen === 'cart') return this.cart?.items?.length || 0;
    if (this.screen === 'orders') return this.orders.length;
    if (this.screen === 'payments') return this.paymentLedger().length;
    if (this.screen === 'seller') return this.sellerOrders.length;
    if (this.screen === 'inventory') return this.inventoryProducts().length;
    if (this.screen === 'events') return this.filteredEvents().length;
    if (this.screen === 'insights') return 0;
    if (this.screen === 'agent') return this.agentMessages.length;
    return 0;
  }

  async activateSelected() {
    if (this.screen === 'catalog') {
      this.detailProduct = this.products[this.selected] || null;
      if (this.detailProduct) {
        this.recordRecentlyViewed(this.detailProduct.sku);
        this.switchScreen('product');
      }
      return;
    }
    if (this.screen === 'saved') {
      this.detailProduct = this.savedProducts[this.selected] || null;
      if (this.detailProduct) {
        this.recordRecentlyViewed(this.detailProduct.sku);
        this.switchScreen('product');
      }
      return;
    }
    if (this.screen === 'product') {
      await this.addSelectedProduct();
      return;
    }
    if (this.screen === 'orders') {
      const order = this.orders[this.selected];
      if (!order) return;
      await this.openOrder(order.id);
      return;
    }
    if (this.screen === 'payments') {
      const payment = this.paymentLedger()[this.selected];
      if (payment?.orderId) await this.openOrder(payment.orderId);
      return;
    }
    if (this.screen === 'orderDetail') {
      this.startReturnForm();
    }
  }

  async openOrder(orderId) {
    this.loading = true;
    this.render();
    try {
      const data = this.embedded
        ? await this.embedded.order(orderId)
        : await this.request(`/api/orders/${encodeURIComponent(orderId)}`);
      this.detailOrder = data.order;
      this.detailOrderMeta = data;
      if (Array.isArray(data.returns)) {
        const otherReturns = this.returns.filter((entry) => entry.orderId !== data.order.id);
        this.returns = [...data.returns, ...otherReturns];
      }
      this.switchScreen('orderDetail');
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Failed to open order';
    } finally {
      this.loading = false;
      this.render();
    }
  }

  selectedProduct() {
    if (this.screen === 'product') return this.detailProduct;
    if (this.screen === 'saved') return this.savedProducts[this.selected];
    if (this.screen === 'inventory') return this.inventoryProducts()[this.selected];
    return this.products[this.selected];
  }

  selectedInventoryProduct() {
    return this.inventoryProducts()[this.selected] || this.currentMarketplaceProduct() || null;
  }

  selectedOrder() {
    if (this.screen === 'orderDetail') return this.detailOrder;
    if (this.screen === 'orders') return this.orders[this.selected];
    return this.detailOrder || this.orders[this.selected] || this.orders[0] || null;
  }

  trackingForOrder(order) {
    if (!order) return null;
    const orderStatus = String(order.status || 'pending').toLowerCase();
    const fulfillmentStatus = String(order.fulfillmentStatus || '').toLowerCase();
    const createdAt = dateOrNow(order.createdAt || order.updatedAt);
    const trackingNumber =
      order.trackingNumber || `SS-${String(order.orderNumber || order.id || 'ORDER').replace(/[^A-Za-z0-9]/g, '').slice(-10)}`;
    const carrier = trackingNumber.startsWith('TRACK') ? 'StateSet Ground' : 'Ghostty Fulfillment';
    const cancelled = orderStatus === 'cancelled';
    const delivered = orderStatus === 'delivered' || fulfillmentStatus === 'delivered';
    const shipped = orderStatus === 'shipped' || fulfillmentStatus === 'shipped' || Boolean(order.trackingNumber);
    const processing = orderStatus === 'processing' || fulfillmentStatus === 'processing';
    const confirmed = orderStatus === 'confirmed' || ['paid', 'captured', 'authorized'].includes(String(order.paymentStatus || '').toLowerCase());
    let currentIndex = 0;
    if (confirmed) currentIndex = 1;
    if (processing) currentIndex = 2;
    if (shipped) currentIndex = 3;
    if (delivered) currentIndex = 5;
    if (cancelled) currentIndex = 0;

    const stageDefs = [
      ['placed', 'Order placed', 'StateSet marketplace', 0],
      ['confirmed', 'Seller confirmed', 'Seller operations', 2],
      ['processing', 'Packed for fulfillment', 'Origin facility', 18],
      ['shipped', 'Carrier pickup', 'Carrier hub', 36],
      ['out_for_delivery', 'Out for delivery', 'Destination station', 72],
      ['delivered', 'Delivered', 'Buyer address', 96],
    ];
    const events = stageDefs.map(([key, label, location, offset], index) => ({
      key,
      label,
      location,
      at: addHours(createdAt, offset).toISOString(),
      complete: !cancelled && index <= currentIndex,
      current: !cancelled && index === currentIndex && currentIndex < stageDefs.length - 1,
    }));
    if (cancelled) {
      events.push({
        key: 'cancelled',
        label: 'Order cancelled',
        location: 'StateSet marketplace',
        at: order.updatedAt || nowIso(),
        complete: true,
        current: true,
      });
    }

    const stateLabels = cancelled
      ? ['Cancelled']
      : ['Placed', 'Confirmed', 'Packing', 'In transit', 'Out for delivery', 'Delivered'];
    const stateLabel = cancelled ? 'Cancelled' : stateLabels[currentIndex] || 'Placed';
    const etaAt = cancelled ? null : (delivered ? events[5].at : addHours(createdAt, 96).toISOString());
    const latestEvent = [...events].reverse().find((event) => event.complete) || events[0];
    return {
      carrier,
      trackingNumber,
      stateLabel,
      currentIndex,
      etaAt,
      latestEvent,
      events,
      percent: cancelled ? 0 : Math.round((currentIndex / 5) * 100),
      delivered,
      cancelled,
    };
  }

  trackingRail(tracking, width = 40) {
    const labels = ['placed', 'confirm', 'pack', 'ship', 'out', 'done'];
    const maxLabel = width < 70 ? 4 : 7;
    return labels
      .map((label, index) => {
        const color = tracking.cancelled
          ? colors.gray
          : index < tracking.currentIndex
            ? colors.green
            : index === tracking.currentIndex
              ? colors.yellow
              : colors.gray;
        const marker = index <= tracking.currentIndex && !tracking.cancelled ? '●' : '○';
        return `${color}${marker} ${truncate(label, maxLabel)}${colors.reset}`;
      })
      .join(colors.gray + ' - ' + colors.reset);
  }

  openSupportCases() {
    return this.supportCases.filter((entry) => !['resolved', 'closed'].includes(String(entry.status || '').toLowerCase()));
  }

  supportCasesForOrder(order) {
    if (!order) return [];
    return this.supportCases.filter((entry) => entry.orderId === order.id || entry.orderNumber === order.orderNumber);
  }

  supportCasesForProduct(product) {
    if (!product?.sku) return [];
    return this.supportCases.filter((entry) => entry.sku === product.sku);
  }

  supportCaseLine(entry, width = 80) {
    const target = entry.orderNumber || entry.sku || entry.entityLabel || 'marketplace';
    const status = `${supportStatusColor(entry.status)}${entry.status || 'open'}${colors.reset}`;
    const priority = badge(entry.priority || 'normal', supportPriorityColor(entry.priority));
    const subject = truncate(entry.subject || entry.message || supportTopicLabel(entry.topic), Math.max(18, width - 58));
    return `${colors.bold}${entry.id}${colors.reset} ${status} ${priority} ${supportTopicLabel(entry.topic)} ${colors.dim}${target}${colors.reset} ${subject}`;
  }

  supportQueue(limit = 6) {
    const priorityScore = new Map([
      ['urgent', 4],
      ['high', 3],
      ['normal', 2],
      ['low', 1],
    ]);
    return [...this.supportCases]
      .sort((a, b) => {
        const openA = this.openSupportCases().includes(a) ? 1 : 0;
        const openB = this.openSupportCases().includes(b) ? 1 : 0;
        return (
          openB - openA ||
          (priorityScore.get(String(b.priority || 'normal')) || 0) - (priorityScore.get(String(a.priority || 'normal')) || 0) ||
          Date.parse(b.updatedAt || b.createdAt || 0) - Date.parse(a.updatedAt || a.createdAt || 0)
        );
      })
      .slice(0, limit);
  }

  currentMarketplaceProduct() {
    if (this.screen === 'product') return this.detailProduct;
    if (this.screen === 'catalog') return this.products[this.selected] || null;
    if (this.screen === 'saved') return this.savedProducts[this.selected] || null;
    if (this.screen === 'inventory') return this.inventoryProducts()[this.selected] || null;
    return this.detailProduct || null;
  }

  async buyNowSelected() {
    const product = this.selectedProduct();
    if (!product) {
      this.error = 'No product selected';
      this.render();
      return;
    }
    if (product.stock <= 0) {
      this.error = `${product.shortTitle || product.title} is out of stock`;
      this.render();
      return;
    }
    const priorCartCount = this.cart?.itemCount || 0;
    await this.addSelectedProduct();
    if (this.error) return;  // add failed
    await this.quickCheckout();
    if (!this.error) {
      this.message = priorCartCount > 0
        ? `Buy Now: ${product.shortTitle || product.title} (+ ${priorCartCount} cart items) ordered`
        : `Buy Now: ${product.shortTitle || product.title} ordered`;
    }
  }

  async addAllSavedToCart() {
    const products = (this.savedProducts || []).filter((p) => Number(p.stock || 0) > 0);
    if (products.length === 0) {
      this.message = 'No saved items in stock to add';
      this.render();
      return;
    }
    const skippedOos = (this.savedProducts || []).length - products.length;
    let added = 0;
    let value = 0;
    await this.runMutation(async () => {
      for (const product of products) {
        try {
          if (this.embedded) {
            this.cart = await this.embedded.addCartItem(product.sku, 1);
          } else {
            const data = await this.request('/api/cart', {
              method: 'POST',
              body: JSON.stringify({ sku: product.sku, quantity: 1 }),
            });
            this.cart = data.cart;
          }
          added += 1;
          value += Number(product.price || 0);
        } catch {
          // Skip add failures silently — they're already counted via subtraction below.
        }
      }
    });
    if (added === 0) {
      this.message = 'Could not add any saved items to cart';
      return;
    }
    const skippedNote = skippedOos > 0 ? ` (skipped ${skippedOos} out-of-stock)` : '';
    this.message = `Added ${added} saved item${added === 1 ? '' : 's'} to cart · ${money(value)}${skippedNote}`;
  }

  async addSelectedProduct() {
    const product = this.selectedProduct();
    if (!product) return;
    await this.runMutation(async () => {
      if (this.embedded) {
        this.cart = await this.embedded.addCartItem(product.sku, 1);
      } else {
        const data = await this.request('/api/cart', {
          method: 'POST',
          body: JSON.stringify({ sku: product.sku, quantity: 1 }),
        });
        this.cart = data.cart;
      }
      this.message = `Added ${product.shortTitle || product.title}`;
    });
  }

  async toggleSavedSelected() {
    const product = this.selectedProduct();
    if (!product || !this.embedded) {
      this.error = this.embedded ? 'No product selected' : 'Saved items are only available in embedded mode';
      this.render();
      return;
    }
    await this.runMutation(async () => {
      const saved = await this.embedded.toggleSavedSku(product.sku);
      await this.fetchSaved();
      this.message = saved ? `Saved ${product.shortTitle || product.title}` : `Removed ${product.shortTitle || product.title}`;
    });
  }

  async addSelectedBundle() {
    const product = this.selectedProduct();
    const bundle = (product ? this.bundlesForProduct(product, 1)[0] : null) || this.bundleEntries(1)[0];
    if (!bundle) {
      this.error = 'No bundle is available for the selected product';
      this.render();
      return;
    }
    await this.runMutation(async () => {
      await this.addBundleToCart(bundle, 'keyboard');
      await this.fetchCart();
      this.message = `Added ${bundle.title}`;
    });
  }

  toggleCompareSelected() {
    const product = this.selectedProduct();
    if (!product) return;
    if (this.compareSkus.has(product.sku)) {
      this.compareSkus.delete(product.sku);
      this.message = `Removed ${product.shortTitle || product.title} from compare`;
    } else {
      if (this.compareSkus.size >= 3) {
        const first = this.compareSkus.values().next().value;
        this.compareSkus.delete(first);
      }
      this.compareSkus.add(product.sku);
      this.message = `Added ${product.shortTitle || product.title} to compare`;
    }
    this.render();
  }

  async adjustSelectedInventory(delta, reason) {
    const product = this.selectedInventoryProduct();
    if (!product) return;
    await this.adjustInventoryProduct(product, delta, reason);
  }

  async adjustInventoryProduct(product, delta, reason = 'seller inventory adjustment') {
    await this.runMutation(async () => {
      const stock = await this.submitInventoryAdjustment(product, delta, reason);
      this.message = `Adjusted ${product.sku} by ${delta}. Available ${stock?.totalAvailable ?? 'updated'}.`;
    });
  }

  async submitInventoryAdjustment(product, delta, reason = 'seller inventory adjustment') {
    if (!product?.sku) throw new Error('Inventory product is required');
    if (!Number.isFinite(delta) || delta === 0) throw new Error('Inventory adjustment must be non-zero');
    const stock = this.embedded
      ? await this.embedded.adjustInventory(product.sku, delta, reason)
      : (await this.request('/api/seller/inventory', {
          method: 'POST',
          body: JSON.stringify({ sku: product.sku, quantity: delta, reason }),
        })).stock;
    await Promise.all([this.fetchCatalog(), this.fetchSaved(), this.fetchEvents()]);
    return stock;
  }

  async updateCartQuantity(delta) {
    const item = this.cart?.items?.[this.selected];
    if (!item) return;
    await this.runMutation(async () => {
      if (this.embedded) {
        this.cart = await this.embedded.updateCartItem(item.id, Math.max(0, item.quantity + delta));
      } else {
        const data = await this.request('/api/cart', {
          method: 'PATCH',
          body: JSON.stringify({
            cartId: this.cart.id,
            itemId: item.id,
            quantity: Math.max(0, item.quantity + delta),
          }),
        });
        this.cart = data.cart;
      }
    });
  }

  async removeCartItem() {
    const item = this.cart?.items?.[this.selected];
    if (!item) return;
    const snapshot = { kind: 'remove', sku: item.sku, quantity: item.quantity, name: item.name };
    await this.runMutation(async () => {
      if (this.embedded) {
        this.cart = await this.embedded.removeCartItem(item.id);
      } else {
        const data = await this.request('/api/cart', {
          method: 'DELETE',
          body: JSON.stringify({ cartId: this.cart.id, itemId: item.id }),
        });
        this.cart = data.cart;
      }
    });
    this.pushCartUndo(snapshot);
    this.message = `${item.name} removed · u to undo`;
  }

  async saveSelectedCartItemForLater() {
    const item = this.cart?.items?.[this.selected];
    if (!item) {
      this.error = 'No cart item selected';
      this.render();
      return;
    }
    const snapshot = { kind: 'save', sku: item.sku, quantity: item.quantity, name: item.name };
    await this.runMutation(async () => {
      // Add to saved (idempotent — toggleSavedSku returns false if already saved)
      let wasAdded = true;
      if (this.embedded) {
        if (!this.savedSkus.has(item.sku)) {
          wasAdded = await this.embedded.toggleSavedSku(item.sku);
        } else {
          wasAdded = false;
        }
        this.cart = await this.embedded.removeCartItem(item.id);
      } else {
        if (!this.savedSkus.has(item.sku)) {
          await this.request('/api/account/saved', {
            method: 'POST',
            body: JSON.stringify({ sku: item.sku }),
          });
        }
        const data = await this.request('/api/cart', {
          method: 'DELETE',
          body: JSON.stringify({ cartId: this.cart.id, itemId: item.id }),
        });
        this.cart = data.cart;
      }
      await this.fetchSaved();
      this.message = wasAdded
        ? `Saved for later: ${item.name} · u to undo`
        : `${item.name} already saved — removed from cart · u to undo`;
    });
    this.pushCartUndo(snapshot);
  }

  async clearCart() {
    if (!this.cart) return;
    const items = (this.cart.items || []).map((item) => ({ sku: item.sku, quantity: item.quantity, name: item.name }));
    await this.runMutation(async () => {
      if (this.embedded) {
        this.cart = this.embedded.clearCart();
      } else {
        const data = await this.request('/api/cart', {
          method: 'DELETE',
          body: JSON.stringify({ cartId: this.cart.id }),
        });
        this.cart = data.cart;
      }
    });
    if (items.length > 0) {
      this.pushCartUndo({ kind: 'clear', items });
      this.message = `Cart cleared (${items.length} items) · u to undo`;
    } else {
      this.message = 'Cart already empty';
    }
  }

  pushCartUndo(entry) {
    this.cartUndoStack.push(entry);
    if (this.cartUndoStack.length > 10) {
      this.cartUndoStack.shift();
    }
  }

  async undoCartRemoval() {
    const entry = this.cartUndoStack.pop();
    if (!entry) {
      this.message = 'Nothing to undo';
      this.render();
      return;
    }
    const restore = async (items) => {
      for (const item of items) {
        try {
          if (this.embedded) {
            this.cart = await this.embedded.addCartItem(item.sku, item.quantity || 1);
          } else {
            const data = await this.request('/api/cart', {
              method: 'POST',
              body: JSON.stringify({ sku: item.sku, quantity: item.quantity || 1 }),
            });
            this.cart = data.cart;
          }
        } catch (error) {
          // Item may be out of stock now — skip and continue
        }
      }
    };
    await this.runMutation(async () => {
      if (entry.kind === 'clear') {
        await restore(entry.items);
        this.message = `Restored ${entry.items.length} cart item${entry.items.length === 1 ? '' : 's'}`;
      } else {
        await restore([entry]);
        this.message = `Restored ${entry.name || entry.sku}`;
      }
    });
  }

  async checkout(values) {
    await this.runMutation(async () => {
      const data = this.embedded
        ? await this.embedded.checkout({ ...values, country: 'US' })
        : await this.request('/api/checkout', {
            method: 'POST',
            body: JSON.stringify({
              cartId: this.cart.id,
              ...values,
              country: 'US',
            }),
          });
      this.saveCheckoutDefaults(values);
      this.message = `Order placed: ${data.orderNumber}`;
      await Promise.all([this.fetchCart(), this.fetchOrders(), this.fetchSellerOrders(), this.fetchEvents()]);
      const created = this.orders.find((order) => order.id === data.orderId);
      if (created) {
        this.selected = this.orders.indexOf(created);
        this.switchScreen('orders');
      }
    });
  }

  async createListing(values) {
    await this.runMutation(async () => {
      const product = this.embedded
        ? await this.embedded.createListing(values)
        : (await this.request('/api/seller/listings', {
            method: 'POST',
            body: JSON.stringify({
              title: values.title,
              sku: values.sku,
              price: Number(values.price),
              description: values.description,
            }),
          })).product;
      this.message = `Created listing ${product.slug || product.id}`;
      await Promise.all([this.fetchCatalog(), this.fetchSellerOrders()]);
      this.switchScreen('catalog');
    });
  }

  async addProductReview(product, values) {
    await this.runMutation(async () => {
      const existing = Array.from(this.productReviews.values()).flat();
      const rating = Math.max(1, Math.min(5, Number(values.rating) || 5));
      const review = {
        id: `review_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
        sku: product.sku,
        rating,
        title: String(values.title || 'Marketplace review').trim().slice(0, 80),
        body: String(values.body || '').trim().slice(0, 500),
        author: 'Ghostty buyer',
        verified: true,
        createdAt: nowIso(),
        source: 'ghostty-tui',
      };
      mkdirSync(path.dirname(this.reviewsPath), { recursive: true });
      const reviews = [review, ...existing.filter((item) => item.id !== review.id)];
      const tempPath = `${this.reviewsPath}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tempPath, `${JSON.stringify(reviews, null, 2)}\n`);
      await rename(tempPath, this.reviewsPath);
      await this.fetchReviews();
      if (this.embedded) {
        await this.embedded.appendAudit({
          eventType: 'review.created',
          actorType: 'buyer',
          actorId: 'ghostty-buyer',
          entityType: 'listing',
          entityId: product.sku,
          message: `Ghostty buyer reviewed ${product.sku} with ${rating} stars.`,
          metadata: { sku: product.sku, rating, reviewId: review.id },
        });
        await this.fetchEvents();
      }
      this.message = `Review added for ${product.shortTitle || product.title}`;
    });
  }

  async createReturnRequest(order, values) {
    await this.runMutation(async () => {
      const itemIndex = Math.max(0, Math.min((order.items?.length || 1) - 1, Number(values.itemNumber || 1) - 1));
      const item = order.items[itemIndex];
      if (!item) throw new Error('Order item is required');
      const requestedQuantity = Number(values.quantity || 1);
      const quantity = Math.max(1, Math.min(Number.isFinite(requestedQuantity) ? requestedQuantity : 1, item.quantity || 1));
      const reason = returnReasons.includes(values.reason) ? values.reason : extractReturnReason(values.reason || '');
      const reasonDetails = String(values.reasonDetails || '').trim().slice(0, 600);
      const returnCase = await this.submitReturnRequest(order, item, quantity, reason, reasonDetails);
      this.message = `Return ${returnCase.id} requested for ${item.sku}`;
    });
  }

  async submitReturnRequest(order, item, quantity, reason, reasonDetails) {
    const returnCase = this.embedded
      ? await this.embedded.createReturnRequest({
          orderId: order.id,
          orderItemId: item.id,
          quantity,
          reason,
          reasonDetails,
        })
      : (await this.request(`/api/orders/${encodeURIComponent(order.id)}/returns`, {
          method: 'POST',
          body: JSON.stringify({
            orderItemId: item.id,
            quantity,
            reason,
            reasonDetails,
          }),
        })).return;
    await Promise.all([this.fetchReturns(), this.fetchOrders(), this.fetchSellerOrders(), this.fetchEvents()]);
    if (this.detailOrder?.id === order.id) {
      this.detailOrderMeta = {
        ...(this.detailOrderMeta || {}),
        order,
        returns: this.returns.filter((entry) => entry.orderId === order.id),
      };
    }
    return returnCase;
  }

  async createSupportCase({ order = null, product = null, topic = 'other', priority = 'normal', message = '', source = 'agent' }) {
    const now = nowIso();
    const safeTopic = supportTopics.includes(topic) ? topic : 'other';
    const safePriority = ['low', 'normal', 'high', 'urgent'].includes(priority) ? priority : 'normal';
    const targetLabel = order?.orderNumber || product?.sku || 'marketplace';
    const subject = `${supportTopicLabel(safeTopic)} support for ${targetLabel}`;
    const supportCase = {
      id: `SUP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      status: safePriority === 'urgent' ? 'escalated' : 'open',
      priority: safePriority,
      topic: safeTopic,
      subject,
      message: String(message || '').trim().slice(0, 700) || `Support request opened from Ghostty for ${targetLabel}.`,
      orderId: order?.id || null,
      orderNumber: order?.orderNumber || null,
      sku: product?.sku || order?.items?.[0]?.sku || null,
      productTitle: product?.shortTitle || product?.title || order?.items?.[0]?.name || null,
      entityLabel: targetLabel,
      source,
      assignee: safeTopic === 'delivery' ? 'logistics desk' : safeTopic === 'payment' ? 'payments desk' : 'marketplace concierge',
      lastReply: 'Support case opened. A marketplace concierge will respond in the TUI timeline.',
      createdAt: now,
      updatedAt: now,
    };
    await this.writeSupportCases([supportCase, ...this.supportCases.filter((entry) => entry.id !== supportCase.id)]);
    await this.recordAgentEvent('support.case.created', 'support_case', supportCase.id, `Support case ${supportCase.id} opened for ${targetLabel}.`, {
      supportCaseId: supportCase.id,
      topic: safeTopic,
      priority: safePriority,
      orderId: order?.id || null,
      sku: supportCase.sku,
      source,
    });
    this.message = `Opened support case ${supportCase.id}`;
    return supportCase;
  }

  async fulfillSelected(action, trackingNumber) {
    const order = this.sellerOrders[this.selected];
    if (!order) return;
    await this.runMutation(async () => {
      const updated = this.embedded
        ? await this.embedded.fulfill(order.id, action, trackingNumber)
        : (await this.request(`/api/seller/orders/${encodeURIComponent(order.id)}/fulfillment`, {
            method: 'POST',
            body: JSON.stringify({ action, trackingNumber }),
          })).order;
      this.message = `${updated.orderNumber} is now ${updated.status}`;
      await Promise.all([this.fetchSellerOrders(), this.fetchOrders(), this.fetchEvents()]);
    });
  }

  async runMutation(operation) {
    this.loading = true;
    this.error = '';
    this.render();
    try {
      await operation();
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Operation failed';
    } finally {
      this.loading = false;
      this.clampSelection();
      this.render();
    }
  }

  render() {
    if (this.once || !process.stdout.isTTY) return;
    const next = this.buildFrame();
    this.emitFrame(next);
    this.lastFrame = next;
  }

  emitFrame(next) {
    const out = diffFrame(this.lastFrame, next);
    if (out) process.stdout.write(out);
  }

  renderToString() {
    return `${this.buildFrame().join('\n')}\n`;
  }

  buildFrame() {
    const width = Math.max(80, process.stdout.columns || 100);
    const height = Math.max(28, process.stdout.rows || 36);
    const lines = [];
    lines.push(this.header(width));
    lines.push(this.nav(width));
    lines.push(this.statusLine(width));
    lines.push(`${colors.gray}${'─'.repeat(width)}${colors.reset}`);

    if (this.screen === 'catalog') this.renderCatalog(lines, width);
    if (this.screen === 'saved') this.renderSaved(lines, width);
    if (this.screen === 'product') this.renderProduct(lines, width);
    if (this.screen === 'cart') this.renderCart(lines, width);
    if (this.screen === 'orders') this.renderOrders(lines, width);
    if (this.screen === 'orderDetail') this.renderOrderDetail(lines, width);
    if (this.screen === 'payments') this.renderPayments(lines, width);
    if (this.screen === 'seller') this.renderSeller(lines, width);
    if (this.screen === 'inventory') this.renderInventory(lines, width);
    if (this.screen === 'events') this.renderEvents(lines, width);
    if (this.screen === 'insights') this.renderInsights(lines, width);
    if (this.screen === 'agent') this.renderAgent(lines, width);

    const pickerOverlay = this.buildMenuPickerOverlay(width);
    const helpOverlay = pickerOverlay.length ? [] : this.buildHelpOverlay(width);
    const compareOverlay = pickerOverlay.length || helpOverlay.length ? [] : this.buildCompareOverlay(width);
    const overlay = pickerOverlay.length
      ? pickerOverlay
      : helpOverlay.length
        ? helpOverlay
        : compareOverlay.length
          ? compareOverlay
          : this.buildPaletteOverlay(width);
    const overlayReserve = overlay.length ? overlay.length + 1 : 0;
    const maxScreenLines = Math.max(0, height - 3 - overlayReserve);
    if (overlay.length && lines.length > maxScreenLines) {
      lines.length = maxScreenLines;
    }
    while (lines.length < maxScreenLines) lines.push('');
    if (overlay.length) {
      lines.push(`${colors.gray}${'─'.repeat(width)}${colors.reset}`);
      lines.push(...overlay);
    }
    if (this.prompt) {
      lines.push(`${colors.gray}${'─'.repeat(width)}${colors.reset}`);
      lines.push(truncate(`${colors.yellow}${this.prompt.label}${colors.reset}: ${this.prompt.value}_`, width));
      const historyHint = Array.isArray(this.prompt.history) && this.prompt.history.length > 0
        ? ' | ↑↓ history'
        : '';
      const completionHint = typeof this.prompt.completions === 'function' ? ' | Tab complete' : '';
      lines.push(truncate(`${colors.dim}Enter submit | Esc cancel${historyHint}${completionHint}${colors.reset}`, width));
    } else {
      lines.push(`${colors.gray}${'─'.repeat(width)}${colors.reset}`);
      if (this.screen === 'agent') {
        lines.push(this.agentPromptLine(width));
        lines.push(truncate(`${colors.dim}Enter send | Tab complete | /transcript | Esc back/clear | Ctrl-L clear transcript | Ctrl-C quit | Up/Down history${colors.reset}`, width));
      } else {
        lines.push(this.helpLine(width));
        lines.push(truncate(`${colors.dim}qq quit · tab next · 1-9/0 switch · j/k step · PgUp/PgDn jump · Home/G ends · g agent · : palette · ? help · P pay · i insights · I inv · r refresh · / search${colors.reset}`, width));
      }
    }

    const padded = lines.slice(0, height).map((line) => truncate(line, width));
    while (padded.length < height) padded.push('');
    return padded;
  }

  header(width) {
    const title = `${colors.bold}${colors.bgBlue} StateSet Ghostty Commerce ${colors.reset}`;
    const cartCount = this.cart?.itemCount || 0;
    const cartTotal = Number(this.cart?.grandTotal || 0);
    const cartCurrency = this.cart?.currency || 'USD';
    const cartSegment = cartCount > 0
      ? `${colors.yellow}${cartCount} cart · ${money(cartTotal, cartCurrency)}${colors.reset}`
      : `${colors.dim}cart empty${colors.reset}`;
    const triggered = this.triggeredPriceAlerts().length;
    const alertSegment = triggered > 0
      ? ` ${badge(`${triggered} price target hit`, colors.red)}`
      : '';
    const mode = this.embedded ? 'embedded iCommerce' : 'API mode';
    const right = `${badge(mode, this.embedded ? colors.green : colors.cyan)}${alertSegment} ${cartSegment}`;
    return `${title}${' '.repeat(Math.max(1, width - visibleLength(title) - visibleLength(right)))}${right}`;
  }

  nav(width) {
    const shortLabels = {
      catalog: 'cat',
      saved: 'saved',
      cart: 'cart',
      orders: 'orders',
      payments: 'pay',
      seller: 'seller',
      inventory: 'inv',
      events: 'events',
      insights: 'ins',
      agent: 'agent',
    };
    const buildLabels = (compact = false) =>
      screens.map((screen, index) => {
        const text = `${screenKey(index)} ${compact ? shortLabels[screen] || screen.slice(0, 3) : screen}`;
        return this.screen === screen
          ? `${colors.bold}${colors.bgYellow}${colors.blue} ${text} ${colors.reset}`
          : `${colors.dim} ${text} ${colors.reset}`;
      });
    const full = buildLabels(false).join('  ');
    if (visibleLength(full) <= width) return full;
    return truncate(buildLabels(true).join(' '), width);
  }

  statusLine(width) {
    const state = this.error
      ? `${colors.red}${colors.bold}● error${colors.reset}`
      : this.loading
        ? `${colors.yellow}◐ loading${colors.reset}`
        : `${colors.green}● ready${colors.reset}`;
    const detail = this.error
      ? ` ${colors.red}${this.error}${colors.reset}`
      : this.message
        ? ` ${colors.dim}${this.message}${colors.reset}`
        : '';
    const source = `${colors.dim}${this.baseUrl}${colors.reset}`;
    const left = `${state}${detail}`;
    const leftDisplay = truncate(left, Math.max(20, width - visibleLength(source) - 2));
    return `${leftDisplay}${' '.repeat(Math.max(1, width - visibleLength(leftDisplay) - visibleLength(source)))}${source}`;
  }

  helpLine(width) {
    const map = {
      catalog: 'enter detail | a add | B bundle | w save | m compare | ! alert | R review | f department | o sort',
      saved: 'enter detail | a add | A add all | B bundle | w unsave | m compare | ! alert | R review | f department | o sort',
      product: 'a add to cart | B bundle | w save | m compare | ! alert | R review | S support | b back',
      cart: '+/- qty | w save for later | x remove | u undo | e empty | C coupon | U remove coupon | c checkout | Q quick checkout',
      orders: 'enter order detail | R return | S support | agent: track orders',
      orderDetail: 'S support | R request return | b back',
      payments: 'enter order | captures, authorizations, returns, refund exposure',
      seller: 'c confirm | p process | s ship | d deliver | x cancel | n new listing',
      inventory: '+ add 5 | - subtract 1 | A adjust stock | n new listing',
      events: 'audit and VES feed',
      insights: 'marketplace pulse | deal radar | inventory risk | fulfillment health',
      agent: 'type a marketplace request | enter send | Esc back',
    };
    return truncate(`${colors.bold}${map[this.screen] || ''}${colors.reset}`, width);
  }

  agentPromptLine(width) {
    const mode = this.embedded ? 'embedded' : 'api';
    const claude = this.claudeEnabled ? `${colors.magenta}claude${colors.reset}` : `${colors.dim}local${colors.reset}`;
    const busy = this.agentBusy ? `${colors.yellow}thinking${colors.reset}` : `${colors.green}ready${colors.reset}`;
    const prefix = `${colors.bold}${colors.cyan}stateset-agent${colors.reset} ${colors.dim}${mode}${colors.reset} ${claude} ${busy} ${colors.green}>${colors.reset} `;
    return truncate(`${prefix}${this.agentInput}_`, width);
  }

  agentRoleLabel(role) {
    if (role === 'user') return `${colors.cyan}${colors.bold}you${colors.reset}`;
    if (role === 'tool') return `${colors.yellow}${colors.bold}tool${colors.reset}`;
    if (role === 'claude') return `${colors.magenta}${colors.bold}claude${colors.reset}`;
    if (role === 'system') return `${colors.gray}${colors.bold}system${colors.reset}`;
    return `${colors.green}${colors.bold}agent${colors.reset}`;
  }

  agentTranscriptLines(width, maxLines) {
    const innerWidth = Math.max(32, width - 8);
    const lines = [];
    for (const message of this.agentMessages.slice(-20)) {
      const role = this.agentRoleLabel(message.role);
      const wrapped = String(message.text)
        .split('\n')
        .flatMap((line) => wrapText(line, innerWidth - 8, 8));
      if (wrapped.length === 0) wrapped.push('');
      lines.push(`${role} ${wrapped[0] || ''}`);
      for (const line of wrapped.slice(1)) {
        lines.push(`${colors.dim}   │${colors.reset} ${line}`);
      }
      lines.push(`${colors.gray}${'·'.repeat(Math.min(24, innerWidth))}${colors.reset}`);
    }
    const trimmed = lines.slice(-maxLines);
    if (trimmed.length < lines.length) {
      trimmed.unshift(`${colors.dim}Earlier transcript hidden above.${colors.reset}`);
    }
    return trimmed.length > 0 ? trimmed : [`${colors.dim}No agent transcript yet.${colors.reset}`];
  }

  renderAgent(lines, width) {
    const inventory = this.products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
    lines.push(...box('Marketplace Agent REPL', [
      `${badge('Codex-style prompt', colors.cyan)} ${badge(this.embedded ? 'embedded iCommerce tools' : 'API tools', colors.green)} ${badge(this.claudeEnabled ? 'Claude pipe on' : 'Claude pipe off', this.claudeEnabled ? colors.magenta : colors.gray)} ${badge(`${this.compareSkus.size}/3 compare`, colors.yellow)}`,
      `${colors.bold}Ask the agent to operate buyer, seller, catalog, cart, checkout, and audit workflows.${colors.reset}`,
      `${colors.dim}${this.products.length} listings | ${inventory} units | ${this.bundleEntries().length} bundles | ${this.promotions.length} promos | ${this.priceAlerts.length} alerts | ${this.triggeredPriceAlerts().length} target hits | ${this.cart?.itemCount || 0} cart items | ${this.orders.length} orders | ${this.paymentLedger().length} payments | ${this.returns.length} returns | ${this.supportCases.length} support | ${this.events.length} events${colors.reset}`,
    ], width, colors.cyan));
    lines.push('');

    const transcriptHeight = Math.max(8, Math.min(18, (process.stdout.rows || 36) - 17));
    const transcript = this.agentTranscriptLines(width, transcriptHeight);
    const toolbelt = [
      `${badge('discover', colors.cyan)} search rtx | recommend compute`,
      `${badge('act', colors.green)} add selected | add sensors qty 2`,
      `${badge('bundles', colors.cyan)} bundles | add bundle warehouse ops`,
      `${badge('promo', colors.green)} promotions | apply promo GHOSTTY10`,
      `${badge('curate', colors.magenta)} save selected | compare top 3`,
      `${badge('watch', colors.blue)} price alerts | watch price selected below 1500`,
      `${badge('trust', colors.cyan)} reviews selected | review selected stars 5`,
      `${badge('operate', colors.yellow)} cart | orders | seller queue`,
      `${badge('tracking', colors.blue)} track orders | where is my order`,
      `${badge('support', colors.cyan)} support cases | open support selected delayed`,
      `${badge('payments', colors.yellow)} payments | refund readiness`,
      `${badge('returns', colors.magenta)} returns | request return selected defective`,
      `${badge('fulfill', colors.green)} confirm seller order | ship seller order`,
      `${badge('audit', colors.blue)} audit events | marketplace status`,
      `${badge('claude', colors.magenta)} /claude why this GPU? | /claude status`,
      `${badge('checkout', colors.red)} checkout demo`,
      `${colors.dim}Slash aliases work: /help, /clear, /context, /transcript, /restore.${colors.reset}`,
    ];
    const suggestions = this.agentSuggestions(6).map((item, index) => {
      const marker = this.agentCompletionItems.includes(item) && this.agentInput === item ? `${colors.yellow}▶${colors.reset}` : `${colors.dim}${index + 1}.${colors.reset}`;
      return `${marker} ${truncate(item, Math.max(20, width - 14))}`;
    });

    if (width >= 118) {
      const leftWidth = Math.floor(width * 0.64);
      const rightWidth = Math.max(34, width - leftWidth - 2);
      lines.push(...joinColumns(
        box('Conversation', transcript, leftWidth, colors.green),
        box('Agent Toolbelt', [...toolbelt, '', `${colors.bold}Suggestions${colors.reset}`, ...suggestions], rightWidth, colors.yellow),
        2,
      ));
      return;
    }

    lines.push(...box('Conversation', transcript, width, colors.green));
    lines.push('');
    lines.push(...box('Agent Toolbelt', toolbelt, width, colors.yellow));
    lines.push('');
    lines.push(...box('Smart Suggestions', suggestions, width, colors.cyan));
  }

  renderInsights(lines, width) {
    const products = this.marketplaceProducts();
    const inventory = products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
    const catalogValue = products.reduce((sum, product) => sum + Number(product.stock || 0) * Number(product.price || 0), 0);
    const avgRating = products.length
      ? products.reduce((sum, product) => sum + Number(product.rating || 0), 0) / products.length
      : 0;
    const orderGmv = this.orders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
    const paymentSummary = this.paymentSummary();
    const openSeller = this.sellerOrders.filter((order) => !['cancelled', 'delivered'].includes(order.status)).length;
    const triggeredAlertCount = this.triggeredPriceAlerts().length;
    const openSupport = this.openSupportCases().length;
    const scoreSeries = products
      .map((product) => productScore(product))
      .sort((a, b) => a - b)
      .slice(-14);

    lines.push(...box('Marketplace Insights', [
      `${badge(`${products.length} listings`, colors.cyan)} ${badge(`${inventory} units`, colors.green)} ${badge(`${this.promotions.length} promos`, colors.green)} ${badge(`${this.priceAlerts.length} alerts`, colors.blue)} ${badge(`${triggeredAlertCount} target hits`, triggeredAlertCount ? colors.red : colors.gray)} ${badge(`${this.returns.length} returns`, colors.magenta)} ${badge(`${openSupport} support`, openSupport ? colors.yellow : colors.gray)} ${badge(`${money(paymentSummary.capturedTotal)} captured`, colors.yellow)} ${badge(`${this.events.length} events`, colors.blue)}`,
      `${colors.bold}Operator pulse for catalog quality, deal strength, inventory risk, fulfillment, and audit velocity.${colors.reset}`,
      `${colors.dim}Avg rating ${avgRating.toFixed(1)}/5 | Buyer GMV ${money(orderGmv)} | Payment ledger ${paymentSummary.ledger.length} | Returns ${this.returns.length} | Seller queue ${openSeller} open | Demand ${sparkline(scoreSeries, colors.cyan)}${colors.reset}`,
    ], width, colors.blue));
    lines.push('');

    const categoryGroups = categoryFilters
      .filter((category) => category !== 'all')
      .map((category) => {
        const categoryProducts = products.filter((product) => product.category === category);
        return {
          category,
          count: categoryProducts.length,
          units: categoryProducts.reduce((sum, product) => sum + Number(product.stock || 0), 0),
          value: categoryProducts.reduce((sum, product) => sum + Number(product.stock || 0) * Number(product.price || 0), 0),
        };
      });
    const maxCategoryCount = Math.max(1, ...categoryGroups.map((group) => group.count));
    const categoryLines = categoryGroups.map((group, index) => {
      const color = [colors.cyan, colors.green, colors.yellow, colors.magenta, colors.blue][index % 5];
      const barWidth = Math.max(10, Math.min(24, Math.floor(width / 5)));
      return `${pad(categoryLabel(group.category), 18)} ${progressBar(group.count, maxCategoryCount, barWidth, color)} ${group.count} listings ${colors.dim}${group.units} units ${money(group.value)}${colors.reset}`;
    });

    const funnel = [
      ['catalog', products.length],
      ['saved', this.savedSkus.size],
      ['compare', this.compareSkus.size],
      ['cart items', this.cart?.itemCount || 0],
      ['orders', this.orders.length],
      ['returns', this.returns.length],
    ];
    const maxFunnel = Math.max(1, ...funnel.map(([, value]) => value));
    const funnelLines = funnel.map(([label, value], index) => {
      const color = [colors.cyan, colors.magenta, colors.yellow, colors.green, colors.blue][index % 5];
      return `${pad(label, 12)} ${progressBar(value, maxFunnel, Math.max(12, Math.min(28, Math.floor(width / 4))), color)} ${value}`;
    });

    const dealLines = this.dealRadarProducts(5).map((product, index) => {
      const discount = discountPercent(product);
      const deal = discount ? badge(`${discount}% off`, colors.red) : badge('verified', colors.green);
      return `${index + 1}. ${truncate(product.shortTitle || product.title, 24)} ${deal} ${colors.yellow}${money(product.price, product.currency)}${colors.reset} ${sparkline(productSignalProfile(product), colors.cyan)}`;
    });
    const promoLines = this.activePromotionLines(5);
    const alertLines = this.priceAlertEntries().slice(0, 5).map((entry) => {
      const product = entry.product;
      const title = product?.shortTitle || product?.title || entry.title || entry.sku;
      const state = entry.triggered ? badge('target hit', colors.red) : badge('watching', colors.blue);
      const current = Number.isFinite(entry.currentPrice) ? money(entry.currentPrice, entry.currency) : 'unknown';
      return `${state} ${truncate(title, 26)} ${colors.dim}${entry.sku}${colors.reset} ${current} -> ${money(entry.targetPrice, entry.currency)}`;
    });
    const riskLines = this.lowStockProducts(5).map((product) => {
      const color = Number(product.stock || 0) <= 5 ? colors.red : colors.yellow;
      return `${color}${pad(`${product.stock} left`, 8)}${colors.reset} ${truncate(product.shortTitle || product.title, 28)} ${colors.dim}${product.sku}${colors.reset}`;
    });
    const fulfillmentItems = [...this.orders, ...this.sellerOrders];
    const statusCounts = countBy(fulfillmentItems, (order) => order.status || 'unknown');
    const fulfillmentStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
    const maxStatus = Math.max(1, ...fulfillmentStatuses.map((status) => statusCounts.get(status) || 0));
    const fulfillmentLines = fulfillmentStatuses.map((status) => {
      const value = statusCounts.get(status) || 0;
      return `${pad(status, 12)} ${progressBar(value, maxStatus, Math.max(10, Math.min(22, Math.floor(width / 5))), statusColor(status))} ${value}`;
    });

    const eventCounts = countBy(this.events, (event) => String(event.eventType || 'event').split('.')[0]);
    const eventLines = Array.from(eventCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([event, value]) => `${pad(event, 14)} ${progressBar(value, Math.max(1, this.events.length), Math.max(10, Math.min(22, Math.floor(width / 5))), colors.magenta)} ${value}`);

    const left = [
      ...box('Demand + Inventory', categoryLines.length ? categoryLines : ['No catalog data loaded.'], width >= 118 ? Math.floor(width * 0.56) : width, colors.cyan),
      '',
      ...box('Buying Funnel', funnelLines, width >= 118 ? Math.floor(width * 0.56) : width, colors.green),
    ];
    const rightWidth = width >= 118 ? Math.max(40, width - Math.floor(width * 0.56) - 2) : width;
    const bundleLines = this.bundleEntries(4).map((bundle) => this.bundleLine(bundle, rightWidth));
    const supportLines = this.supportQueue(5).map((entry) => this.supportCaseLine(entry, rightWidth));
    const right = [
      ...box('Deal Radar', dealLines.length ? dealLines : ['No deal candidates yet.'], rightWidth, colors.yellow),
      '',
      ...box('Bundle Planner', bundleLines.length ? bundleLines : ['No curated bundles available.'], rightWidth, colors.cyan),
      '',
      ...box('Promotion Desk', promoLines.length ? promoLines : ['No active promotions seeded yet.'], rightWidth, colors.green),
      '',
      ...box('Price Alerts', alertLines.length ? alertLines : ['No price alerts yet. Press ! on a product or ask the agent to watch a price.'], rightWidth, colors.blue),
      '',
      ...box('Inventory Risk', riskLines.length ? riskLines : ['No low-stock listings in the current catalog.'], rightWidth, colors.red),
      '',
      ...box('Support Queue', supportLines.length ? supportLines : ['No support cases yet. Press S on a product/order or ask the agent to open one.'], rightWidth, colors.cyan),
      '',
      ...box('Fulfillment Health', fulfillmentLines, rightWidth, colors.green),
      '',
      ...box('Audit Mix', eventLines.length ? eventLines : ['No audit events yet.'], rightWidth, colors.magenta),
    ];

    if (width >= 118) {
      lines.push(...joinColumns(left, right, 2));
      return;
    }

    lines.push(...left);
    lines.push('');
    lines.push(...right);
  }

  renderCatalog(lines, width) {
    const totalInventory = this.products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
    const selectedProduct = this.products[this.selected];
    const triggeredAlertCount = this.triggeredPriceAlerts().length;
    const openSupport = this.openSupportCases().length;
    const filtersActive = Boolean(this.query) || this.category !== 'all' || this.sort !== 'featured';
    const filterHint = this.query
      ? `Filtered by "${this.query}"${filtersActive ? ' · z clears all filters' : ''}`
      : filtersActive
        ? `Filters active · z clears all filters`
        : 'Press / to search catalog. Press n to create a seller listing.';
    lines.push(...box('Marketplace Command Center', [
      `${badge(`${this.products.length} listings`, colors.cyan)} ${badge(`${totalInventory} units`, colors.green)} ${badge(`${this.priceAlerts.length} alerts`, colors.blue)} ${badge(`${triggeredAlertCount} target hits`, triggeredAlertCount ? colors.red : colors.gray)} ${badge(`${this.orders.length} orders`, colors.magenta)} ${badge(`${openSupport} support`, openSupport ? colors.yellow : colors.gray)} ${badge(`${this.events.length} events`, colors.yellow)}`,
      `${colors.bold}Search, compare, buy, list, fulfill, and audit directly inside Ghostty.${colors.reset}`,
      `${colors.dim}${filterHint}${colors.reset}`,
      `${segmentedRail(categoryFilters, this.category, categoryLabel)}`,
      `${colors.dim}Sort ${sortLabel(this.sort)} | Saved ${this.savedProducts.length} | Compare ${this.compareSkus.size}/3${colors.reset}`,
    ], width, colors.blue));
    lines.push('');

    const recentProducts = this.recentlyViewedProducts().filter((p) => p.sku !== selectedProduct?.sku);
    if (recentProducts.length > 0) {
      const chips = recentProducts.slice(0, 6).map((p) => {
        const title = p.shortTitle || p.title;
        return `${colors.dim}${truncate(title, 18)}${colors.reset} ${colors.dim}${p.sku}${colors.reset} ${colors.yellow}${money(p.price, p.currency)}${colors.reset}`;
      });
      lines.push(...box('Recently viewed', [chips.join(`  ${colors.gray}·${colors.reset}  `)], width, colors.gray));
      lines.push('');
    }

    const hotDeals = this.marketplaceProducts()
      .filter((p) => discountPercent(p) >= 10 && p.sku !== selectedProduct?.sku)
      .sort((a, b) => discountPercent(b) - discountPercent(a))
      .slice(0, 5);
    if (hotDeals.length > 0) {
      const chips = hotDeals.map((p) => {
        const title = p.shortTitle || p.title;
        const pct = discountPercent(p);
        return `${badge(`-${pct}%`, colors.red)} ${truncate(title, 18)} ${colors.yellow}${money(p.price, p.currency)}${colors.reset} ${colors.dim}was ${money(p.listPrice, p.currency)}${colors.reset}`;
      });
      lines.push(...box('Hot deals today', [chips.join(`  ${colors.gray}·${colors.reset}  `)], width, colors.red));
      lines.push('');
    }

    const triggeredAlerts = this.triggeredPriceAlerts();
    if (triggeredAlerts.length > 0) {
      const alertRows = triggeredAlerts.slice(0, 3).map((entry) => {
        const product = entry.product;
        const title = product?.shortTitle || product?.title || entry.sku;
        const current = Number.isFinite(entry.currentPrice) ? money(entry.currentPrice, entry.currency) : 'unknown';
        const target = money(entry.targetPrice, entry.currency);
        const savings = Number.isFinite(entry.distance) ? money(Math.abs(entry.distance), entry.currency) : null;
        return `${badge('TARGET HIT', colors.red)} ${colors.bold}${truncate(title, Math.max(20, width - 70))}${colors.reset} ${colors.dim}${entry.sku}${colors.reset} · ${colors.yellow}${current}${colors.reset} ≤ ${target}${savings ? ` (${colors.green}${savings} under${colors.reset})` : ''}`;
      });
      const overflow = triggeredAlerts.length - alertRows.length;
      if (overflow > 0) alertRows.push(`${colors.dim}+${overflow} more target${overflow === 1 ? '' : 's'} hit — open insights for the full list${colors.reset}`);
      lines.push(...box('Price alerts triggered', alertRows, width, colors.red));
      lines.push('');
    }

    if (this.products.length === 0) {
      const activeBits = [];
      if (this.query) activeBits.push(`query "${this.query}"`);
      if (this.category !== 'all') activeBits.push(`department ${categoryLabel(this.category)}`);
      const activeDesc = activeBits.length ? activeBits.join(' + ') : 'current filters';
      lines.push(...box('No matches', [
        `${colors.bold}Nothing in the catalog matched ${activeDesc}.${colors.reset}`,
        `Press ${colors.yellow}z${colors.reset} to clear all filters · ${colors.yellow}/${colors.reset} to refine the search · ${colors.yellow}f${colors.reset} to cycle department.`,
        `${colors.dim}9 marketplace listings are loaded total. Verified deals and bundles are still available — try "bundles" from the agent palette.${colors.reset}`,
      ], width, colors.yellow));
      return;
    }

    if (selectedProduct) {
      const artWidth = width >= 110 ? 28 : 18;
      const infoWidth = Math.max(24, width - artWidth - 8);
      const art = productArt(selectedProduct, artWidth, 8);
      const spotlight = [
        `${colors.bold}${truncate(selectedProduct.title, infoWidth)}${colors.reset}`,
        `${colors.dim}${selectedProduct.seller} | ${selectedProduct.categoryName} | ${selectedProduct.sku}${colors.reset}`,
        `${priceLine(selectedProduct)} ${stars(selectedProduct.rating)} ${colors.dim}${selectedProduct.reviews || 0} reviews${colors.reset}`,
        `${selectedProduct.stock > 10 ? colors.green : colors.yellow}${selectedProduct.stock} available${colors.reset}  ${selectedProduct.delivery}`,
        ...wrapText(selectedProduct.description, infoWidth, 3),
      ];
      lines.push(...box('Spotlight', joinColumns(art, spotlight, 3), width, colors.yellow));
      lines.push('');
    }

    const cardWidth = width;
    const windowSize = Math.max(2, Math.min(4, Math.floor((process.stdout.rows || 36) / 9)));
    const indices = this.windowIndices(this.products.length, this.selected, windowSize, { skipSelected: Boolean(selectedProduct) });
    lines.push(this.viewportLine(indices, this.products.length, this.selected, width, 'listing'));
    lines.push('');
    for (let position = 0; position < indices.length; position += 1) {
      const index = indices[position];
      const alertStatus = this.priceAlertStatus(this.products[index]);
      const product = {
        ...this.products[index],
        __saved: this.savedSkus.has(this.products[index].sku),
        __compare: this.compareSkus.has(this.products[index].sku),
        __priceAlert: Boolean(alertStatus),
        __priceAlertTriggered: Boolean(alertStatus?.triggered),
      };
      lines.push(...productCard(product, cardWidth, index === this.selected));
      if (position < indices.length - 1) lines.push('');
    }

    this.renderCompareTray(lines, width);
  }

  renderSaved(lines, width) {
    const triggeredAlertCount = this.triggeredPriceAlerts().length;
    const filtersActive = Boolean(this.query) || this.category !== 'all' || this.sort !== 'featured';
    lines.push(...box('Saved Items', [
      `${badge(`${this.savedProducts.length} saved`, colors.magenta)} ${badge(`${this.priceAlerts.length} alerts`, colors.blue)} ${badge(`${triggeredAlertCount} target hits`, triggeredAlertCount ? colors.red : colors.gray)} ${badge(`sort ${sortLabel(this.sort)}`, colors.yellow)}`,
      `${segmentedRail(categoryFilters, this.category, categoryLabel)}`,
      `${colors.dim}Saved products and deal-watch targets are stored locally beside the embedded iCommerce database.${filtersActive ? ' Press z to clear filters.' : ''}${colors.reset}`,
    ], width, colors.magenta));
    lines.push('');
    if (this.savedProducts.length === 0) {
      lines.push(...box('No saved products', [
        'Go to catalog or product detail and press w to save products here.',
        'Press ! on a product to create a deal-watch target even before saving it.',
      ], width, colors.yellow));
      return;
    }

    const windowSize = Math.max(2, Math.min(4, Math.floor((process.stdout.rows || 36) / 9)));
    const indices = this.windowIndices(this.savedProducts.length, this.selected, windowSize);
    lines.push(this.viewportLine(indices, this.savedProducts.length, this.selected, width, 'saved item'));
    lines.push('');
    for (let position = 0; position < indices.length; position += 1) {
      const index = indices[position];
      const alertStatus = this.priceAlertStatus(this.savedProducts[index]);
      const product = {
        ...this.savedProducts[index],
        __saved: true,
        __compare: this.compareSkus.has(this.savedProducts[index].sku),
        __priceAlert: Boolean(alertStatus),
        __priceAlertTriggered: Boolean(alertStatus?.triggered),
      };
      lines.push(...productCard(product, width, index === this.selected));
      if (position < indices.length - 1) lines.push('');
    }
    this.renderCompareTray(lines, width);
  }

  renderCompareTray(lines, width) {
    if (this.compareSkus.size === 0) return;
    const products = this.products.filter((product) => this.compareSkus.has(product.sku));
    if (products.length === 0) return;
    lines.push('');
    const colWidth = Math.max(22, Math.floor((width - 8) / Math.min(3, products.length)));
    const rows = [
      products.map((product) => `${colors.bold}${truncate(product.shortTitle || product.title, colWidth)}${colors.reset}`),
      products.map((product) => truncate(priceLine(product), colWidth)),
      products.map((product) => `${stars(product.rating)} ${colors.dim}${product.reviews || 0}${colors.reset}`),
      products.map((product) => `${product.stock > 10 ? colors.green : colors.yellow}${product.stock} available${colors.reset}`),
      products.map((product) => truncate(product.seller, colWidth)),
    ].map((row) => row.map((cell) => pad(cell, colWidth)).join('  '));
    lines.push(...box('Compare Tray', rows, width, colors.yellow));
  }

  renderReviewPanel(lines, product, width) {
    const stats = this.reviewStats(product);
    const reviews = this.reviewsForProduct(product).slice(0, 3);
    const maxBucket = Math.max(1, ...Array.from(stats.histogram.values()));
    const histogram = [5, 4, 3, 2, 1].map((rating) => {
      const count = stats.histogram.get(rating) || 0;
      return `${rating} ${colors.yellow}★${colors.reset} ${progressBar(count, maxBucket, Math.max(10, Math.min(20, Math.floor(width / 6))), rating >= 4 ? colors.green : rating === 3 ? colors.yellow : colors.red)} ${count}`;
    });
    const reviewLines = reviews.flatMap((review) => [
      `${stars(review.rating)} ${colors.bold}${truncate(review.title, Math.max(20, width - 18))}${colors.reset} ${review.verified ? badge('verified', colors.green) : ''}`,
      `${colors.dim}${truncate(`${review.author || 'Buyer'} | ${review.source === 'ghostty-tui' ? 'Ghostty TUI' : 'Marketplace'} | ${review.createdAt?.slice(0, 10) || ''}`, Math.max(20, width - 8))}${colors.reset}`,
      ...wrapText(review.body, Math.max(20, width - 8), 2),
    ]);
    lines.push(...box('Reviews + Buyer Trust', [
      `${stars(stats.average)} ${colors.bold}${stats.average.toFixed(1)}/5${colors.reset} ${colors.dim}${stats.count} reviews | ${stats.localCount} local TUI${colors.reset} ${badge('press R to write', colors.magenta)}`,
      ...histogram,
      '',
      ...reviewLines.slice(0, 10),
    ], width, colors.magenta));
  }

  renderPriceAlertPanel(lines, product, width) {
    const status = this.priceAlertStatus(product);
    const suggestedTarget = Math.max(1, Math.floor(Number(product.price || 0) * 0.92));
    if (!status) {
      lines.push(...box('Deal Watch', [
        `${badge('not watching', colors.gray)} Current ${money(product.price, product.currency)} | suggested target ${money(suggestedTarget, product.currency)}`,
        `${colors.dim}Press ! to create an alert, or ask: watch price selected below ${suggestedTarget}.${colors.reset}`,
      ], width, colors.blue));
      return;
    }

    const distance = Math.max(0, status.distance);
    const state = status.triggered
      ? `${badge('target hit', colors.red)} current price is at or below target`
      : `${badge('watching', colors.blue)} ${money(distance, product.currency)} above target`;
    lines.push(...box('Deal Watch', [
      `${state}`,
      `Current ${colors.yellow}${money(status.currentPrice, product.currency)}${colors.reset} | Target ${colors.bold}${money(status.targetPrice, product.currency)}${colors.reset}`,
      `${colors.dim}Created ${status.alert.createdAt?.slice(0, 10) || 'unknown'} | Updated ${status.alert.updatedAt?.slice(0, 10) || 'unknown'} | Press ! to edit.${colors.reset}`,
    ], width, status.triggered ? colors.red : colors.blue));
  }

  renderBundlePanel(lines, product, width) {
    const bundles = this.bundlesForProduct(product, 3);
    if (bundles.length === 0) return;
    const rows = bundles.map((bundle, index) => {
      const products = bundle.products
        .filter((entry) => entry.sku !== product.sku)
        .map((entry) => entry.shortTitle || entry.title)
        .join(' + ');
      const action = index === 0 ? `${badge('press B', colors.yellow)} ` : '';
      const promo = bundle.promoCode ? `${badge(bundle.promoCode, colors.green)} ` : '';
      return `${action}${promo}${colors.bold}${truncate(bundle.title, 24)}${colors.reset} ${colors.yellow}${money(bundle.subtotal)}${colors.reset} ${colors.dim}${truncate(products || bundle.description, Math.max(20, width - 58))}${colors.reset}`;
    });
    lines.push(...box('Frequently Bought Together', [
      `${badge(`${bundles.length} curated kits`, colors.cyan)} ${colors.dim}Bundles add all available items and apply the kit coupon when possible.${colors.reset}`,
      ...rows,
    ], width, colors.cyan));
  }

  renderSupportPanel(lines, width, { order = null, product = null } = {}) {
    const cases = order ? this.supportCasesForOrder(order) : product ? this.supportCasesForProduct(product) : this.supportQueue(4);
    const target = order?.orderNumber || product?.sku || 'marketplace';
    const open = cases.filter((entry) => !['resolved', 'closed'].includes(String(entry.status || '').toLowerCase())).length;
    const body = cases.length
      ? [
          `${badge(`${cases.length} case${cases.length === 1 ? '' : 's'}`, colors.cyan)} ${badge(`${open} open`, open ? colors.yellow : colors.green)} ${colors.dim}Target ${target}${colors.reset}`,
          ...cases.slice(0, 4).map((entry) => this.supportCaseLine(entry, width)),
        ]
      : [
          `${badge('no open cases', colors.green)} ${colors.dim}Target ${target}${colors.reset}`,
          `${colors.dim}Press S to contact support, or ask the agent: open support selected delayed.${colors.reset}`,
        ];
    lines.push(...box('Support Concierge', body, width, open ? colors.yellow : colors.cyan));
  }

  renderProduct(lines, width) {
    const product = this.detailProduct;
    if (!product) {
      lines.push('No product selected.');
      return;
    }
    const artWidth = width >= 110 ? 34 : 22;
    const infoWidth = Math.max(30, width - artWidth - 8);
    const art = productArt(product, artWidth, 12);
    const saved = this.savedSkus.has(product.sku);
    const compared = this.compareSkus.has(product.sku);
    const alertStatus = this.priceAlertStatus(product);
    const info = [
      `${colors.bold}${product.title}${colors.reset}`,
      `${colors.dim}${product.seller} | ${product.sku} | ${product.categoryName}${colors.reset}`,
      `${priceLine(product)}  ${stars(product.rating)}  ${badge(product.condition || 'new', colors.green)}`,
      `${product.stock > 10 ? colors.green : colors.yellow}${product.stock} available${colors.reset} | ${product.delivery}`,
      `${saved ? badge('saved', colors.magenta) : badge('press w to save', colors.cyan)} ${compared ? badge('compare tray', colors.yellow) : badge('press m to compare', colors.gray)} ${alertStatus ? badge(alertStatus.triggered ? 'target hit' : 'price alert', alertStatus.triggered ? colors.red : colors.blue) : badge('press ! to watch', colors.gray)}`,
      '',
      ...wrapText(product.description, infoWidth, 4),
      '',
      `${colors.bold}Marketplace assurances${colors.reset}`,
      `${badge(product.returnWindow || 'Returns', colors.cyan)} ${badge(product.fulfillment || 'Fulfillment', colors.magenta)}`,
    ];
    lines.push(...box('Product Detail', joinColumns(art, info, 3), width, colors.yellow));
    lines.push('');
    const bullets = (product.bullets || []).slice(0, 5).map((bullet) => `${colors.green}◆${colors.reset} ${bullet}`);
    lines.push(...box('Why buyers choose it', bullets, width, colors.green));
    lines.push('');
    const buyBox = [
      `${colors.bold}${money(product.price, product.currency)}${colors.reset} today  ${discountPercent(product) ? badge(`${discountPercent(product)}% marketplace deal`, colors.red) : badge('verified price', colors.green)}`,
      `${product.stock > 0 ? colors.green : colors.red}${product.stock > 0 ? 'Ready to add to cart' : 'Out of stock'}${colors.reset}  ${colors.dim}${product.fulfillment || 'Seller fulfilled'}${colors.reset}`,
      `${colors.dim}Return window: ${product.returnWindow || 'Seller policy'} | Press ${colors.yellow}a${colors.reset}${colors.dim} to add, ${colors.yellow}P${colors.reset}${colors.dim} to Buy Now.${colors.reset}`,
    ];
    lines.push(...box('Buy Box', buyBox, width, product.stock > 0 ? colors.yellow : colors.red));
    lines.push('');
    this.renderSupportPanel(lines, width, { product });
    lines.push('');
    this.renderBundlePanel(lines, product, width);
    lines.push('');
    this.renderPriceAlertPanel(lines, product, width);
    lines.push('');
    this.renderReviewPanel(lines, product, width);
    lines.push('');
    const specLines = Object.entries(product.specs || {}).map(([key, value]) => `${colors.dim}${pad(key, 18)}${colors.reset} ${value}`);
    lines.push(...box('Specifications', specLines.slice(0, 8), width, colors.cyan));
    this.renderCompareTray(lines, width);
  }

  renderCart(lines, width) {
    const coupon = this.cart?.couponCode ? this.promotionByCode(this.cart.couponCode) : null;
    lines.push(...box('Cart and Checkout', [
      `${badge('Server-priced', colors.green)} ${badge('Embedded iCommerce cart', colors.cyan)} ${badge(`${this.promotions.length} promos`, colors.green)} ${badge('Simulated USDC capture', colors.yellow)}`,
      `${colors.dim}Adjust quantities, apply coupons, remove items, or complete checkout without leaving Ghostty.${colors.reset}`,
    ], width, colors.green));
    lines.push('');
    if (!this.cart || this.cart.items.length === 0) {
      lines.push(...box('Empty Cart', [
        'Your cart is empty.',
        'Go to catalog and press a to add products.',
        ...this.activePromotionLines(3),
      ], width, colors.yellow));
      return;
    }
    const itemCount = this.cart.items.length;
    const cartWindowSize = Math.max(1, Math.min(4, Math.floor((process.stdout.rows || 36) / 9)));
    const indices = this.windowIndices(itemCount, this.selected, cartWindowSize);
    lines.push(this.viewportLine(indices, itemCount, this.selected, width, 'cart item'));
    lines.push('');
    for (let position = 0; position < indices.length; position += 1) {
      const index = indices[position];
      const item = this.cart.items[index];
      const art = productArt({ sku: item.sku, category: 'supply-chain' }, 10, 4);
      const info = [
        `${colors.bold}${truncate(item.name, Math.max(24, width - 20))}${colors.reset}`,
        `${colors.dim}${item.sku}${colors.reset}`,
        `Qty ${colors.bold}${item.quantity}${colors.reset}  Each ${money(item.unitPrice)}  Total ${colors.yellow}${money(item.total)}${colors.reset}${item.discountAmount ? `  ${colors.green}-${money(item.discountAmount)} discount${colors.reset}` : ''}`,
        index === this.selected ? `${colors.dim}+/- quantity | x remove${colors.reset}` : '',
      ];
      lines.push(...box(index === this.selected ? 'Selected cart item' : 'Cart item', joinColumns(art, info, 2), width, index === this.selected ? colors.yellow : colors.cyan));
      if (position < indices.length - 1) lines.push('');
    }
    const discountAmount = Number(this.cart.discountAmount || 0);
    const bar = progressBar(this.cart.grandTotal, Math.max(1, this.cart.subtotal + this.cart.shippingAmount + this.cart.taxAmount), Math.min(32, Math.floor(width / 3)), discountAmount > 0 ? colors.green : colors.yellow);
    const bundleRecommendations = this.cartBundleRecommendations(3);
    lines.push(...box('Order Summary', [
      `Items ${this.cart.itemCount}  Subtotal ${money(this.cart.subtotal)}  Shipping ${this.cart.shippingAmount ? money(this.cart.shippingAmount) : 'Free'}`,
      discountAmount > 0
        ? `Coupon ${colors.bold}${this.cart.couponCode || coupon?.code || 'applied'}${colors.reset} ${coupon ? `${promotionValueLabel(coupon)} ` : ''}${colors.green}-${money(discountAmount, this.cart.currency)}${colors.reset}`
        : `${colors.dim}No coupon applied. Press C or ask the agent: apply promo GHOSTTY10.${colors.reset}`,
      `Tax ${money(this.cart.taxAmount)}  Total ${colors.bold}${colors.yellow}${money(this.cart.grandTotal)}${colors.reset}`,
      `${bar} ${colors.dim}ready for checkout${colors.reset}`,
    ], width, colors.yellow));
    lines.push('');
    lines.push(...box('Recommended Kits', bundleRecommendations.length ? bundleRecommendations.map((bundle) => {
      const missing = bundle.missingProducts?.length
        ? `add ${bundle.missingProducts.map((product) => product.shortTitle || product.title).join(' + ')}`
        : bundle.description;
      return `${this.bundleLine(bundle, width)} ${colors.dim}${truncate(missing, Math.max(18, width - 70))}${colors.reset}`;
    }) : ['No kit recommendations for the current cart.'], width, colors.cyan));
    lines.push('');
    const promoLines = this.activePromotionLines(4);
    lines.push(...box('Promotion Wallet', promoLines.length ? promoLines : ['No active promotions available.'], width, colors.green));
  }

  renderOrders(lines, width) {
    const total = this.orders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
    const inTransit = this.orders.filter((order) => {
      const tracking = this.trackingForOrder(order);
      return tracking && !tracking.delivered && !tracking.cancelled && tracking.currentIndex >= 2;
    }).length;
    const openSupport = this.openSupportCases().length;
    lines.push(...box('Buyer Orders', [
      `${badge(`${this.orders.length} orders`, colors.cyan)} ${badge(`${inTransit} in transit`, inTransit ? colors.blue : colors.gray)} ${badge(`${this.returns.length} returns`, colors.magenta)} ${badge(`${openSupport} support`, openSupport ? colors.yellow : colors.gray)} ${badge(`${money(total)} spend`, colors.yellow)}`,
      `${colors.dim}Open an order to view items, tracking, payment capture, return cases, support, and audit activity.${colors.reset}`,
    ], width, colors.magenta));
    lines.push('');
    if (this.orders.length === 0) {
      lines.push(...box('No orders yet', [
        'Add a product (catalog → a), then press c on the cart to run a simulated checkout.',
        'Each completed checkout appears here with tracking, payment capture, returns, and audit trail.',
        `${colors.dim}Or ask the agent: "checkout demo" once a product is in the cart.${colors.reset}`,
      ], width, colors.yellow));
      return;
    }
    const windowSize = Math.max(2, Math.min(5, Math.floor((process.stdout.rows || 36) / 7)));
    const indices = this.windowIndices(this.orders.length, this.selected, windowSize);
    lines.push(this.viewportLine(indices, this.orders.length, this.selected, width, 'order'));
    lines.push('');
    for (let position = 0; position < indices.length; position += 1) {
      const index = indices[position];
      const order = this.orders[index];
      const itemNames = order.items.map((item) => `${item.quantity}x ${item.name}`).join(', ');
      const returnCount = this.returns.filter((entry) => entry.orderId === order.id).length;
      const supportCount = this.supportCasesForOrder(order).filter((entry) => !['resolved', 'closed'].includes(String(entry.status || '').toLowerCase())).length;
      const tracking = this.trackingForOrder(order);
      lines.push(...box(index === this.selected ? 'Selected order' : 'Order', [
        `${colors.bold}${order.orderNumber}${colors.reset} ${statusGlyph(order.status)} ${badge(order.paymentStatus, colors.green)}`,
        `${money(order.totalAmount, order.currency)}  ${colors.dim}${order.fulfillmentStatus}${order.trackingNumber ? ` | ${order.trackingNumber}` : ''}${colors.reset} ${returnCount ? badge(`${returnCount} return`, colors.magenta) : ''} ${supportCount ? badge(`${supportCount} support`, colors.yellow) : ''}`,
        `${badge(tracking.stateLabel, tracking.delivered ? colors.green : tracking.cancelled ? colors.red : colors.blue)} ${tracking.carrier} ${colors.dim}${tracking.trackingNumber}${colors.reset}${tracking.etaAt ? ` | ETA ${shortDate(tracking.etaAt)}` : ''}`,
        this.trackingRail(tracking, width),
        truncate(itemNames, Math.max(20, width - 8)),
      ], width, index === this.selected ? colors.yellow : colors.cyan));
      if (position < indices.length - 1) lines.push('');
    }
  }

  renderOrderDetail(lines, width) {
    const order = this.detailOrder;
    if (!order) {
      lines.push('No order selected.');
      return;
    }
    const timeline = ['pending', 'confirmed', 'processing', 'shipped', 'delivered'];
    const current = Math.max(0, timeline.indexOf(order.status));
    const tracking = this.trackingForOrder(order);
    const timelineLine = timeline.map((step, index) => {
      const color = index <= current && order.status !== 'cancelled' ? colors.green : colors.gray;
      return `${color}${index <= current ? '●' : '○'} ${step}${colors.reset}`;
    }).join('  ');
    lines.push(...box(order.orderNumber, [
      `${statusGlyph(order.status)}  ${badge(order.paymentStatus, colors.green)}  ${money(order.totalAmount, order.currency)}`,
      `Fulfillment ${order.fulfillmentStatus}${order.trackingNumber ? ` | Tracking ${order.trackingNumber}` : ''}`,
      timelineLine,
    ], width, colors.magenta));
    lines.push('');
    const trackingEvents = tracking.events.map((event) => {
      const color = event.complete ? colors.green : event.current ? colors.yellow : colors.gray;
      const marker = event.complete ? '●' : event.current ? '◐' : '○';
      return `${color}${marker}${colors.reset} ${pad(event.label, 24)} ${colors.dim}${shortDateTime(event.at)} | ${event.location}${colors.reset}`;
    });
    lines.push(...box('Shipment Tracking', [
      `${badge(tracking.stateLabel, tracking.delivered ? colors.green : tracking.cancelled ? colors.red : colors.blue)} ${tracking.carrier} ${colors.dim}${tracking.trackingNumber}${colors.reset}${tracking.etaAt ? ` | ETA ${shortDate(tracking.etaAt)}` : ''}`,
      this.trackingRail(tracking, width),
      ...trackingEvents,
    ], width, colors.blue));
    lines.push('');
    this.renderSupportPanel(lines, width, { order });
    lines.push('');
    lines.push(...box('Items', (order.items || []).map((item) => `${item.quantity} x ${item.name} ${colors.dim}${item.sku}${colors.reset} ${colors.yellow}${money(item.total, order.currency)}${colors.reset}`), width, colors.cyan));
    lines.push('');
    const payment = this.paymentLedger().find((entry) => entry.orderId === order.id);
    lines.push(...box('Payment', payment ? [
      `${colors.bold}${payment.id}${colors.reset} ${statusGlyph(payment.status)} ${badge(payment.provider, colors.cyan)} ${badge(payment.source, colors.gray)}`,
      `${colors.yellow}${money(payment.amount, payment.currency)}${colors.reset} ${colors.dim}${payment.email} | ${payment.capturedAt || payment.createdAt || 'time pending'}${colors.reset}`,
    ] : [
      `${colors.dim}No payment authorization row found. Order payment status is ${order.paymentStatus}.${colors.reset}`,
    ], width, colors.yellow));
    lines.push('');
    const returnCases = this.detailOrderMeta?.returns || this.returns.filter((entry) => entry.orderId === order.id);
    const returnLines = returnCases.length
      ? returnCases.map((entry) => `${colors.bold}${entry.id}${colors.reset} ${statusGlyph(entry.status)} ${returnReasonLabel(entry.reason)} ${colors.dim}${entry.createdAt || ''}${colors.reset}`)
      : [`${colors.dim}No returns yet. Press R to request a return for an order item.${colors.reset}`];
    lines.push(...box('Returns + Refunds', returnLines, width, colors.magenta));
    lines.push('');
    const activity = (this.detailOrderMeta?.auditEvents || []).map((event) => `${colors.green}│${colors.reset} ${event.createdAt}  ${event.message}`);
    lines.push(...box('Marketplace Activity', activity.length ? activity : ['No audit events recorded for this order yet.'], width, colors.green));
  }

  renderPayments(lines, width) {
    const summary = this.paymentSummary();
    const ledger = summary.ledger;
    const refundRisk = ledger.filter((entry) => entry.returnCount > 0).length;
    lines.push(...box('Payments + Refund Readiness', [
      `${badge(`${ledger.length} ledger entries`, colors.cyan)} ${badge(`${money(summary.capturedTotal)} captured`, colors.green)} ${badge(`${money(summary.authorizedTotal)} authorized`, colors.yellow)} ${badge(`${refundRisk} refund review`, refundRisk ? colors.magenta : colors.green)}`,
      `${colors.bold}Simulated USDC authorizations, embedded captures, return exposure, and payment audit context.${colors.reset}`,
      `${colors.dim}Rows combine browser payment authorizations with embedded TUI order captures.${colors.reset}`,
    ], width, colors.yellow));
    lines.push('');
    if (ledger.length === 0) {
      lines.push(...box('No payment activity', [
        'Complete checkout from the cart to create captured payment activity.',
        'Browser checkout authorizations and embedded TUI captures will appear here.',
      ], width, colors.cyan));
      return;
    }

    const statusCounts = countBy(ledger, (entry) => entry.status || 'unknown');
    const statusLines = ['captured', 'authorized', 'voided'].map((status) => {
      const value = statusCounts.get(status) || 0;
      return `${pad(status, 11)} ${progressBar(value, Math.max(1, ledger.length), Math.max(10, Math.min(24, Math.floor(width / 5))), statusColor(status))} ${value}`;
    });
    const returnLines = [
      `Return-linked payments: ${refundRisk}`,
      `Refund exposure: ${money(summary.refundExposure)}`,
      `Captured rows: ${summary.captured.length}`,
      `Voided rows: ${summary.voided.length}`,
    ];

    if (width >= 118) {
      const leftWidth = Math.floor(width * 0.52);
      const rightWidth = Math.max(36, width - leftWidth - 2);
      lines.push(...joinColumns(
        box('Payment Status Mix', statusLines, leftWidth, colors.green),
        box('Refund Readiness', returnLines, rightWidth, colors.magenta),
        2,
      ));
      lines.push('');
    } else {
      lines.push(...box('Payment Status Mix', statusLines, width, colors.green));
      lines.push('');
      lines.push(...box('Refund Readiness', returnLines, width, colors.magenta));
      lines.push('');
    }

    const windowSize = Math.max(3, Math.min(7, Math.floor((process.stdout.rows || 36) / 5)));
    const indices = this.windowIndices(ledger.length, this.selected, windowSize);
    lines.push(this.viewportLine(indices, ledger.length, this.selected, width, 'payment'));
    lines.push('');
    for (let position = 0; position < indices.length; position += 1) {
      const index = indices[position];
      const payment = ledger[index];
      const accent = index === this.selected ? colors.yellow : statusColor(payment.status);
      lines.push(...box(index === this.selected ? 'Selected payment' : 'Payment', [
        `${colors.bold}${payment.id}${colors.reset} ${statusGlyph(payment.status)} ${badge(payment.provider, colors.cyan)} ${badge(payment.source, colors.gray)}`,
        `${colors.yellow}${money(payment.amount, payment.currency)}${colors.reset}  ${colors.dim}${payment.orderNumber} | ${payment.email}${colors.reset}`,
        `${colors.dim}Created ${payment.createdAt || 'unknown'}${payment.capturedAt ? ` | Captured ${payment.capturedAt}` : ''}${colors.reset}`,
        `${payment.returnCount ? badge(`${payment.returnCount} return case`, colors.magenta) : badge('no return cases', colors.green)} ${payment.refundCount ? badge(`${payment.refundCount} refund event`, colors.yellow) : ''}`,
      ], width, accent));
      if (position < indices.length - 1) lines.push('');
    }
  }

  renderSeller(lines, width) {
    const sellerRevenue = this.sellerOrders.reduce(
      (sum, order) => sum + order.items.reduce((itemSum, item) => itemSum + Number(item.total || 0), 0),
      0,
    );
    const open = this.sellerOrders.filter((order) => !['cancelled', 'delivered'].includes(order.status)).length;
    lines.push(...box('Seller Command Center', [
      `${badge(`${this.sellerOrders.length} seller orders`, colors.cyan)} ${badge(`${open} open`, colors.yellow)} ${badge(`${money(sellerRevenue)} seller GMV`, colors.green)}`,
      `${colors.dim}Confirm, process, ship, deliver, or cancel seller-owned orders from the embedded iCommerce engine.${colors.reset}`,
    ], width, colors.green));
    lines.push('');
    if (this.sellerOrders.length === 0) {
      lines.push(...box('No seller queue yet', [
        'Create a listing with n, buy it from catalog, then fulfill it here.',
        'Seller orders are filtered to SKUs created from this Ghostty marketplace session.',
      ], width, colors.yellow));
      return;
    }
    const windowSize = Math.max(2, Math.min(5, Math.floor((process.stdout.rows || 36) / 7)));
    const indices = this.windowIndices(this.sellerOrders.length, this.selected, windowSize);
    lines.push(this.viewportLine(indices, this.sellerOrders.length, this.selected, width, 'fulfillment'));
    lines.push('');
    for (let position = 0; position < indices.length; position += 1) {
      const index = indices[position];
      const order = this.sellerOrders[index];
      const orderTotal = order.items.reduce((sum, item) => sum + Number(item.total || 0), 0);
      const items = order.items.map((item) => `${item.quantity}x ${item.name}`).join(', ');
      const nextAction = order.status === 'pending'
        ? 'c confirm'
        : order.status === 'confirmed'
          ? 'p process'
          : order.status === 'processing'
            ? 's ship'
            : order.status === 'shipped'
              ? 'd deliver'
              : 'no action';
      lines.push(...box(index === this.selected ? 'Selected fulfillment' : 'Fulfillment', [
        `${colors.bold}${order.orderNumber}${colors.reset} ${statusGlyph(order.status)} ${colors.dim}${order.fulfillmentStatus}${colors.reset}`,
        `${money(orderTotal, order.currency)}  ${order.items.length} item${order.items.length === 1 ? '' : 's'}  ${badge(nextAction, colors.yellow)}`,
        `${colors.dim}${truncate(items, Math.max(20, width - 8))}${colors.reset}`,
        order.trackingNumber ? `Tracking ${order.trackingNumber}` : `${colors.dim}No tracking yet${colors.reset}`,
      ], width, index === this.selected ? colors.yellow : colors.cyan));
      if (position < indices.length - 1) lines.push('');
    }
  }

  renderInventory(lines, width) {
    const products = this.inventoryProducts();
    const totalUnits = products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
    const catalogValue = products.reduce((sum, product) => sum + Number(product.stock || 0) * Number(product.price || 0), 0);
    const lowStock = products.filter((product) => Number(product.stock || 0) <= 12).length;
    const sellerOwned = products.filter((product) => product.seller === 'Ghostty Seller').length;
    lines.push(...box('Inventory Operations', [
      `${badge(`${products.length} SKUs`, colors.cyan)} ${badge(`${totalUnits} units`, colors.green)} ${badge(`${lowStock} low stock`, lowStock ? colors.yellow : colors.green)} ${badge(`${sellerOwned} Ghostty listings`, colors.magenta)}`,
      `${colors.bold}Adjust stock, watch reorder risk, and keep the embedded iCommerce catalog synchronized.${colors.reset}`,
      `${colors.dim}Catalog inventory value ${money(catalogValue)} | Press + to receive 5, - to subtract 1, A for exact adjustment.${colors.reset}`,
    ], width, colors.green));
    lines.push('');
    if (products.length === 0) {
      lines.push(...box('No inventory loaded', [
        'Refresh the marketplace or create a listing to populate inventory.',
        'Inventory is read from the embedded StateSet iCommerce engine.',
      ], width, colors.yellow));
      return;
    }

    const maxStock = Math.max(1, ...products.map((product) => Number(product.stock || 0)));
    const windowSize = Math.max(4, Math.min(8, Math.floor((process.stdout.rows || 36) / 5)));
    const indices = this.windowIndices(products.length, this.selected, windowSize);
    lines.push(this.viewportLine(indices, products.length, this.selected, width, 'SKU'));
    lines.push('');
    for (let position = 0; position < indices.length; position += 1) {
      const index = indices[position];
      const product = products[index];
      const stock = Number(product.stock || 0);
      const riskColor = stock <= 0 ? colors.red : stock <= 12 ? colors.yellow : colors.green;
      const value = stock * Number(product.price || 0);
      const barWidth = Math.max(12, Math.min(30, Math.floor(width / 4)));
      lines.push(...box(index === this.selected ? 'Selected inventory' : 'Inventory', [
        `${colors.bold}${truncate(product.shortTitle || product.title, Math.max(20, width - 38))}${colors.reset} ${colors.dim}${product.sku}${colors.reset}`,
        `${riskColor}${stock} available${colors.reset} ${progressBar(stock, maxStock, barWidth, riskColor)} ${colors.yellow}${money(value, product.currency)} value${colors.reset}`,
        `${colors.dim}${product.seller} | ${product.categoryName} | Unit ${money(product.price, product.currency)} | ${product.delivery || 'delivery policy pending'}${colors.reset}`,
      ], width, index === this.selected ? colors.yellow : riskColor));
      if (position < indices.length - 1) lines.push('');
    }
  }

  renderEvents(lines, width) {
    const filtered = this.filteredEvents();
    const filterActive = this.eventsTypeFilter && this.eventsTypeFilter !== 'all';
    const filterBadge = filterActive
      ? badge(`filter ${this.eventsTypeFilter}.*`, colors.yellow)
      : badge('no filter', colors.gray);
    lines.push(...box('Audit / VES Event Stream', [
      `${badge(`${filtered.length}/${this.events.length} events`, colors.cyan)} ${filterBadge} ${badge('order provenance', colors.green)} ${badge('payment capture', colors.yellow)}`,
      `${colors.dim}The embedded TUI writes local audit events and can also display sequencer-backed events in API mode.${colors.reset}`,
      `${colors.dim}Press f to filter by event type prefix${filterActive ? ' · z to clear the filter' : ''}.${colors.reset}`,
    ], width, colors.magenta));
    lines.push('');
    if (filtered.length === 0) {
      if (filterActive) {
        lines.push(...box('No matching events', [
          `${colors.bold}No "${this.eventsTypeFilter}.*" events in the current stream.${colors.reset}`,
          `Press ${colors.yellow}f${colors.reset} to pick a different filter · ${colors.yellow}z${colors.reset} to clear · ${colors.yellow}r${colors.reset} to refresh.`,
          `${colors.dim}${this.events.length} events total across all types.${colors.reset}`,
        ], width, colors.yellow));
        return;
      }
      lines.push(...box('No events yet', [
        'Marketplace activity (orders, payments, fulfillment, returns, agent actions) writes audit events here.',
        'Any action you take in the TUI — adding to cart, applying a coupon, fulfilling — produces a VES-shaped event.',
        `${colors.dim}Place an order or run a seller fulfillment action to populate the stream.${colors.reset}`,
      ], width, colors.cyan));
      return;
    }
    const windowSize = Math.max(3, Math.min(7, Math.floor((process.stdout.rows || 36) / 5)));
    const indices = this.windowIndices(filtered.length, this.selected, windowSize);
    lines.push(this.viewportLine(indices, filtered.length, this.selected, width, 'event'));
    lines.push('');
    for (let position = 0; position < indices.length; position += 1) {
      const index = indices[position];
      const event = filtered[index];
      const type = event.eventType || event.type || 'event';
      const color = type.includes('payment') ? colors.yellow : type.includes('support') ? colors.cyan : type.includes('ship') ? colors.green : type.includes('listing') ? colors.cyan : colors.magenta;
      lines.push(...box(index === this.selected ? 'Selected event' : 'Event', [
        `${color}${colors.bold}${type}${colors.reset}  ${colors.dim}${event.createdAt || event.time || ''}${colors.reset}`,
        `${colors.dim}${event.sourceAgent || event.agent || 'system'} | ${event.entityType || 'entity'} ${event.entityId || ''}${colors.reset}`,
        truncate(event.message || '', Math.max(20, width - 8)),
      ], width, index === this.selected ? colors.yellow : color));
      if (position < indices.length - 1) lines.push('');
    }
  }
}

// Run as a CLI only when invoked directly — tests can `import { MarketplaceTui }`
// without booting the app.
const invokedDirectly =
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('/ghostty-marketplace.mjs');
if (invokedDirectly) {
  const args = parseArgs(process.argv.slice(2));
  const app = new MarketplaceTui(args);
  app.start().catch((error) => {
    process.stdout.write('\x1b[?25h\x1b[0m');
    console.error(error instanceof Error ? error.stack || error.message : error);
    process.exit(1);
  });
}
