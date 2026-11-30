# Noat architecture and performance review

**28 November follow-up:** delivery/cache improvements and the tested uPlot replacement are implemented.
This document preserves the original investigation; see [chart rendering](chart-rendering.md) for the adopted design.

27 November 2026 · release 0.1.1 · source `b5362ef44eafd9f04a11ac33364bb807f445eb8c`

**Recommendation: retain Svelte 5/SvelteKit, optimize the data and cache paths, and prototype uPlot behind the existing chart UI.** There is a measured opportunity to reduce chart downloads substantially. There is also a simpler, demonstrated improvement to first conversion: compress public JSON responses in the self-hosted delivery path. A complete frontend rewrite has no demonstrated advantage for Noat.

This review made no application, dependency, deployment or account changes. It produced documentation and isolated experiments. It covers the public application and Docker architecture; deployment-specific research is maintained separately.

## Evidence and limits

The review combined source inspection, current primary documentation, a fresh production build in a temporary checkout, 20 baseline fresh visits, 12 additional visits in a compression A/B experiment, six offline reload checks, two targeted layout probes, and isolated chart import/interaction experiments. Context7's monthly quota was exhausted, so library research used official documentation directly. The available repository index did not contain this checkout; source files were inspected directly.

Mobile tests used Chrome 149.0.7827.54, a 390 × 844 viewport, device scale 3, touch enabled, 4× CPU slowdown, 150 ms network latency, 1.6 Mbps download and 750 Kbps upload. Each visit had an empty HTTP cache, IndexedDB and service-worker state; only the appearance preference was seeded. Ingestion was disabled. Both variants used the same saved market snapshot: revision 4764, 189 currencies, published 27 November at 13:57 UTC.

These are local lab results, not a production SLA or field Core Web Vitals result. They exclude public DNS/TLS, geography and cold-server startup. Page throttling does not control service-worker background throughput. Bytes below count completed response bodies at the readiness marker, not HTTP headers or unfinished transfers. The appearance seed does not imply that a completely new user has already selected Signal.

See [measurement data](architecture-review-measurements-2026-11-27.json), [framework research](research-frameworks-2026-11-27.md), and [chart research](research-charts-2026-11-27.md). The latter includes exact package versions, primary sources, reproducible import measurements, licenses and feature-parity requirements.

## Current loading behavior

Five-run medians per appearance:

| User-visible milestone | Pocket | Signal |
| --- | ---: | ---: |
| First contentful paint, including loader | 0.66 s | 0.66 s |
| Converter interface available | 1.64 s | 1.75 s |
| First conversion with rates | 2.45 s | 2.83 s |
| Indices list available | 1.97 s | 1.95 s |
| Indices selected history available | 2.36 s | 2.37 s |
| Indices Trend drawn | 2.91 s | 3.08 s |

An offline reload after installation restored conversion and the entered amount in **0.64 s / 0.66 s** in one sample per appearance. That demonstrates the existing saved-first path works in these tests; it is not a five-run offline median. All measured visits completed without page errors.

The converter transferred **78,021 bytes of JavaScript** and **11,799 bytes of CSS** by first conversion. Completed response bodies totaled **295,047 bytes in Pocket / 371,206 in Signal**. These include fonts and public data, not just framework code. The initial HTML was 3,054 bytes transferred, 24,794 decoded. The background core offline cache contained **229 entries / 2,622,135 decoded bytes**; that is a separate cost from initial JavaScript and is not an estimate of transfer size.

