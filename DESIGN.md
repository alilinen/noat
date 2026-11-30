---
name: "Noat — Pocket and Signal"
description: "Selected light and dark appearances with a swipeable base currency and local preferences."
colors:
  pocket-bg: "#eef1f8"
  pocket-surface: "#fff"
  pocket-ink: "#202a43"
  pocket-toast-bg: "#202a43"
  pocket-toast-ink: "#fff"
  pocket-muted: "#5f6c86"
  pocket-line: "#dce2ec"
  pocket-accent: "#3455da"
  pocket-soft: "#e9edff"
  pocket-positive: "#276644"
  pocket-negative: "#a73d4b"
  pocket-chart: "#3455da"
  pocket-focus: "#2544cd"
  pocket-on-accent: "#fff"
  pocket-base-ground: "#3455da"
  pocket-base-ink: "#fff"
  pocket-base-muted: "#e4eaff"
  pocket-base-control: "#ffffff22"
  pocket-base-ring: "#ffffff85"
  signal-bg: "#151c1a"
  signal-surface: "#1c2621"
  signal-ink: "#e7eee9"
  signal-toast-bg: "#f2f0eb"
  signal-toast-ink: "#202a43"
  signal-muted: "#a4b2a8"
  signal-line: "#35443b"
  signal-accent: "#c6e7a5"
  signal-soft: "#2c3b30"
  signal-positive: "#c6e7a5"
  signal-negative: "#f3a498"
  signal-chart: "#c6e7a5"
  signal-focus: "#c6e7a5"
  signal-on-accent: "#182218"
  signal-base-ground: "#d6e8c1"
  signal-base-ink: "#1c2c21"
  signal-base-muted: "#43543f"
  signal-base-control: "#1c2c2114"
  signal-base-ring: "#43543f"
  remove-ground: "#a73647"
  remove-ready: "#91283a"
typography:
  body:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.45
  helper:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  currency-metadata:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 500
    lineHeight: 1.45
  action:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
  section-heading:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-.025em"
  dialog-heading:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "23px"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "-.025em"
  input:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
  pocket-base-amount:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "64px"
    fontWeight: 500
    lineHeight: 1.13
    letterSpacing: "-.04em"
  signal-base-amount:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "38px"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-.035em"
  pocket-amount:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "31px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-.035em"
  signal-amount:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "24px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-.035em"
  pocket-quote:
    fontFamily: "DM Sans, system-ui, sans-serif"
    fontSize: "47px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-.04em"
  signal-quote:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "47px"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-.04em"
rounded:
  input: "6px"
  field: "8px"
  control: "9px"
  signal-base: "12px"
  pocket-card: "14px"
  panel: "16px"
  pocket-base: "18px"
  currency-mark: "50%"
spacing:
  compact: "8px"
  cards: "12px"
  narrow-gutter: "14px"
  mobile-gutter: "18px"
  compact-gutter: "24px"
  workspace-gap: "28px"
  desktop-gutter: "38px"
components:
  pocket-button-primary:
    backgroundColor: "{colors.pocket-accent}"
    textColor: "{colors.pocket-on-accent}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "9px 15px"
  signal-button-primary:
    backgroundColor: "{colors.signal-accent}"
    textColor: "{colors.signal-on-accent}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "9px 15px"
  pocket-button-quiet:
    textColor: "{colors.pocket-muted}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "9px 15px"
  pocket-starting-amount:
    backgroundColor: "{colors.pocket-bg}"
    textColor: "{colors.pocket-ink}"
    typography: "{typography.input}"
    rounded: "{rounded.input}"
    padding: "8px 9px"
    width: "105px"
  pocket-appearance-choice:
    textColor: "{colors.pocket-ink}"
    rounded: "{rounded.control}"
    padding: "8px 11px"
  pocket-base-card:
    backgroundColor: "{colors.pocket-base-ground}"
    textColor: "{colors.pocket-base-ink}"
    typography: "{typography.pocket-base-amount}"
    rounded: "{rounded.pocket-base}"
    padding: "19px 24px 16px"
  pocket-currency-card:
    backgroundColor: "{colors.pocket-surface}"
    textColor: "{colors.pocket-ink}"
    rounded: "{rounded.pocket-card}"
    padding: "13px 18px 12px"
  signal-currency-row:
    backgroundColor: "{colors.signal-bg}"
    textColor: "{colors.signal-ink}"
    padding: "12px 3px"
  signal-row-actions:
    backgroundColor: "{colors.signal-soft}"
    textColor: "{colors.signal-accent}"
    width: "min(100%, 196px)"
  signal-quote-panel:
    backgroundColor: "{colors.signal-surface}"
    textColor: "{colors.signal-ink}"
    typography: "{typography.signal-quote}"
    rounded: "{rounded.panel}"
    padding: "24px 25px 20px"
