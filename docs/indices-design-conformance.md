# Indices design conformance

Recorded 27 November 2026 for the production `/indices` route.

The integrated page is an approved extension of Noat's Pocket and Signal appearances. It carries the Combined prototype into production, retaining its chart beside a compact selectable ledger on desktop and above it on mobile. This document records the extension and the evidence checked; it does not replace `DESIGN.md`, redefine its token scale, or regenerate `.impeccable/design.json`.

The current approval is in `Noat.md:397`, specifically the Combined composition and four views at `Noat.md:403`, selection behaviour at `Noat.md:405`, and full Noat module trigger at `Noat.md:409`. The product commitments remain Pocket and Signal, local preferences, useful offline operation, and the supplied Noat identity (`PRODUCT.md:15`, `PRODUCT.md:19`, `PRODUCT.md:27`).

## Evidence checked

| Evidence | What was checked |
| --- | --- |
| `PRODUCT.md`; `DESIGN.md`; `.impeccable/design.json` | Incumbent identity, normative frontmatter tokens, named rules, component guidance, and the older sidecar's generation time and narrative. |
| `Noat.md:397` | Approved source semantics, Combined layout, four views, selection, module navigation, startup and offline boundaries. |
| `src/routes/indices/+page.svelte`; `src/routes/indices/indices.css` | Actual composition, defaults, selection state, theme palette, responsive rules, control states, persistence, data explanation and attribution. |
| `src/lib/components/ModuleSwitcher.svelte`; `src/lib/components/indices/IndexTrend.svelte`; `StrengthViews.svelte`; `index-renderer.ts`; `IndexIdentity.svelte`; `IndexChange.svelte`; `IndexIcon.svelte` | Module-menu hit area and behaviour, renderer styling, range handles, alternative views, signed changes, flags and vector icons. The last six files are in `src/lib/components/indices/`. |
| `src/routes/pocket.css`; `src/lib/components/Toolbar.svelte`; `src/lib/interactions/scroll-header.ts` | Shared theme definitions, fonts, focus, logo treatment, and the converter's separate compact amount control. |
| `design-demos/indices-prototype/styles.css` | Approved prototype values carried into production, including layout, view controls, range handles and dense chart annotations. |
| `.impeccable/review/indices-integrated/` | Inventoried the provided screenshot matrix. Visually sampled `pocket-trend-desktop.jpg`, `signal-trend-mobile.jpg`, `module-menu-desktop.jpg` and `module-menu-mobile.jpg`; these show both themes, desktop/mobile placement, range handles, selection statistics, the complete logo trigger and open module menu. Other captures cover Balance, Range, Pulse and the converter. |
| `/tmp/noat-indices-design-findings.json` | Existing detector output: 0 primary findings and 58 advisories, grouped below. This temporary report was inspected, not regenerated or copied into project configuration. |

This was a documentation pass over source and supplied captures. It did not run a browser, tests, a fresh detector pass, or physical touch verification. The frontend review handoff reported one theme-styling race, subsequently resolved and given a ship verdict. The reviewed correction is present at `src/lib/components/indices/IndexTrend.svelte:60`: rendering waits for `tick()` after the theme update and cancels superseded work before reading computed colours.

## Incumbent tokens retained

The route imports the shared stylesheet before its scoped styles (`src/routes/indices/+page.svelte:20`). It uses the following established mappings rather than introducing a separate page theme. The token names below are the exact `DESIGN.md` frontmatter keys; values are recorded here as conformance evidence, not a second normative token definition.

