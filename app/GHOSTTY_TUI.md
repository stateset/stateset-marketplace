# Ghostty Marketplace TUI

The Ghostty marketplace client runs as a terminal-native storefront and seller console.

By default it opens a local embedded StateSet iCommerce instance at `data/marketplace.db`; it does not require the Next.js server.

The interface uses terminal-native marketplace graphics: colored product cards, generated product art, status badges, deal pricing, saved items, curated bundles/frequently-bought-together kits, native promotions/coupons, price alerts/deal watch, compare trays, product reviews, order timelines, shipment tracking, support concierge cases, payments/refund readiness, returns, cart summaries, seller fulfillment panels, seller inventory operations, a marketplace insights dashboard, an agent REPL, persistent REPL transcripts, optional Claude chat piping, and audit event cards. No external image renderer is required for the default experience.

```bash
npm run tui
```

Launch it directly in Ghostty:

```bash
npm run ghostty:tui
```

Render one non-interactive frame for smoke checks:

```bash
npm run tui -- --once
```

Render the agent REPL frame for smoke checks:

```bash
npm run tui -- --once --screen agent
```

Render the insights dashboard for smoke checks:

```bash
npm run tui -- --once --screen insights
```

Render the inventory operations screen for smoke checks:

```bash
npm run tui -- --once --screen inventory
```

Render the payments ledger for smoke checks:

```bash
npm run tui -- --once --screen payments
```

Render the agent REPL after a command:

```bash
npm run tui -- --once --ask "marketplace status"
```

Render the agent REPL after inspecting deal-watch targets:

```bash
npm run tui -- --once --ask "price alerts"
```

Render the agent REPL after inspecting embedded promotions:

```bash
npm run tui -- --once --ask "promotions"
```

Render the agent REPL after inspecting curated bundles:

```bash
npm run tui -- --once --ask "bundles"
```

Render the agent REPL after inspecting shipment tracking:

```bash
npm run tui -- --once --ask "track orders"
```

Render the agent REPL after inspecting support cases:

```bash
npm run tui -- --once --ask "support cases"
```

Render the agent REPL after a Claude-backed question:

```bash
npm run tui -- --once --ask "/claude why should I buy the edge node?"
```

Use a remote/API-backed marketplace instead of the embedded engine:

```bash
npm run tui -- --url http://localhost:3001
```

Claude integration:

- Claude is enabled by default when the `claude` CLI is available.
- The local Claude CLI must already be authenticated. If `/claude ...` reports an auth error, run `claude /login` in a normal terminal and retry.
- Disable it with `npm run tui -- --no-claude` or `MARKETPLACE_TUI_CLAUDE=0`.
- Override the binary with `--claude-path /path/to/claude` or `CLAUDE_PATH=/path/to/claude`.
- The TUI sends Claude a live marketplace snapshot and recent REPL transcript through `claude --print`.
- Local marketplace tools show up in the REPL as `tool` trace messages, so you can see when the agent searched, ranked listings, added cart items, updated saved items, or touched fulfillment state.
- REPL messages are persisted to `data/ghostty-agent-transcript.jsonl` for local restore and smoke testing.
- Price alerts are persisted to `data/ghostty-price-alerts.json` and audited when the embedded iCommerce engine is active.
- Support concierge cases are persisted to `data/ghostty-support-cases.json` and are linked to orders or listings.
- The embedded iCommerce promotions engine is seeded with coupons such as `GHOSTTY10`, `EDGE50`, and `BULK150`; applied coupons mutate the active embedded cart total.

Keyboard controls:

- `1-9` / `0`: switch catalog, saved items, cart, orders, payments, seller, inventory, events, insights, agent REPL
- `tab`: next section
- `g`: jump to the marketplace agent REPL
- `P`: jump to payments/refund readiness
- `i`: jump to marketplace insights
- `I`: jump to seller inventory operations
- `j` / `k` or arrow keys: move selection
- `/`: search catalog
- `f`: cycle catalog or saved-item department filters
- `o`: cycle catalog or saved-item sorting
- `enter`: open detail or selected action
- `a`: add selected product to cart
- `B`: add the top curated bundle for the selected product
- `w`: save or unsave a selected product
- `m`: add or remove a selected product from the compare tray
- `!`: create or edit a price alert for the selected product
- `v`: jump to saved items
- `R`: write a product review from product views, or request a return from order views
- `S`: open a support concierge case from product or order views
- `c`: checkout from cart, or confirm selected seller order
- `p`: move seller order to processing
- `s`: ship seller order with tracking
- `d`: mark seller order delivered
- `+` / `-`: receive or subtract inventory on the inventory screen
- `A`: enter an exact inventory adjustment on the inventory screen
- `C`: apply a coupon from the cart
- `U`: remove the active cart coupon
- `x`: remove/cancel depending on section
- `n`: create a seller listing
- `r`: refresh
- `q`: quit

Agent REPL examples:

- `help`: show command examples
- `Tab`: complete or cycle smart suggestions
- `search rtx`: search the marketplace catalog
- `recommend compute`: rank matching listings by rating, stock, verification, and deal price
- `add selected`: add the selected listing to the embedded iCommerce cart
- `add sensors qty 2`: add a resolved product with quantity
- `bundles`: inspect curated frequently-bought-together kits
- `add bundle warehouse ops`: add every available product in a curated bundle
- `add bundle selected`: add the top bundle for the selected listing
- `promotions`: inspect active embedded iCommerce coupons
- `apply promo GHOSTTY10`: apply a native coupon to the current cart
- `remove coupon`: remove the current cart coupon
- `save selected`: save the selected product locally
- `price alerts`: inspect active deal-watch targets
- `watch price selected below 1500`: create or update a target price for the selected listing
- `clear price alert selected`: remove the selected listing from deal watch
- `compare top 3`: fill the compare tray with the best current matches
- `reviews selected`: inspect buyer trust and review excerpts for the selected listing
- `review selected stars 5 accurate listing`: persist a local buyer review and audit event
- `returns`: inspect buyer return cases
- `request return selected defective`: create a return request for the selected or latest order
- `track orders`: inspect carrier, tracking number, latest event, and ETA for buyer orders
- `where is my order`: inspect tracking for the selected or latest buyer order
- `support cases`: inspect the local marketplace support queue
- `open support selected delayed`: open a support concierge case for the selected or latest order
- `contact support about selected`: open a support case for the selected product/listing
- `payments` or `payment ledger`: inspect simulated USDC captures, authorizations, returns, and refund exposure
- `inventory`: inspect inventory health and low-stock risk
- `restock selected qty 5`: receive stock for the selected or resolved listing
- `reduce stock selected qty 1`: decrement stock for shrinkage or corrections
- `cart`, `orders`, `seller queue`, `audit events`: inspect marketplace state
- `marketplace insights` or `deal radar`: inspect catalog health, deal strength, inventory risk, fulfillment, and audit activity
- `confirm seller order`, `ship seller order`, `deliver seller order`: operate seller fulfillment
- `checkout demo`: place the current cart as a simulated local order
- `/claude why this GPU?`: chat with Claude using the current marketplace context
- `/claude status`, `/claude on`, `/claude off`: inspect or toggle Claude piping
- `/suggest`: show current smart suggestions
- `/history`: show recent agent commands
- `/context`: show the live product/cart/order context sent to the agent
- `/transcript`: inspect the persistent JSONL transcript
- `/restore` or `/restore 40`: reload recent persisted REPL messages into the visible conversation
- `/clear`: clear the agent transcript