---

# Design System: Noat

## Overview

**Creative North Star: "Money within reach"**

Pocket and Signal are the user-selected appearances of one converter, switched in Preferences. Pocket uses a cobalt base card and a white card grid. Signal uses pale green Index tabs, dark ruled rows and monospaced amounts. The former Ledger study and comparison navigation are historical, not active design guidance.

This record describes the implemented buildless HTML/CSS/JavaScript demo in design-demos/dist, including app.js and swipe.js. Rates and charts remain synthetic. The planned production stack is SvelteKit 2 and Svelte 5; live feeds and account sync are separate implementation work.

**Key Characteristics:**

- Up to five bases have their own order. Pocket centres the codes beside the Wallet card. Signal puts the flags and codes in Index tabs that meet the amount card. Each theme uses equal-size codes with a bold active code.
- Pocket uses up to three columns on desktop and two on mobile. Signal uses compact rows.
- Currency flags or coin marks accompany codes, names and editable amounts.
- Appearance, carousel membership and per-currency starting amounts stay local.

## Colors

Pocket’s cobalt marks the base card, primary actions and charts against a cool pale ground. Signal uses pale green for actions and data on charcoal-green layers. The active tab and card share a pale green surface with dark ink. Each appearance has distinct base-card ink, muted text, controls and ring tokens. The shared removal tray becomes darker when the gesture is ready to commit.

**The Same Converter Rule.** Appearance changes presentation; preserve the selected base, ordered list and current conversion.

**The Readable State Rule.** Keep signed movement text, labelled actions and visible focus in both appearances.

Feedback toasts contrast with the currency surfaces: navy with white text in Pocket, warm ivory with navy text in Signal. Use the dedicated toast tokens for home-screen confirmations, rate notices and Undo. Checkmarks and loading artwork inherit the toast text colour. Keep the existing placement, shadow, timing and reduced-motion behaviour.

## Typography

Self-hosted DM Sans carries labels, copy and Pocket amounts. IBM Plex Mono carries Signal amounts, quotes and chart statistics. Amounts use tabular figures. Pocket’s base amount steps from 64px to 58px at 790px and 54px at 410px. Signal uses 38px at card widths of 480px and up, 34px below that and 29px at 314px and below. Longer amounts scale to the available width. Pocket row amounts step from 31px to 28px and Signal from 24px to 22px. Quotes are 47px in both appearances.

## Layout

The desktop converter opens in a centred 840px shell. Pocket fits up to three currency cards across and Signal uses ruled rows. Opening history expands the shell to 1190px. The converter and chart then share the width in a 1.08 to 0.92 ratio in Pocket and a 0.94 to 1.06 ratio in Signal, with a 28px gap. The selected base sits above either list.

At 1050px gutters become 24px and the workspace gap 20px. At 790px the converter shell caps at 610px with 18px gutters and Pocket uses two columns. Selecting a sparkline opens a full-screen history dialog. All six ranges remain visible. Gutters reduce to 14px at 410px and 10px at 350px.

## Elevation & Depth

