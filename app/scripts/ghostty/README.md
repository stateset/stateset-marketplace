# scripts/ghostty/

Modules backing the Ghostty marketplace TUI (`scripts/ghostty-marketplace.mjs`).

Each module is intentionally narrow so it can be tested in isolation with
`node --test` and reused by other tools in the repo.

## Dependency graph

```
ansi.mjs   ──┐
             ├── format.mjs ──┐
             │                ├── product.mjs ──┐
             │                │                 │
             └── frame.mjs    └── embedded.mjs  └── ../ghostty-marketplace.mjs
```

No cycles. Every module exports pure ES modules (`.mjs`).

## Modules

| File          | Responsibility                                                                                                  | Notable exports                                                                                  |
|---------------|----------------------------------------------------------------------------------------------------------------|--------------------------------------------------------------------------------------------------|
| `ansi.mjs`    | Low-level ANSI primitives: SGR codes, ANSI-aware string math, boxed layouts.                                    | `colors`, `stripAnsi`, `visibleLength`, `truncate`, `pad`, `wrapText`, `box`, `joinColumns`     |
| `format.mjs`  | App constants (screens, categories, defaults), label formatting, status glyphs, NL-intent parsers (`extract*`). | `screens`, `defaultPromotions`, `money`, `statusGlyph`, `extract*`, `cleanClaudeOutput`         |
| `product.mjs` | Product-specific rendering and ranking. Depends on `ansi` + `format`.                                           | `productCard`, `productScore`, `priceLine`, `discountPercent`, `formatProductSummary`           |
| `frame.mjs`   | Pure helpers for the diff-based renderer: viewport indexing, scroll indicator, frame-to-frame ANSI diff.        | `windowIndices`, `viewportLine`, `diffFrame`                                                    |
| `embedded.mjs`| Data layer wrapping `@stateset/embedded` (`Commerce`). Owns the SQLite db, seller listings, audit log, carts.   | `EmbeddedMarketplace`, `APP_ROOT`, `DEFAULT_DB_PATH`                                            |

`ghostty-marketplace.mjs` is the entrypoint: argument parsing, `CookieJar`
(HTTP-mode-only), and the `MarketplaceTui` class that owns input handling,
agent intent routing, and the per-screen render methods.

## Running tests

```bash
npm run tui:test
```

Tests live in `scripts/ghostty/tests/*.test.mjs` and use Node's built-in
`node --test` runner — no extra dependencies. They cover `ansi`, `format`,
`product`, and `frame`. `embedded.mjs` is integration-tested via the live
TUI smoke tests (running `--once` over every screen and comparing rendered
output to a baseline).

## Rendering model

The TUI uses a **diff-based line renderer**:

1. Each render builds a full frame (`buildFrame()`) — an array of pre-truncated
   lines, padded to the terminal height.
2. `diffFrame(prev, next)` (in `frame.mjs`) emits the minimal escape sequence
   to transform the previous frame into the next one — typically a few
   `\x1b[<row>;1H\x1b[2K<content>` per changed line, not a full
   `\x1b[2J\x1b[H` repaint.
3. On terminal resize, the caller wipes `lastFrame` and `diffFrame` falls back
   to the full-paint path.

Result: typing in a prompt updates exactly one line per keystroke instead of
repainting the whole screen.
