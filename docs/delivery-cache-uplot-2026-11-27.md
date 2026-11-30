# Delivery, saved history and uPlot comparison

**28 November update:** the user approved the compared uPlot renderer for the main app. ECharts has been
removed from its dependencies. The figures and comparison findings below describe the earlier experiment;
see [the adopted architecture](chart-rendering.md) for the current implementation.

The main application now delivers usable rates sooner and reads saved histories individually. The uPlot
prototype uses the same chart panels and interactions in a separate worktree; the main app keeps ECharts.
No framework or database replacement was needed.

## Measured result

Production Node builds, identical frozen public rates (revision 4764, 189 currencies), Chrome 149.0.7827.54,
390 × 844 mobile viewport, DPR 3, 4× CPU slowdown, 150ms latency, 1.6 Mbps download and 750 Kbps upload.
Each cell is the median of five fresh visits per appearance/build. Runs alternate between builds. The
converter comparison has 20 visits; the final three-way indices comparison has 30. Browser HTTP cache,
IndexedDB and service workers start empty for every measured visit.

| Ready to use | Original | Delivery/cache improvements | Improvements + uPlot prototype |
| --- | ---: | ---: | ---: |
| Pocket conversion | 2.448 s | **1.855 s** (24.2% sooner) | Same deferred-renderer startup design; not separately timed |
| Signal conversion | 2.783 s | **2.013 s** (27.7% sooner) | Same deferred-renderer startup design; not separately timed |
| Pocket indices chart | 2.809 s | 2.680 s | **2.086 s** (25.7% sooner than original) |
| Signal indices chart | 3.021 s | 2.892 s | **2.173 s** (28.1% sooner than original) |

The uPlot chart becomes ready 22.2%/24.9% sooner than the optimized ECharts build in Pocket/Signal.
Converter interface readiness itself was broadly unchanged: 1.630 → 1.665 s in Pocket and 1.697 → 1.707 s
in Signal. The improvement is getting usable rates into that interface sooner. FCP includes the loader,
so it is not the conversion-readiness metric.

One saved offline reload per appearance/build retained the typed amount: Pocket 629 → 650 ms, Signal
703 → 666 ms. These are sanity samples, not evidence of an offline-startup speed change.

## What changed in the main app

- Compress bounded public JSON with gzip, reusing an 8 MiB/64-entry content cache and coalescing duplicate
  compression. Private/account responses do not enter it. The bootstrap on this dataset drops from
  72,172 B to 8,422 B; static delivery already used compressed assets.
- Give saved rates their first paint, then prioritize bootstrap over background previews/account discovery.
  Slow bootstrap work has a 500ms escape for secondary work; explicitly opening a chart starts it immediately.
- Learn polling-only transport before opening a socket. Pause delivery work in hidden tabs and refresh on
  return. Preserve reconnect backoff while polling succeeds. Only 404/405 invokes legacy compatibility reads.
- Return a mutable response wrapper for cached bootstraps, so delivery adapters can safely add transport
  headers. The final connected-preview check exposed and fixed a cache-hit 500 that ordinary in-memory
  cache mocks had not reproduced; the new regression uses genuinely immutable response headers.
- Preserve a validated shared bootstrap for database-read failures with its original dates and a stale flag.
  A stale fallback never triggers a fresh-update confirmation.
- Keep slow matrix retrieval and archive maintenance outside subsequent minute publication. Collection
  remains server-owned and independent of individual page views.
- Replace whole-collection history reads/writes with individual IndexedDB records and a small transactional
  size/revision index. Keep storage bounds, migration rollback, concurrent newer-write protection and
  future-schema preservation.

The data-transfer results above are from the direct Docker/Node delivery path. They do not establish the
compression or latency of another deployment edge. Verify actual deployment response headers at release.

## Populated history-cache comparison

A separate Chrome measurement used eight schema-valid synthetic history batches: twelve currencies and
193 captures per batch. The legacy collection is **10,828,359 bytes**; the selected batch is **1,353,465 bytes**.
Both versions use the same fixture and endpoint validator at 4× CPU slowdown. Three fresh contexts per
version, ten ordinary reads and five writes per context, alternate versions.

| Operation | Old collection | Individual records |
| --- | ---: | ---: |
| Read one saved history, median of 30 | 234.4 ms | **68.3 ms** (70.9% less) |
| Save one history, median of 15 | 367.0 ms | **78.2 ms** (78.7% less) |
| First read, median of 3 | 261.5 ms | **354.7 ms**, including one-time migration |

Migration is an explicit one-time cost. It happens in background history restoration after the saved-rate
startup path, and failed writes leave the legacy record intact. It must not be described as a faster first
migration. These are cache-operation timings, not whole-app load or interaction-latency scores.

## uPlot prototype

The prototype replaces the shared detailed renderer for converter history and Indices Trend. It preserves
Pocket/Signal panels, colors, pair and amount controls, period statistics, tooltips, direct range selection,
adjustable keyboard/touch grips, wheel/pinch zoom, Fit, theme changes, resizing, focus return and saved offline
charts. Amount and pair changes retain time-axis zoom and selected dates. The 24H fallback and honest longer
history gaps still use the existing domain functions. Balance, Range, Pulse and tile sparklines are unchanged.

| Chart rendering chunks, including both renderer entries and their CSS | ECharts | uPlot prototype |
| --- | ---: | ---: |
| Uncompressed | 570,333 B | 64,626 B |
| Gzip, as served by this build | 191,386 B | **27,248 B** (85.8% smaller) |
| Brotli, as served by this build | 161,938 B | **24,464 B** (84.9% smaller) |