Up to two 8px edges rise above Pocket’s front card. Signal shows a single 3px bottom edge when there are multiple bases. The front card’s shadow deepens during a drag and settles as the incoming card takes its place. A comparison row casts a shadow onto its revealed actions.

## Shapes

Pocket pairs an 18px base-card radius with 14px currency cards. Signal uses 7px upper tab corners, 12px lower card corners and square-edged ruled rows. Both share 16px chart/dialog corners, softly rounded controls and circular currency marks. Real local SVG flags and coin marks identify currencies; codes and names remain the textual identifiers.

## Components

- **Add currency.** Use the selected floating action: an icon-only, 52px circular plus at the lower-right content edge in Pocket and Signal. Theme accent fill, contrasting plus, offset soft shadow, keyboard focus ring and “Add currency” accessible name/tooltip. Keep it circular in every state. Respect safe-area insets and keep the button anchored when toasts appear; on mobile, toasts sit above the button. Reserve bottom space so the final tile or row remains reachable. The visible face shrinks to 90% with a softer shadow during scrolling, returning 180ms after scrolling stops; its 52px hit area and center never move. Opening morphs an empty background layer from circle to picker over 400ms, using the theme accent before becoming the dialog surface. Closing contracts that layer over 300ms and restores focus. The native dialog, text and controls never scale: content fades in at its final size near the end of opening and fades out before the closing shape moves far. The plus returns without an extra opacity fade. Resize and filtering retarget the background smoothly, and an interrupted close continues from its current position; reduced motion opens and closes directly. Mount the lightweight picker and focus search synchronously within the opening tap so the iOS keyboard opens reliably. Resize the empty morph surface with real bounds and a circular corner radius; do not interpolate nonuniform scales. On mobile, anchor the picker below the top safe area and fit its independently scrolling results to the visual viewport above the keyboard; desktop stays centered.
- **Loading motion.** Use the selected **Roll** animation from the Design Noat icon concepts chat: the exact Coin edge crescent and oval rotate clockwise together, one turn every two seconds with linear timing. A shared indicator covers rate loading, history data and chart-module loading, account operations and QR import. Use theme ink/currentColor, 24px inline and 40px in charts, with screen-reader status labels instead of extra visible loading copy. The brief initial loading screen centres a 64px instance while local settings/cache restore, then fades over 160ms. A 150ms post-mount deadline releases it if storage stalls; network data, charts and fonts never block the converter. While saved rates update, use a small bottom notice with the roll icon and “Saved rates · updating”; use “Getting rates” without a cache. A 3.5-second toast confirms fresh data after startup/recovery, without repeating each minute. Keep it clear of Undo, nonblocking, polite for screen readers and still for reduced motion. Delayed data retains its warnings and receives neutral confirmation copy. Existing charts remain usable during background refresh; their indicator sits in the corner. Reduced motion shows the still icon, and animation pauses offscreen or when the document is hidden.