| Runtime property | Pocket token / value | Signal token / value | Definition |
| --- | --- | --- | --- |
| `--bg` | `colors.pocket-bg` / `#eef1f8` | `colors.signal-bg` / `#151c1a` | `DESIGN.md:5`, `DESIGN.md:22`; `src/routes/pocket.css:21`, `:49` |
| `--surface` | `colors.pocket-surface` / `#fff` | `colors.signal-surface` / `#1c2621` | `DESIGN.md:6`, `DESIGN.md:23`; `src/routes/pocket.css:22`, `:50` |
| `--ink` | `colors.pocket-ink` / `#202a43` | `colors.signal-ink` / `#e7eee9` | `DESIGN.md:7`, `DESIGN.md:24`; `src/routes/pocket.css:23`, `:51` |
| `--muted` | `colors.pocket-muted` / `#5f6c86` | `colors.signal-muted` / `#a4b2a8` | `DESIGN.md:8`, `DESIGN.md:25`; `src/routes/pocket.css:24`, `:52` |
| `--line` | `colors.pocket-line` / `#dce2ec` | `colors.signal-line` / `#35443b` | `DESIGN.md:9`, `DESIGN.md:26`; `src/routes/pocket.css:25`, `:53` |
| `--accent` | `colors.pocket-accent` / `#3455da` | `colors.signal-accent` / `#c6e7a5` | `DESIGN.md:10`, `DESIGN.md:27`; `src/routes/pocket.css:26`, `:54` |
| `--soft` | `colors.pocket-soft` / `#e9edff` | `colors.signal-soft` / `#2c3b30` | `DESIGN.md:11`, `DESIGN.md:28`; `src/routes/pocket.css:27`, `:55` |
| `--positive` | `colors.pocket-positive` / `#276644` | `colors.signal-positive` / `#c6e7a5` | `DESIGN.md:12`, `DESIGN.md:29`; `src/routes/pocket.css:28`, `:56` |
| `--negative` | `colors.pocket-negative` / `#a73d4b` | `colors.signal-negative` / `#f3a498` | `DESIGN.md:13`, `DESIGN.md:30`; `src/routes/pocket.css:29`, `:57` |
| `--focus` | `colors.pocket-focus` / `#2544cd` | `colors.signal-focus` / `#c6e7a5` | `DESIGN.md:15`, `DESIGN.md:32`; `src/routes/pocket.css:31`, `:59` |
| `--on-accent` | `colors.pocket-on-accent` / `#fff` | `colors.signal-on-accent` / `#182218` | `DESIGN.md:16`, `DESIGN.md:33`; `src/routes/pocket.css:32`, `:60` |

DM Sans continues to carry the interface and Pocket numbers; Signal numbers use IBM Plex Mono. These match `typography.body.fontFamily`, `typography.pocket-amount.fontFamily` and `typography.signal-amount.fontFamily` (`DESIGN.md:41`, `DESIGN.md:89`, `DESIGN.md:95`). The existing WOFF2 faces and `--numbers` assignments are in `src/routes/pocket.css:3`, `:41` and `:69`; Indices aliases `--number-font` to `--numbers` at `src/routes/indices/indices.css:3` and uses tabular figures at `:41`.

The chart panel retains `rounded.panel` (16px, `DESIGN.md:119`), and the desktop column gap retains `spacing.workspace-gap` (28px, `DESIGN.md:128`), implemented at `src/routes/indices/indices.css:50`. The search and view-picker shells use the existing 9px control shape; search focus is explicitly visible (`indices.css:33`, `:35`, `:131`). Shared controls retain the 3px focus outline from `src/routes/pocket.css:75` and `DESIGN.md:242`. Trend has its approved 2px keyboard focus treatment and suppresses only pointer-origin focus (`indices.css:78`).

The **Same Converter Rule** (`DESIGN.md:207`) remains a converter invariant; changing the Indices appearance similarly leaves the page's selected currencies, range and zoom intact (`src/routes/indices/+page.svelte:55`). The **Readable State Rule** (`DESIGN.md:209`) is carried through signed movement text, direction icons, explicit pressed/selected states and keyboard focus (`src/lib/components/indices/IndexChange.svelte:6`, `src/routes/indices/+page.svelte:126`, `:144`). These are the existing rules; this pass adds no new global prohibitions.

## Approved extension components

### Combined workspace and controls

`src/routes/indices/indices.css:2` scopes the page to a 1188px maximum shell with 34px gutters. Its chart/ledger columns use `minmax(0,1.3fr) minmax(365px,1fr)` and a 28px gap (`:50`), matching the prototype at `design-demos/indices-prototype/styles.css:183`. At 1000px, columns become equal-width with a 340px minimum ledger, 20px gap and 24px gutters (`indices.css:201`, `:277`). At 760px, the chart is above the ledger, with 18px gutters and a 265px plot (`:211`, `:220`, `:230`, `:278`). Gutters become 10px at 350px (`:279`). This is the Indices composition, not a replacement for the converter shell described in `DESIGN.md:217`.

The desktop chart panel is sticky below the shared header; it flows with the page when its height would exceed the available viewport (`indices.css:271`; `src/routes/indices/+page.svelte:102`). Mobile always uses normal page flow. No layout concept has been removed from the isolated prototype; Collection, Ledger and Compare remain references under `Noat.md:403`.

