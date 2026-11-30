# Approved demo → production ticket audit

Audited 18 November 2026 against `Noat.md`, `DESIGN.md`, `design-demos/README.md`, approved `design-demos/dist/{app.js,calculator.js,base-card.js,swipe.js,scroll-header.js}`, `design-demos/check.mjs`, all 15 local tickets and `/private/tmp/noat-launch-demo-handoff.md`. The owner requested explicit preservation of the approved demo in production tickets. Acceptance details below are included in the corresponding local tickets. Ticket 06 changed to implemented during this audit.

## Coverage map

| Approved feature family | Production ticket | Assessment |
|---|---|---|
| Pocket £100 / USD EUR JPY CAD AUD, editable comparisons, raw/incomplete input, zero, tiny values, sources/age | 02; live/cache continuations 03/04/09 | Covered; explicitly retain focus-only behavior and fixed edited amount during ticks below. |
| Pocket Wallet / Signal Index, brand, fonts, flags/coin marks, wide amounts, responsiveness | 06; 07 motion | Covered at family level; exact visual/focus requirements should refer to DESIGN.md and approved index.html rather than other studies. |
| Independent ordered comparison and 1–5 base lists, empty list, matching-base row, migration/storage, per-base memory | 06 | Covered; clarify shared-calculator fallback in 08 and restore editable row when base changes. |
| Preferences drafts, custom starting amounts, appearance retention; Menu / Add currency / reorder | 06; transfer 12 | Draft/cancel, precise menu entry points and icons are absent from criteria. |
| Base direction/wrap, pointer/hovering trackpad physics, remove-only row, reveal options, Undo | 07 | Covered generally; release timing, cancellation, timeout/index and wheel-tail cases need explicit criteria. |
| Sticky circle / inline compact editor / focus / layers / no scroll-generated ring flashes | 07 | Covered generally; geometry, full amount, arrows, inert layers and reduced-motion focus regression need explicit criteria. |
| Four-op base + row calculator, exact fractions, precedence/left associativity, 16-digit repeating results | 08 | Explicitly covered already. No missing calculator ticket. Add UI/apply gating and exact memory/reset cases below. |
| List-first chart; sparkline/Chart entry; desktop side panel/mobile modal; 7 ranges; base anchor | 10/11 | Covered generally; Escape, all ranges visible, accessible chart statistics and focus target need explicit criteria. |
| Saved setup/QR/link preview and replacement; local-only amounts/appearance/base membership/defaults | 06/12/14 | Covered, including photo/camera extensions for production. |
| Real data/offline/sync replacing illustrative demo behavior | 01/03/04/05/09/10/11/13/14/15 | Covered. Keep sample histories/rates/offline switch out of release behavior. |

## Proposed acceptance additions (existing scope only)

### 02 or 15: amount edit regression

- [x] Focusing or selecting any amount field alone leaves conversion driver, values, base memory and chart anchor unchanged. Preserve raw text/caret during edits; provider updates keep the edited currency/amount fixed. Verify there is no value or focus-ring flash when simply tapping a field.

Evidence: `Noat.md:33–34`; reference only changes amounts on input (`app.js:310–330`). This is behavioral acceptance, not a claim that the reference has a separate “flash” implementation.

### 06: finish the interaction inventory

- [x] Header has Coin edge wordmark, Base calculator immediately left of Menu, and Add currency beside Currencies. Menu opens Preferences (sliders icon), Reorder currencies (arrows icon, opens ordering) and Transfer setup (QR icon); all icon controls have accessible names and Escape restores Menu focus.
- [x] Preferences uses a draft: Save commits appearance, selected bases, validated individual defaults and comparison order; Cancel/Close discards edits. Appearance changes preserve selected base, comparison order and current conversion. Base selection uses the whole catalog and does not alter comparison membership/order; a row ceases to be grey/read-only when another base becomes active.
- [x] Match DESIGN.md's approved typography, narrow-width amount fitting/spacing, Wallet edge dimensions and Signal tab/card geometry in both appearances. Preserve the approved focus rings: base ink, padded 2px amount outline, label-level appearance focus and action rings inside trays.

Evidence: `DESIGN.md:202–235`; `app.js:384–412,554–640`; `base-card.js:32–68`. Use supplemental unchecked criteria if already-verified 06 criteria remain checked; absence from criteria alone does not invalidate 06's implementation.

### 07: precise gestures and Undo

- [x] Removal tray is visible while dragging with touch, mouse and a hovering horizontal trackpad; crossing threshold changes its ready state, but a held pointer never removes the row before release. Short/reversed/cancelled gestures settle back. Wait for exit settling before changing membership and suppress the post-drag click.
- [x] Undo remains available for ten seconds and restores the original comparison index without changing base membership/order. One wheel gesture, including a one-event distance or sustained momentum tail, commits at most one row; normalize wheel units and preserve vertical scrolling/pinch zoom.
- [x] Options opens by swipe, click/tap or keyboard and moves focus to an actionable tray control; Escape closes it and returns focus to Options. Matching-base rows never expose right-side options. Verify these focus assertions with normal AND reduced motion.