- **Header logo.** Use the Coin edge symbol and lowercase wordmark from `brand/coin-edge`. The combined SVG is ink in Pocket and white in Signal. The combined artwork is 30px high on desktop and 26px on mobile. The browser tab uses favicon concept A: the black coin icon on a white rounded square, in both themes. Place the base calculator immediately left of Menu. Each menu row pairs its label with a line icon. Use sliders for Preferences and a QR code for Transfer setup where supported. Keep reordering in Preferences and on the currency surfaces; omit the redundant Reorder currencies menu item.
- **Scrolling header.** As the base card scrolls out, its number shrinks into a 44px circle over the coin. Tap the circle to expand the editor horizontally across the toolbar, centred in the same row. The flag, currency code, amount, previous/next arrows and Close button occupy the space of the wordmark and toolbar controls. Scrolling in either direction, pressing Escape or tapping Close folds the editor back into the coin. The reduced-motion setting switches directly between states.
- **Base stack.** A left swipe uncovers the next card as the deepest edge fades in. A right swipe draws the previous card in from the left. Preview and active cards share the amount-field markup, symbol sizing and padding so the handoff does not change typography. Pocket’s side list uses 14px codes. Signal’s Index tabs use 13px codes, or 12px in narrow cards. The active 40px tab joins a 62px face. The left-aligned amount field fills the available width, with a consistently right-aligned, naturally wrapped name and conditional Reset icon on the right. Tap a code or swipe to switch. Arrow keys work on the card and on Signal’s tabs. A single base keeps its flag and code and has no bottom edge.
- **Amounts** (`.amount`, `.base-amount`, `.row-amount`): every visible amount is editable. Editing another row drives the conversion without changing the selected base. Each base remembers its own typed amount. The toolbar calculator sets one working number for all bases. Reset clears those working amounts and restores every configured default. Invalid input receives an underline and explicit feedback. The base field has 6px of horizontal padding and a 10–14px gap on either side.
- **Currency surfaces** (`.currency-item`, `.currency-face`): Pocket places identity above a large left-aligned amount; Signal aligns identity, sparkline, right-aligned amount and options in one compact row. Flags or coin marks, name, code and signed change travel together. The countdown dot or top rail opens a combined **Rate status** panel listing currency flags, codes and each currency’s own compact rate age (1d, 1w, 1m; minutes use min). The delayed base appears once at the top; base names and issue labels are not repeated in other entries. Every yellow dot has a corresponding entry. A delayed base does not mark another fresh currency as delayed; ages describe that currency’s own quote or its peg anchor. USD is the exception: keep its calculation value at 1, but use the latest real fiat observation in the dataset for its display status. Its row dot, base information icon and panel entry share this status and age. Preserve the actual observation time and precision; neither downloads, snapshot publication nor crypto ticks refresh USD. A yellow dot (7px in Pocket, 5px in Signal) beside each affected amount replaces individual warning buttons. The base card instead uses a 22px yellow information icon to the right of the amount, without visible status text; incoming swipe cards use the same icon and spacing. Warning tooltips identify the delayed quote or peg anchor. The top-layer popover never shifts card content and scrolls internally for long lists. Healthy or same-base rows have no dot. Narrow headers reduce connection status to its dot, retaining the accessible status text. Currency cards do not show provider names or observation-age text. Empty sparklines show a tappable flat-line placeholder without a No history label or invented percentage change. The comparison list has no visible Currencies heading. The Add currency button has a quiet filled circular background.
- **Row gestures.** A row matching the active base has a grey face, a hyphen in the amount and “Same as base”. It only swipes left to remove. Other rows reveal Make base, Chart and Calculator on a right swipe or via the options button. The drawer has separated controls, a recessed background and a shadow beneath the sliding face. Signal rows retain horizontal padding inside the grey matching-base surface. Both calculator entry points share the four-operation keypad. The right column holds ÷, ×, − and +. The 400px dialog begins with the total, currency and Close button. Pointer presses on the keypad keep the expression caret and focus indicator steady. The tick applies the result to its row, or to the base when opened from the toolbar. A left swipe removes that comparison on release past the threshold. Undo is available for ten seconds. The picker also lets a keyboard user remove a currency. Vertical scrolling stays native.
- **Preferences** (`.base-setting`, `.default-input`): base-currency checkboxes and one validated starting amount per checked currency. Currency order expands separately. Save preferences commits the form; Cancel closes it. Appearance switches immediately through the shared header’s sun/moon button, outside this form. Appearance, base choices and starting amounts remain on this device. QR transfer still contains only the current base and ordered currency list.
- **History.** Currency previews prefer usable 24H history (at least two non-carried observations), with 7D as the fallback. Percentage changes match the displayed preview; clicking opens that same range. A user’s subsequent chart-range choice stays put. Available tabs are 24H, 7D, 1M, 1Y, 5Y and Max; 48H is removed. Selecting a sparkline or the row’s Chart action opens a desktop side panel or full-screen mobile dialog. The close button and Escape return focus to that row’s sparkline. The production view uses Apache ECharts with the approved demo composition: paired flags, a 47px current unit quote, timeframe value and percentage change, inset range tabs, a lightly filled line with right-hand values, and low/high/change statistics. Pocket uses cobalt and DM Sans; Signal uses pale green and IBM Plex Mono. All six ranges, hover inspection, scroll/pinch zoom and Fit observations remain available. Coverage, carried observations and provenance live under Details. Gaps and changes of source are never bridged. Drag selection persists and updates interval change and extremes; dragging selects directly, scrolling/pinching zooms, and visible edge grips resize the selection with larger pointer targets. No Select/Pan controls or instruction text. A swap icon beside the pair flags reverses the chart alone. Details and Sources use compact UTC dates. The header’s copy-amount icon toggles between 1 and the amount currently displayed in the converter base field. This device-only choice persists across closing, range/pair changes and reloads until toggled off. Toggling the amount or reversing the chart pair preserves the current time-axis zoom, selected period and selection-handle positions; only values, statistics and currency labels update. While enabled, quote, tooltip, plot and absolute statistics follow that amount; reversing the pair keeps the same numeric amount in the displayed chart base. Original rates and provenance remain unscaled. Zero totals show zero absolute change and no percentage; invalid amounts show unavailable values. Pointer selection has no chart focus outline; keyboard focus remains visible.