The initial state is Trend, 1M and GBP/EUR/USD (`src/routes/indices/+page.svelte:24`). The page keeps 1M, 3M, 6M, 1Y and 5Y presets (`src/lib/domain/indices.ts:3`), All/Selected filters, search, period-change sorting, and one to eight selected currencies (`+page.svelte:37`, `:44`, `:126`, `:140`). Selected tabs, series marks and row checks share a persistent colour slot per currency; removing a different currency does not shift the remaining slots (`:33`, `:44`, `:90`).

The eight series colours are local chart identifiers at `src/routes/indices/+page.svelte:33`, not replacements for semantic theme tokens:

| Slot | Pocket | Signal |
| --- | --- | --- |
| 0 | `#3455da` | `#c6e7a5` |
| 1 | `#b56232` | `#efb38b` |
| 2 | `#28746c` | `#83c9dd` |
| 3 | `#9b5597` | `#d7a7d3` |
| 4 | `#89691b` | `#d8d28a` |
| 5 | `#5d70a8` | `#9aaff0` |
| 6 | `#a34d63` | `#e79ebc` |
| 7 | `#316f8b` | `#79c5b1` |

### Trend and range selection

Trend uses the shared lazy chart core (`src/lib/components/indices/index-renderer.ts:2`; `IndexTrend.svelte:92`). Its axes, tooltip, grid and selection read the current `--muted`, `--line`, `--surface`, `--ink` and `--accent` properties (`index-renderer.ts:8`). Lines have no routine point markers or smoothing, a 2.2px stroke, a dashed 100 baseline and a right-hand value axis (`:18`, `:31`). Reduced motion disables chart animation (`:12`).

Direct dragging selects dates. Both range handles have a 44×60px target around a 22×42px visible grip (`src/routes/indices/indices.css:80`), carried from the approved prototype (`design-demos/indices-prototype/styles.css:213`). When their horizontal positions are less than 44px apart, the grips separate vertically; they snap to observations and support Left/Right/Home/End (`src/lib/components/indices/IndexTrend.svelte:19`, `:26`, `:34`). Selection statistics show signed endpoint change and low/high in the plotted rebased index, labelled **Low / high · chart index** (`src/routes/indices/+page.svelte:135`). Clear/Escape remove the selection; Fit, a period change or Reset also clear zoom (`+page.svelte:43`, `:48`; `IndexTrend.svelte:35`).

### Balance, Range and Pulse

The four-view control preserves the same selected currencies and preset (`src/routes/indices/+page.svelte:128`). Balance sorts signed full-period returns around a shared zero; Range uses observed low/high bands and latest dots on a common symmetric scale (`src/lib/components/indices/StrengthViews.svelte:10`, `:53`). Both use the existing positive/negative and series colours, with textual percentages and an inspectable detail row.

Pulse uses a horizontally scrollable grid with sticky currency identities, 44px minimum cell height, a symmetric positive/negative colour scale and directional SVG marks (`src/routes/indices/indices.css:174`; `StrengthViews.svelte:37`). Arrow keys and Home/End move cell inspection, with dates and partial intervals exposed in the selected detail (`StrengthViews.svelte:28`, `:44`, `:49`). These views are rendered by ordinary components without another chart renderer. Their density, small chart annotations and geometry remain scoped to the approved Indices extension.

### Noat module menu and supplied assets

The full mark, wordmark and down arrow are one module-menu trigger (`src/lib/components/ModuleSwitcher.svelte:34`). The existing Coin edge mark is supplied by `src/routes/pocket.css:402`; the wordmark uses `/noat-logo.svg` or `/noat-logo-white.svg` (`ModuleSwitcher.svelte:39`). These preserve the artwork and appearance treatment recorded in `DESIGN.md:233`. The menu uses a 12px surface, 44px minimum rows, `--soft` hover/focus treatment and `--accent` for the current module (`ModuleSwitcher.svelte:60`). It supports initial current-item focus, arrows, Home/End, Escape, outside clicks and focus departure (`:10`, `:21`, `:33`).

The converter includes the same component with `compact` enabled (`src/lib/components/Toolbar.svelte:35`). The scrolled amount remains a separate button above the logo hit area, with its own pointer handling (`ModuleSwitcher.svelte:37`, `:53`, `:57`) and edit action (`src/lib/interactions/scroll-header.ts:45`). The menu does not absorb that control.

