# Chart rendering

uPlot 1.6.32 renders Converter history and Indices Trend. The user approved the replacement on
28 November 2026 after comparing both appearances and mobile/desktop layouts. ECharts is no longer
an application dependency. uPlot's MIT notice is distributed at `static/licenses/uplot-MIT.txt`.

## Responsibilities

- `TimeSeriesPlot` owns the canvas, aligned time-series columns, axes, tooltip, pointer selection,
  wheel/pinch zoom and lifecycle cleanup. Application timestamps remain milliseconds; the adapter
  converts to seconds at the uPlot boundary.
- The history and index renderers prepare colors, labels, segments and scales. Long history retains
  gaps and source boundaries; 24H connects available collected observations. It never invents samples.
- `HistoryChart` and `IndexTrend` retain the accessible panels, statistics, selection grips, keyboard
  controls, focus management and saved preferences. Statistics come from the domain calculations,
  including daily detail for downsampled history, rather than the rendered pixel positions.
- Source attribution remains in About → Data sources. Balance, Range, Pulse and card sparklines do not
  load uPlot or any second chart library.

## State and interaction contracts

Changing the displayed amount or reciprocal pair preserves the x-axis viewport and selected dates.
Incoming live observations preserve absolute visible times while zoomed. Range changes reset the domain;
theme changes and resizing retain selection/zoom. Fit clears selection and restores the full range.

Dragging selects a period. Larger edge grips resize it with mouse, touch or keyboard. Wheel and two-finger
pinch zoom without mode buttons. Pointer interaction has no focus outline; keyboard focus stays visible.
Tooltips use text nodes. Scale endpoints remain labelled; interior ticks too close to them are omitted.
The indices reveal respects reduced motion. Disposal removes pointer listeners, tooltips and the uPlot instance.

## Delivery and offline behavior

The converter imports its renderer when a detailed chart opens. Indices Trend imports its renderer while
its requested data loads. The common adapter is shared between the two entries and bundled only once.
Existing offline dependency traversal caches its JavaScript and CSS so saved charts and unopened panels
work without a connection. The replacement does not change data collection, API contracts or cache schemas.

The previous [comparison](delivery-cache-uplot-2026-11-27.md) measured about 86% less compressed renderer
code and faster first-load indices. Those timings belong to the documented lab builds, not a new release
or a real-device guarantee. The converter's detailed chart was already deferred.

## Verification

Run `pnpm check`, `pnpm test`, `pnpm test:e2e`, `pnpm build`, and the production offline/history suites.
Use separate checkouts or build directories when running production builds and Vite browser tests.

`history-interactions.spec.ts` covers Pocket/Signal at mobile/desktop widths, zoom, selection grips,
amount and pair changes, focus and reloads. `uplot-parity.spec.ts` covers numeric scale bounds and indices
tooltip/pinch/theme behavior. The existing live-history, loading, fallback, About and offline suites
continue to exercise the same public user journeys. Physical iOS/Safari and Android checks remain part
of release testing beyond Chrome's emulated touch coverage.

The ignored historical design study retains a self-contained former renderer under `design-demos/vendor`;
it is excluded from the production and container builds.

### Adoption checks — 28 November 2026

- Type checking: no errors or warnings. Unit tests: 112 passed; one optional Postgres test skipped.
- All 159 browser cases passed across the full run and the affected-case rerun. Header expectations were
  updated for the source footer moved into About. Header-only tests now use fixed index responses so a
  rapid suite does not exhaust the shared API guard; production request limits were retained.
- All 21 production offline cases and all four production history layout/focus/reduced-motion cases passed.
- The final history/index renderer entries plus their CSS total 64,889 bytes raw, 27,370 bytes gzip and
  24,581 bytes Brotli. The gzip total is 85.7% below the original 191,386-byte ECharts comparison build.
  These totals exclude app/domain chunks already shared with the page. No new timing benchmark was run.
- ECharts and its rendering dependency are absent from the application lockfile and generated client assets.