The connected-preview smoke check observed 2,623,045 decoded bytes in the main converter asset cache
and 2,118,809 bytes in the uPlot cache: 504,236 bytes (19.2%) less. Both reopened the saved converter chart
offline with the entered amount retained. This is an installed-asset footprint, not a download-speed test.

These are application renderer chunks, including the custom uPlot interaction adapter. They exclude
shared app/domain chunks. Only one engine is bundled in each build. The chart engine is already deferred
on the converter route, so this is **not** a 164 KB reduction to the converter's initial JavaScript.

uPlot needs custom pointer/tooltip/selection integration. Axis tick placement and tooltip text rendering
are slightly different; the existing panels and controls are retained. The indices reveal is implemented
with a reduced-motion-aware 380ms animation. Its MIT notice is distributed with the prototype. Physical
Safari/iOS and Android checks remain a release check beyond Chrome's emulated touch tests.

Local review:

- Updated main preview: http://127.0.0.1:8797/?module=converter
- uPlot preview: http://127.0.0.1:8798/?module=converter
- Indices comparison: `/indices` on either preview.
- Worktree: `.scratch/uplot-prototype`, branch `codex/uplot-prototype` (local working changes).
- Both preview URLs now run the adopted uPlot renderer. The isolated prototype remains in its worktree
  as a record of the comparison; its portable patch was retired after integration.

## Verification

- Main type checks: zero errors/warnings. Unit tests: 112 passed, one optional PostgreSQL integration test
  skipped without a configured account database.
- Main browser suite: all 154 cases passed across the full run and targeted reruns. Initial failures led
  to a reconnect-backoff fix and cache-layout assertion updates; preview server restarts were removed
  from the test setup. Chart, calculator, gesture, ordering, preference and module behavior remained covered.
- Main offline suite: all 21 cases passed across the full run and affected-case reruns.
- uPlot: all 25 existing targeted chart/startup/live/history browser cases, two added index tooltip/pinch/theme
  cases and four production history layout/focus/reduced-motion cases passed. Its full 21-case production
  offline suite passed, including unopened panels, module navigation, migration rollback and future schemas.
- Final connected-preview checks passed for both builds: conversion, indices, amount preservation and
  offline chart reopening, with no browser errors. Twenty repeated reads against the repaired adapter
  returned 200 and the expected polling capability, including concurrent cache hits.
- Final builds and type checks pass. The separate deployment adapter also assembles and builds with these
  shared changes; its repository boundary check found no private implementation references in public files.

## Reproduce and interpret

### Visual follow-up — 28 November

Compared both engines using identical frozen API responses, in Pocket and Signal at 1280px and 390px.
The 32 captures covered 24H, 1M and 5Y converter history plus Indices Trend. The curves visually matched;
converter period low, high and change statistics matched in all twelve paired converter comparisons.
No browser errors occurred.

The prototype had omitted the numeric scale endpoints because its default tick generator only emitted
rounded interior ticks. Explicit upper/lower labels now restore them, with nearby ticks removed when
they would crowd the boundary. Intermediate tick spacing, date formatting and tooltip presentation
still differ slightly from ECharts. The main application continues to use ECharts.

Seven focused browser tests passed, including a new boundary-label regression across resize/zoom and
small numeric ranges. Both connected previews retained the entered amount and reopened their chart
offline. Type checking and the replacement prototype build passed. The speed/bundle measurements above
precede this label-only follow-up; they were not re-measured for this adjustment.

### Benchmark reproduction

Use isolated production servers with separate copies of the same database and `NOAT_DISABLE_INGEST=true`.
The baseline was built from `b5362ef`; the candidate adds the working delivery/cache changes. Avoid running
other builds or browser tests while measuring.

```sh
CHROME_EXECUTABLE='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
COMPARISON_ORIGIN=http://127.0.0.1:14225 \
node scripts/measure-first-load.ts http://127.0.0.1:14224 before /tmp/first-load.json 5

CHROME_EXECUTABLE='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
COMPARISON_ORIGIN=http://127.0.0.1:14225 PROTOTYPE_ORIGIN=http://127.0.0.1:14226 \
node scripts/measure-indices-load.ts http://127.0.0.1:14224 /tmp/indices-load.json 5

CHROME_EXECUTABLE='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
node scripts/measure-history-cache.ts /path/to/baseline-checkout /tmp/history-cache.json
```

Raw results: [converter visits](delivery-first-load-2026-11-27.json),
[final indices visits](uplot-indices-performance-2026-11-27.json),
[populated cache operations](history-cache-performance-2026-11-27.json).

The recorded speed runs preceded the final cached-response wrapper fix and small axis-label/marker
polish in the prototype. The bundle-size table describes the reviewed build; the final unit, chart-gesture
and connected-preview checks ran after those edits. The server fix does not alter response payloads.

Local testing excludes public DNS, TLS and geographic latency. It applies page-level CPU/network
throttling; service-worker background traffic is not a controlled throughput measurement. Readiness
observes usable state and an initialized visible canvas, not the completion of its opening animation.
Transfer counts include completed response bodies at that point, not in-flight bytes or headers; some
fonts finish later in faster runs. Five samples and emulated CPU/network conditions are useful comparisons,
not universal real-device guarantees or an INP benchmark.