Most controls use a 3px focus outline with a 3px offset. Comparison fields use a 1px offset. The base amount has a 2px outline flush with its padded field. Base-card focus uses base ink, and revealed action focus stays inside the tray. Base settling and row sliding are brief; reduced motion suppresses the animated base change and reduces CSS transitions.

The shared header caret keeps an 18px icon, 3.5px stroke, 5px extra horizontal spacing and a 3px downward offset. It turns 180° over 200ms with ease-out deceleration when the module menu opens, reversing when it closes. Reduced motion changes orientation immediately. A sun/moon button switches Pocket/Signal in both modules. The non-default module shows a home icon button with a **Make [module] default** accessible label and tooltip; saving removes it and returns focus to Appearance. Both modules share header gutters, typography, border and vertical geometry. The converter header follows its currency workspace: an 840px outer frame on desktop, 610px at 790px and below, expanding with the desktop history panel to 1190px. Indices retains its 1188px frame, with the header and content sharing the same responsive gutters (34px desktop, 24px at 1000px, 18px at 760px and 10px at 350px). Header height is 77px on desktop and 65px at 790px and below, with safe-area padding included. Desktop controls retain 44px square targets. Mobile headers stay on one line with square buttons: 36px up to 430px, 32px up to 374px and 30px up to 350px. Gaps tighten from 4px to 2px and the logo becomes 24px at the narrowest size. Keep the entire wordmark and every control visible, including the optional home button and countdown dot.

## Do's and Don'ts

### Do:

- Do provide visible buttons and keyboard access alongside swipe gestures.
- Do preserve native vertical scrolling and reduced-motion behaviour.
- Do distinguish base selection from editing another currency’s amount.
- Do show Undo after removal and retain an explicit import preview.

### Don't:

- Don’t reintroduce Ledger, comparison tabs or a home-currency dropdown into this flow.
- Don’t transfer appearance, carousel membership, starting amounts or the current entered amount in the QR payload.
- Don’t treat synthetic rates or demo coverage as production data.

Comparison reordering uses a 420ms hold on non-control content. A floating copy follows the pointer, neighbours dim to 38%, and displaced cards decelerate into place over 180ms. Release settles over 180ms; reduced motion preserves direct tracking and state feedback without settling or sibling travel. Quick swipes retain their existing meaning. Display preferences use compact labelled selects for decimals and preview chart range.

24H daily-only fallback: one solid latest-rate line with no point markers or percentage. The chart footnote reads “24-hour chart data unavailable”; period statistics remain dashes. Preferences select carets sit 12px inside the right edge with 36px text padding.