Evidence: `DESIGN.md:231`; `app.js:86–99,156–179,220–255`; `swipe.js:50–174`; `check.mjs` gesture fixtures cover held release, single-event wheel, reversal and momentum. Exact threshold constants are reference mechanics, not new mandatory product settings.

### 07: compact toolbar and focus

- [x] Dock only when the full base card can pass the toolbar (short lists retain the card amount). Circle sits over the coin with wordmark behind it and no bleed. Opening expands across the SAME toolbar row, keeps cards in place, shows active flag/code/full working amount, arrows only for multiple bases and Close, focuses the field and selects its entire value.
- [x] Expanded editor replaces the brand/buttons visually and makes hidden controls noninteractive. Its edits and base switches stay synchronized with the full card and per-base memory. Scroll/pan in either direction (including at the end of the list), Escape or Close collapses it; returning to the top restores the full card. Scroll-driven focus transfers show no incidental ring flash while deliberate keyboard focus stays visible.
- [x] Assert actual `document.activeElement`, full selection and working Escape for compact editor in both appearances, desktop/mobile and reduced motion; do not accept merely selected text. Preserve visible, unclipped compact focus rings.

Evidence: `Noat.md:37`; `DESIGN.md:227,235`; `scroll-header.js:29–39,56–73,75–142,145–165`; `styles.css:73–112`. Handoff documents a reproducible reduced-motion defect: row Options and mobile compact editor can leave focus on body; carry the interaction, fix the defect during production port, and prove focus.

### 08: calculator completion and exact memory/reset semantics

- [x] The 400px calculator shows total/currency/Close then the expression and shared keypad with ÷ × − + down the right. Keyboard supports ASCII `*`, `/`, `-` as well as displayed operators, decimal/negative amounts, Clear, Backspace and sign toggle. Pointer keypad presses keep caret AND focus indicator steady. Tick is disabled until complete/valid; Enter or `=` applies only valid totals; Escape/Close discards without any converter mutation and restores an appropriate target focus.
- [x] Applying the base calculator clears all remembered base overrides and installs one numeric working amount for every base. Subsequent valid manual base edits override only that base; switching uses manual edit → shared calculator → configured default → initial default. Row calculator applies only its selected conversion and preserves all base overrides/shared amount. Persist these local working states across reload.
- [x] Show Reset whenever shared calculator amount exists, ANY remembered base differs from its own default, or the currently converted base value differs from its default. One reset clears shared and all remembered working amounts, restores every configured default and recalculates comparisons. Compare decimal numeric equality exactly (10 = 10.00; do not hide a real long-decimal difference).
- [x] Retain bounded input validation from the reference evaluator (512 characters, operands/final result within ±1 trillion); exercise `2+3*4=14`, `24/4*2=12`, `1/3*3=1`, repeating `2/3`, negative operands, incomplete input and division by zero. Do not convert exact intermediate fractions to floating point.

Evidence: `Noat.md:34–40`; `DESIGN.md:229,231`; `calculator.js:1–81`; `app.js:421–506`; `base-card.js:11–24`; `check.mjs:36–61,78–107`. ±1 trillion/512 are existing reference trust-boundary constraints, not added functionality.

### 10/11: complete approved chart interaction

- [x] Both sparkline and Chart action open the selected-base pair; Close AND Escape return focus to that row's sparkline/chart button. Desktop is a side panel; at 790px and below use a full-screen modal, including responsive switching while open.
- [x] All seven range controls remain visible on narrow screens and expose the selected range accessibly. Retain unit/base, period-low and period-high text and an accessible chart description alongside real observations. Comparison amount edits do not alter chart or 24-hour change anchor; switching base updates both.

Evidence: `DESIGN.md:214,233`; `app.js:200–213,259–283,355–359`; `index.html:70–80`. Production sparse/missing/gap/source behavior already belongs to existing history criteria; do not copy 65-point synthetic assumptions.

### 15: verify rather than silently inherit reference bugs

- [x] Run approved-demo parity journeys for both appearances at desktop/mobile and normal/reduced motion, including the calculator/memory/reset cases above, keyboard Options and compact-editor actual focus/full selection/Escape, focus-only non-mutation, Undo order, and no unwanted focus flashes or clipped rings. Record device/browser limitations separately.

Do not create more tickets or start blocked feature implementation for these additions. Parent can append the exact criteria to existing tickets and dispatch 07/08 after reconfirming direct blockers.

Checks skipped: no production code review or browser rerun; this report maps requirements and inspected reference code. Risk: the reference has known reduced-motion focus defects and synthetic data, so copying it verbatim cannot establish production parity or readiness.

## Release verification follow-up — 18 November 2026

The additions above were exercised in ticket 15 through domain/Worker, dev-browser, packaged offline/history suites and the repeatable real-reference browser audit. Supplemental ticket 06 draft/header assertions were added and all four Pocket/Signal desktop/mobile screenshots inspected. See `release-verification.md` for exact bounded evidence, test timing sensitivity and pending physical hardware, provider/account, hosted-usage and 48-hour gates. This follow-up supersedes the initial audit’s no-browser-rerun limitation; it does not certify a public release.