Both routes already use prerendered HTML. Heavy chart rendering and panels are deferred; Indices is a separate route/module. SvelteKit already supplies code splitting, preload generation and hashed assets. Replacing it with a blank SPA would give up useful HTML and could add a document → JavaScript → data waterfall. [Current route](../src/routes/+page.ts), [Indices route](../src/routes/indices/+page.ts), [SvelteKit performance](https://svelte.dev/docs/kit/performance), [SPA guidance](https://svelte.dev/docs/kit/single-page-apps).

The source also separates conversion/calculator/chart calculations from UI components, computes packed history in a worker, preserves newer snapshot revisions over late responses, and defers optional module installation. Those are valuable boundaries to retain.

## The strongest demonstrated improvement: public JSON compression

The directly served Node build precompresses static assets, but its public JSON API responses had no `Content-Encoding` even when the request accepted compression. On this frozen dataset:

| Response | Uncompressed | Gzip level 6 |
| --- | ---: | ---: |
| Catalog + latest-rate bootstrap | 72,172 B | 8,422 B |
| Initial five-target intraday response | 49,288 B | 942 B |
| Indices one-month summary | 29,853 B | 7,555 B |

The intraday response contains highly repetitive observations in this saved dataset; its compression ratio should not be assumed for every live window.

A temporary localhost proxy compressed JSON only. The application, data and static asset compression remained identical. Three alternating paired visits per appearance produced:

| First usable conversion | Baseline | JSON compression | Difference |
| --- | ---: | ---: | ---: |
| Pocket | 2.419 s | 1.946 s | 0.473 s sooner, 19.6% |
| Signal | 2.849 s | 2.077 s | 0.772 s sooner, 27.1% |

Offline reloads and the remembered amount passed in both variants. Interface-ready time did not consistently improve; this result concerns usable rates, not every startup milestone. Signal's compressed variant became usable before some font downloads completed, so its lower bytes-to-ready figure must not be interpreted as all those font bytes disappearing.

**Action:** make public JSON compression part of the supported Docker delivery path and verify it at the actual hosting edge. Prefer the reverse proxy when present, or a streaming-compatible server integration. Avoid recompressing the same shared snapshot separately for every visitor. SvelteKit's official Node adapter guidance explicitly recommends response compression, usually at the reverse proxy. [Node response compression](https://svelte.dev/docs/kit/adapter-node#Deploying-Compressing-responses).

## Which library could be smaller?

The chart engine is the strongest candidate. Noat already imports ECharts modules selectively; changing a full import to modular imports would not be a new optimization. Isolated builds with the same bundler/minifier measured these **vendor-only gzip sizes**, including CSS where needed:

| Chart option | Size | Assessment |
| --- | ---: | --- |
| Current ECharts registration | 188.9 KB | Existing behavior; actual application renderer chunk is about 190.2 KB. |
| ECharts without Toolbox | 181.9 KB | Small reduction; isolated interaction checks passed, full touch parity remains to test. |
| uPlot + CSS | 22.7 KB | Strongest focused replacement candidate; requires Noat interaction/styling integration. |
| Chart.js + zoom | 62.5 KB | More built-in chart behavior; persistent selection/handles remain custom. |
| Selected D3 scales, paths, axes, brush and zoom | 32.7 KB | Useful primitives; more chart behavior becomes Noat's responsibility. |

These are not feature-equivalent application bundles or proof of a runtime speed ranking. uPlot's custom tooltip, selection handles, touch/wheel integration and styling would add code. It also deliberately omits chart animation and automatic label-collision avoidance; Indices' current transition needs a decision or equivalent implementation. Its upstream performance table uses older library versions and cannot establish Noat's current ranking. [uPlot capabilities and limitations](https://github.com/leeoniya/uPlot#readme).

**Prototype one shared uPlot renderer for converter history and Indices Trend.** Keep the existing modal/sidebar, themes, statistics, accessible controls and data calculations. Preserve selected time bounds and zoom while switching the pair or amount, plus sparse-data behavior, wheel/pinch interaction, resizing and offline opening. Balance, Range and Pulse already use custom UI and do not require another chart library. Avoid permanently shipping two engines for these two similar time-series views.

The vendor gap is about 166 KB gzip before adapter work. It mainly benefits cold chart opening, direct Indices Trend loading and background offline installation. **It does not remove 166 KB from the default converter's initial JavaScript**, because ECharts is already deferred there. License notices still need distributing; the evaluated uPlot/Chart.js license texts do not require an on-chart logo. See the [full chart comparison](research-charts-2026-11-27.md).

## Architecture changes worth making first

1. **Prioritize the latest-rate path.** History, the hidden seven-day fallback preview and account discovery start immediately after hydration. In the first Pocket trace, account retrieval began at 1.156 s, archive/intraday work at 1.234/1.236 s, and bootstrap at 1.238 s. Arrange network discovery so bootstrap can start early, while applying its result only after saved data has had its first paint. Schedule secondary history/account work deliberately; retain instant local preferences and timely sync for existing accounts. Do not make offline installation block interaction. [Startup effects](../src/routes/+page.svelte), [Market startup](../src/lib/stores/market.svelte.ts), [saved-first helper](../src/lib/storage/saved-first.ts).

2. **Store history as individual cache records.** The converter stores up to 24 history entries and 48 MiB in one IndexedDB record. A read fetches that whole object, serializes/encodes the entire record and each entry, then selects the requested item. A write revalidates and rewrites the collection. Indices has a similar 5 MiB single-record cache. This is a source-evident scaling risk for an established offline installation, not a measured claim of a current 48 MiB stall. Use independently addressable entries and a small size/eviction index, atomic updates, bounded storage and a safe old-cache migration. The storage wrapper is not the underlying problem; swapping libraries while retaining this data shape would leave the work intact. [Converter cache](../src/lib/storage/public-cache.ts), [Indices cache](../src/lib/storage/indices-cache.ts).

3. **Separate visible delivery from collection.** Pause unnecessary browser polling/reconnection while a tab is hidden and refresh on return; coordinate tabs if measurement justifies it. Learn the server transport before opening a socket on a polling-only deployment. Limit legacy endpoint fallback to genuine compatibility cases: currently a failed bootstrap can trigger two additional requests during an outage. Preserve the latest validated snapshot with an honest age if refresh fails. Optional accounts must remain independent of public conversion. [Browser lifecycle and fallback](../src/lib/stores/market.svelte.ts).

4. **Keep slow maintenance outside minute publication.** Hourly/daily fetches and archive maintenance should not hold up publishing an already available minute snapshot. Retain one collection owner, bounded provider budgets, indexed reads and packed historical storage. Public reads should consume a published read model; page views must not trigger provider retrieval or backfill. SQLite remains appropriate for the current single-instance Docker model; changing the database does not remove client download, hydration or cache-serialization costs. [Runtime loop](../src/lib/server/node/runtime.ts), [SQLite guidance](https://sqlite.org/whentouse.html).

5. **Restore the chosen appearance without intermediate layout work.** Pocket requested four DM Sans files totaling 77,256 bytes; Signal additionally requested two IBM Plex Mono files totaling 75,340 bytes. Signal's fonts began later, after its appearance restored. The lab recorded approximately 0.167 layout shift for Signal versus 0.0014 for Pocket. A separate current-preference probe attributed the main movement to the base stage/watchlist changing geometry during appearance restoration, not just font metrics. The loading overlay can conceal some of this, so it is not a claim that every user sees a jump. Restore appearance and final shell geometry before reveal, and evaluate equivalent font consolidation/subsetting while retaining currency glyphs, weights and both designs. The fonts are already WOFF2. [Appearance styles](../src/routes/pocket.css), [device restoration](../src/lib/stores/device.svelte.ts).

6. **Optimize optional motion without changing the approved animation.** The dot timer's sampled SVG paths produce a separate approximately 93 KB gzip chunk. It is already deferred and the top rail remains the default. Test lossless packing or a visually equivalent representation against captured frames before replacing it. This is primarily an optional-feature/offline-install saving, not a default startup fix. [Dot renderer](../src/lib/components/DotRefresh.svelte), [countdown loader](../src/lib/components/RefreshCountdown.svelte).

The browser recorded main-thread tasks over 50 ms during loading, so byte counts alone do not prove there is no execution bottleneck. No source-level CPU profile in this review establishes the framework as their dominant cause. Long-task and field interaction measurements should accompany the next implementation comparison. [Long tasks](https://web.dev/articles/long-tasks-devtools), [field versus lab Web Vitals](https://web.dev/articles/vitals).

## Framework and module direction

| Alternative | Recommendation for Noat |
| --- | --- |
| SvelteKit, prerendered shell and deferred modules | Keep; this already fits the interaction-heavy, saved-first app. |
| Svelte + Vite with equivalent prerendering | First framework experiment only if profiling identifies material Kit startup cost. Reuses components but must replace navigation, HTML generation and offline graph integration. |
| Preact or Solid | Credible UI frameworks, but Noat requires a substantial port. Small runtime claims exclude application, charts, fonts, data and offline support. No equivalent-app advantage was measured. |
| Astro islands | Better suited to a mostly static surrounding site. Most of this converter shares interactive state, leaving a large eagerly hydrated island. |
| Qwik resumability | Changes startup scheduling, but device-only saved rates still require browser initialization. First interaction downloads and offline completeness need a full comparison. |

These are engineering assessments, not benchmark rankings. The [framework report](research-frameworks-2026-11-27.md) supplies the official sources and a controlled comparison plan.

For additional modules, preserve explicit module entries and independent data/cache budgets. Use a small module manifest for navigation, default-home handling and offline installation rather than copying startup logic into every page. The current precache partitioner infers the Indices route from generated code; an explicit build mapping would make that seam less dependent on compiler output as more modules arrive. Keep shared header styling and controls, but load each module's renderer/data only when needed. [Offline partitioning](../scripts/build/offline-modules.ts), [module worker](../scripts/build/module-worker.js).

The intended boundaries are:

```mermaid
flowchart LR
  D[Device preferences and amounts] --> V[Converter and Indices views]
  C[Small latest cache and per-entry history] --> V
  V --> R[Shared time-series renderer]
  P[Published public snapshots and history packs] --> C
  I[Scheduled collection and archive jobs] --> S[Persistent public data]
  S --> P
  A[Optional account sync] <--> D
```

This describes responsibilities, not a proposal to add a network service for each box.

## Suggested implementation sequence

1. Ship and measure public JSON compression, then improve bootstrap/secondary-task scheduling. Confirm first conversion, cached startup and offline behavior independently.
2. Migrate caches to individual records and fix hidden-tab/outage request behavior. Exercise a realistically populated cache and multiple tabs, not only a fresh profile.
3. Investigate appearance restoration/font cost; retain the approved Pocket/Signal layouts and interaction behavior.
4. Compare an otherwise identical uPlot implementation for both time-series views. Require full chart interaction, accessibility and offline parity before choosing it. Measure complete engine-plus-adapter bytes and cold chart readiness.
5. Reconsider Svelte/Vite only if a trace still identifies substantial framework-specific cost. Do not combine a framework rewrite with a chart/cache migration in the same experiment.

Research artifacts are under `/tmp/noat-architecture-20261127` and `/private/tmp/noat-chart-size-20261127`. The performance harness was copied into an ignored scratch folder to update its appearance assertion (`body.dataset.design`) and observe long tasks; the committed harness and application were not edited. The baseline was rebuilt in an isolated temporary checkout, so the normal preview build was not overwritten. The compression proxy was a disposable experimental server, not a production implementation.