Preferences uses one scrollable dialog. Base currencies shows the selected bases by default (draft removals stay visible until Save); search finds other currencies and displays at most 12 matches, with a refine-search hint for broader results. The base list has no independent scrolling, so wheel and touch gestures over it scroll the dialog directly toward Currency order.

Preferences includes a Show all currencies button switching the existing Preferences dialog to a view containing the complete searchable base-currency catalogue, its current selections and starting amounts. Back or Escape returns to the same unsaved Preferences draft, restores its scroll position and focuses Show all currencies; Save preferences commits all changes, while Cancel discards them. The main Preferences page retains one scroll area. Currency order uses grip handles and the shared drag interaction with elevation, dimmed neighbours, live shifts and settling on release. Handles respond immediately to pointer/touch dragging and support ArrowUp/ArrowDown for keyboard reordering; visible up/down buttons are removed. Reordering remains a draft until Save.

Selected base currencies have drag handles to set their stack order, with the same elevation, dimmed neighbours, live shifts, settling and keyboard arrow support as comparison ordering. The active base remains active when its position changes. Base order stays in the Preferences draft until Save, survives viewing all currencies and returning, persists on device after Save, and is discarded by Cancel. All-currency browsing uses the same dialog element and backdrop; a Back control replaces modal stacking.

### Refresh countdown

The sticky header offers two user-selectable countdown styles through Preferences → Countdown animation. **Top rail** is the default for all devices without an explicit choice: a 3px accent line along the header's top edge, draining left to right. **Dots & tick** occupies a fixed toolbar slot before the warning/calculator/menu controls. Preserve the approved reference dot paths and staggered timing; grow a 4px dot to 16px, animate once on a new publication, settle into an 18px circle with the 1.65× tick and lighter 1.5-unit rounded outline, hold for one second, then shrink over 320ms. Pocket uses cobalt and white; Signal uses soft green and dark ink. The motion must not shift neighbouring controls.

Tap either indicator for the combined **Rate status** popup: a title, one short connection/countdown line, then the affected currencies as flag, code and compact age. There is no separate header warning icon. Use the existing muted yellow when updates or displayed quotes need attention; retain the theme accent for healthy updates. Keep publication timing distinct from quote ages within this one popup. Wait honestly at zero, freeze offline, cancel hidden-page completion effects, and show static state feedback with reduced motion. Keep the vector finish in its own lazy-loaded chunk; the default rail must not delay initial rendering. The display preference is stored with other device settings.

### Currency metadata

Restore the original 11px metadata line: signed green/red percentage, a quiet middle dot and a muted feed label. Pocket places it below the amount, with a 59px sparkline to the right; Signal right-aligns it directly beneath the amount within the existing compact row. Use tabular numerals and allow the group to wrap only when needed at narrow widths. The percentage follows the selected preview range, with its range in accessible text and a tooltip; unavailable changes use a muted dash. Live, Hourly, Daily and Fixed labels come from the actual pair. Saved, Delayed and Closed prevent cached or inactive feeds from claiming to be live. Keep same-base rows unchanged.

### Mobile PWA corrections

- Home-screen icons use the approved black Coin edge on an opaque white square: an explicit 180px Apple touch PNG and 192px/512px manifest PNGs. Keep the SVG favicon for browser tabs.
- Keep the Pocket base choices within the content gutter at phone widths; reserve their full 68px width. Keep the full base amount area at a stable height as its digits resize.
- Compact-header editing preserves focus and document position during amount updates and keyboard viewport changes. Actual vertical wheel/touch gestures, Escape and Close dismiss it; typing and cursor selection do not.
- Removal toasts stay on one line. Base preferences use explicit add/remove icon buttons beside the starting amount, with drag handles retained.
- During the regular FX weekend, confirmed valid closing rates use a static blue rail or dot and the status line “Weekend rates · markets closed”. Account for New York daylight saving. Offline, failed or unconfirmed delivery, rates already delayed at Friday's close, and crypto delays still show their normal warning.