Currency identity uses the existing local `/flags/{code}.svg` assets with visible codes/names (`src/lib/components/indices/IndexIdentity.svelte:4`). New view/search/direction icons are inline SVG paths following the shared line-icon styling (`IndexIcon.svelte:2`; `src/routes/pocket.css:97`). No raster asset was generated for this integration.

## Data, startup and offline boundaries retained

The page explains native ECB **1999 Q1 = 100** separately from Trend's common-period rebasing; footer and information dialog attribute the ECB and Noat's calculations (`src/routes/indices/+page.svelte:137`, `:147`, `:150`). A raw native level is not presented as a cross-currency ranking.

The route loads the chosen preset summary and selected-currency history (`src/routes/indices/+page.svelte:57`, `:63`). Once mounted, and only while Trend is selected, it warms the dynamic `index-renderer` import in parallel with that data (`:58`). This loading optimization does not change design, layout or view state: the import remains outside Converter startup, and Balance, Range and Pulse do not wait for it. The route remembers its own view separately and starts module caching after its data-loading work settles (`:71`, `:77`). Module links disable eager code/data preloading, and an unavailable offline module says **Open online first** (`src/lib/components/ModuleSwitcher.svelte:14`, `:44`). The broader production contract, including converter-first startup, the bounded saved-data cache, downloaded-period offline use and preservation of future saved-data versions, remains in `Noat.md:411` and `Noat.md:415`; this documentation pass does not independently certify those runtime boundaries.

## Drift and findings left unchanged

- **Existing sidecar drift:** `.impeccable/design.json:3` was generated at `2026-11-24T22:19:35.727636+00:00`. At inspection, `DESIGN.md` had modification time `2026-11-27T04:49:42.273102+00:00`, already newer than the sidecar. The sidecar still records the earlier converter/demonstration narrative (`.impeccable/design.json:714`) and its component sample set has no Indices entry. This ordinary extension does not authorize regenerating that unrelated record.
- **Existing context drift:** `DESIGN.md:194` still describes the buildless demo and planned production stack; `PRODUCT.md:23` still describes production feeds/authentication as implementation work. The current production and Indices contracts are recorded in `Noat.md`. Those older descriptions were not repaired or made authoritative over the approved integration.
- **Scope of old guidance:** the prohibition on reintroducing the old Ledger/comparison-tab converter concept (`DESIGN.md:255`) does not prohibit the separately approved Indices ledger or its currency tabs. The older header description (`DESIGN.md:233`) is supplemented by the explicit full-brand module-menu approval at `Noat.md:409`; it was not broadly rewritten.
- **Detector advisories:** the inspected report contains 46 font-size, 10 radius and 2 colour advisories; 57 refer to `indices.css`, and one to the module menu's 14px text. Reported size values are 9, 10, 12, 14, 15, 17, 19 and 26px; reported radii are 2, 3, 4, 5, 7 and 10px. These are differences from the recorded frontmatter scale. Examples already appear in the approved prototype at `styles.css:59`, `:183`, `:213`, `:255`, `:293`, `:324` and `:517`; the shared main menu already uses 14px text at `src/routes/pocket.css:93`. The two colour advisories are the prototype's translucent black shadows, `#00000010` and `#00000018` (`design-demos/indices-prototype/styles.css:61`, `:215`; `src/routes/indices/indices.css:30`, `:82`). These values were not promoted into global tokens to silence findings, and no detector suppression was added.
- **Verification limit:** physical multi-touch verification remains outstanding as explicitly recorded in `Noat.md:405`. Supplied screenshots and source inspection do not resolve that limitation.

Only this conformance note was written. `DESIGN.md`, `.impeccable/design.json`, `.impeccable/config.json`, source code, prototype layouts and supplied assets were preserved by this pass.

### Approved header and startup refinement

The subsequent user request keeps this menu and increases the header caret to an 18px icon with a 3.5px
stroke in the existing ink colour. Each module now has a single 12px supporting line: “Convert between
currencies.” and “Track currency strength.” The menu is 272px wide, bounded by the viewport; accessible
module names stay unchanged and their descriptions are exposed separately.

Both modules restore saved data before background requests. Existing index plots remain mounted and
interactive through refresh; the existing compact Saved label and roll indicator distinguish saved
content from a completed update. These changes do not introduce new theme tokens or artwork.
