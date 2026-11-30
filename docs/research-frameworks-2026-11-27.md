# Framework and rendering architecture review

Research date: 27 November 2026. Scope: Noat 0.1.1, fastest fresh mobile visit,
saved-rate startup, offline modules, gestures, calculator, charts, and both Pocket
and Signal. This is a source review and proposed experiment, not a benchmark of
alternative implementations.

**Recommendation: retain Svelte 5 and SvelteKit for the application.** Preserve the
existing prerendered shells, saved-first startup, deferred panels and separate
Indices module. If profiling shows that Kit's client startup or router accounts
for a material part of usable-startup time, compare a small Svelte/Vite variant
before considering a UI-framework rewrite. No source found establishes that
Preact, Solid, Astro or Qwik would make this particular application faster overall.

Context7 was attempted first, as required, but its library-resolution request
returned a monthly-quota error. Framework facts below therefore use official
documentation. Some live documentation describes newer major versions than this
repository uses; architectural concepts are distinguished from a version-specific
upgrade recommendation. No alternative package versions or implementation timings
are assumed.

## What Noat currently does

The lockfile resolves **Svelte 5.57.3, SvelteKit 2.70.4, Vite 8.3.8 and Tailwind
4.3.5**. Svelte's manifest range starts at 5.46.4; that is not the resolved version.
These are observations of this checkout, not claims about the latest releases.
See [package.json](../package.json) and [pnpm-lock.yaml](../pnpm-lock.yaml).

- Both application routes export `prerender = true`. The initial document is a
  public HTML shell produced at build time; it does not require rendering each
  visitor's application on the server. The client hydrates it and restores device
  state. See the [converter route](../src/routes/+page.ts),
  [Indices route](../src/routes/indices/+page.ts) and
  [SvelteKit rendering model](https://svelte.dev/docs/kit/page-options).
- Converter startup loads preferences, restores validated rates and then starts
  refresh/streaming. `showSavedFirst` bounds storage waiting at 150 ms and gives
  saved data a paint opportunity bounded at 100 ms. These are maximum waits, not
  an unavoidable 250 ms delay. A fresh device has no saved market snapshot and
  still needs an initial data response. See
  [Market.start](../src/lib/stores/market.svelte.ts),
  [showSavedFirst](../src/lib/storage/saved-first.ts) and
  [route startup](../src/routes/+page.svelte).
- Panels use a deferred entry; the history renderer is dynamically imported;
  Indices code/data are separate from converter startup. Indices warms its chart
  renderer while its own data loads. See [panels](../src/lib/components/panels.ts),
  [HistoryChart](../src/lib/components/HistoryChart.svelte),
  [Indices](../src/routes/indices/+page.svelte) and
  [ModuleSwitcher](../src/lib/components/ModuleSwitcher.svelte).
- Offline installation has its own schedule and dependency graph. Converter
  panels are included even if unopened; Indices is cached after a visit.
  The build transform inspects Kit's generated route graph. Replacing Kit therefore
  requires adapting this machinery as well as UI navigation. See
  [offline installation](../src/lib/storage/offline-install.ts),
  [module partitioning](../scripts/build/offline-modules.ts) and
  [Vite configuration](../vite.config.ts).
- The Node service still owns public data APIs, ingestion, streaming and optional
  account features. A static frontend alone cannot replace those functions.
  The public self-hosting boundary remains the Docker deployment. See
  [server lifecycle](../src/hooks.server.ts),
  [bootstrap endpoint](../src/routes/api/rates/bootstrap/+server.ts) and
  [hosting documentation](hosting.md).

The recorded [Indices integration experiment](indices-performance.md) measured
76,247 encoded JavaScript response-body bytes completed by first conversion, and
293,180/369,339 bytes across all completed responses for Pocket/Signal. Its FCP
included loading UI, while useful conversion arrived later. Its five-run medians
and separate decoded offline-cache sizes are useful evidence about *that tested
build*. They are neither a measurement of framework-only bytes nor a fresh
measurement of this checkout after later startup changes. Signal's font requests
also make appearance part of any fair comparison.

## Alternatives

The effects and migration costs below are engineering inferences from the linked
mechanisms and Noat's source, not measured speed rankings.

| Choice | Potential benefit | Work that remains or moves | Noat assessment |
| --- | --- | --- | --- |
| Retain SvelteKit + prerendered shells | Keeps automatic route splitting, asset preloads and the working navigation/PWA integration. | Hydration, storage restore, data validation and client interactions still run. | Best supported default; optimize the actual critical path first. [Kit performance](https://svelte.dev/docs/kit/performance) |
| Svelte + Vite, with two explicit module entries and prerendered HTML | Could remove Kit's client router/bootstrap while reusing Svelte components and rune-based controllers. | Must supply HTML generation, route/deep-link behavior, error handling, scroll/focus restoration, module caching and API integration. Svelte's runtime and compiled components remain. | Most informative first alternative spike because it isolates the application-framework cost. [Svelte](https://svelte.dev/docs/svelte/overview), [Vite SSR](https://vite.dev/guide/ssr) |
| Preact with Vite and equivalent prerendering | A small component runtime; optional signals may suit frequently updated values. | Equivalent application code, hooks/state, routing, hydration, charts, data/storage and PWA behavior must be counted. Svelte components/controllers require a port. | Plausible challenger, but its advertised core size is not a Noat payload estimate. [Preact API](https://preactjs.com/guide/v11/api-reference/), [signals](https://preactjs.com/guide/v11/signals/) |
| Solid with Vite and equivalent prerendering | Fine-grained reactive updates can limit DOM work to dependent expressions. | Hydration and browser data initialization remain; templates, reactive lifetimes and Svelte-specific interactions need a rewrite. | Technically suitable for the interactive product, with no demonstrated advantage over this Svelte implementation. [Solid reactivity](https://docs.solidjs.com/concepts/reactivity/), [rendering and hydration](https://docs.solidjs.com/concepts/rendering-and-ssr/) |
| Astro with Svelte islands | Leaves static content without a client runtime and hydrates selected interactive regions independently. | A large interactive converter island still loads its Svelte state/behavior. Splitting linked controls into many islands adds coordination and lifecycle boundaries. | Useful for a separate content/help/marketing surface; weak migration case for the main converter and Indices screens. [Astro islands](https://docs.astro.build/en/concepts/islands/) |
| Qwik/resumability | Serializes server-produced state/listener information and can fetch behavior on demand instead of replaying the whole component tree. | Client-only saved state must still be read; first actions may need chunks; charts and browser integrations need execution. Offline completeness still requires a deliberate chunk/data cache. | A meaningful architectural alternative, but a large rewrite with uncertain benefit for immediate, locally personalized interaction. [Resumability](https://qwik.dev/docs/concepts/resumable/), [bundle optimization](https://qwik.dev/docs/guides/bundle/) |

### A smaller library is not necessarily a smaller usable application

Preact's site advertises a roughly 3 kB React alternative, but its API reference
separates the core renderer from hooks and compatibility utilities, and documents
hydration as work that attaches listeners and establishes the component tree.
Count the chosen configuration and application, not the homepage number.
[Preact homepage](https://preactjs.com/),
[API reference](https://preactjs.com/guide/v11/api-reference/).

Likewise, compiled Svelte is not zero JavaScript: it produces component code and
uses a runtime. Solid's fine-grained dependency model and Svelte's granular state
updates are both relevant to a calculator and streaming values. These descriptions
do not establish which executes Noat's workload faster. Measure computations,
DOM/layout work and chart behavior separately.
[Svelte overview](https://svelte.dev/docs/svelte/overview),
[Svelte state](https://svelte.dev/docs/svelte/$state),
[Solid reactivity](https://docs.solidjs.com/concepts/reactivity/).

The comparison must include HTML, CSS, fonts, initial data, required JavaScript,
later interaction chunks and offline installation. Changing the component library
does not by itself reduce Noat's font files, history data or ECharts renderer.
Those costs originate in [appearance styles](../src/routes/pocket.css),
[history rendering](../src/lib/components/history-renderer.ts) and
[Indices rendering](../src/lib/components/indices/index-renderer.ts).

### Static shells, islands and resumability address different costs

Noat already has the central benefit of a static shell: public HTML can be served
and cached independently of live rates. Changing to a blank client-only shell
would remove that rendered starting point. SvelteKit explicitly warns that a
client-only SPA can add document → JavaScript → data network dependencies,
especially on mobile. Keep real HTML in any Svelte/Vite comparison.
[SvelteKit SPA guidance](https://svelte.dev/docs/kit/single-page-apps).

Astro's main saving comes from leaving regions static. For Noat, amounts, base
currency, comparisons, status, menu state, appearance and chart selection interact.
Inference: most of the useful screen becomes an eagerly hydrated island, limiting
the available saving. The existing deferred panel/chart boundaries already capture
some of the same load-only-when-needed idea without changing the rendering model.
[Astro islands](https://docs.astro.build/en/concepts/islands/),
[converter](../src/routes/+page.svelte).

Qwik's server-serialized state cannot contain a snapshot that exists only in a
visitor's IndexedDB. Inference: restoring that snapshot and displaying the visitor's
chosen values still creates immediate browser work. Qwik documents that visible
tasks eagerly execute browser-only code and that excessive chunk subdivision can
create request waterfalls. A fair Qwik trial must test the first amount edit,
first gesture and first chart opening, not just a static first paint.
[Qwik tasks](https://qwik.dev/docs/core/tasks/),
[bundle optimization](https://qwik.dev/docs/guides/bundle/),
[Noat public cache](../src/lib/storage/public-cache.ts).

Offline is a separate contract in all these models. Lazy code is unavailable
offline until cached. Workbox documents versioned precaching and warns that
speculative downloads trade bandwidth for future availability. Noat deliberately
makes a different promise for converter panels and optional modules; preserve that
promise in every candidate.
[Workbox precaching](https://developer.chrome.com/docs/workbox/modules/workbox-precaching/),
[precaching tradeoffs](https://developer.chrome.com/docs/workbox/precaching-dos-and-donts/),
[offline module tests](../tests/offline/modules.spec.ts).

## Changes worth considering without a framework rewrite

1. **Attribute startup before replacing it.** Separate time spent in module
   discovery/download, Kit startup, Svelte hydration, device/cache restoration,
   network data and first useful paint. Inspect traces for long tasks and resource
   contention. A loading-screen FCP or total bundle-size reduction is insufficient
   evidence of a quicker first conversion. See the existing
   [first-load harness](../scripts/measure-first-load.ts) and
   [performance method](indices-performance.md).
2. **Keep the route and feature boundaries.** Converter, Indices, panels and chart
   code have different urgency. Check whether first-screen downloads and background
   offline installation compete for bandwidth. Do not automatically turn every
   component into a separate chunk: Vite already preloads direct dependencies of
   dynamic imports, while latency and shared chunks still matter.
   [Vite build optimizations](https://vite.dev/guide/features#build-optimizations),
   [current panel entry](../src/lib/components/panels.ts).
3. **Treat data bootstrapping as an independent experiment.** For a genuinely fresh
   visit, earlier retrieval of the public bootstrap response may matter more than
   the renderer. Compare that within SvelteKit first. Embedding public data in a
   server response is another option, but would need a deliberate freshness,
   caching and offline-revision design. It does not replace local saved-state
   restoration and should not be conflated with a library migration.
   [Current bootstrap flow](../src/lib/stores/market.svelte.ts),
   [Kit data inlining](https://svelte.dev/docs/kit/performance).
4. **Preserve the portable domain layer.** Conversion, calculator and chart-data
   functions already live outside UI components. Keep those contracts usable by a
   comparative shell; avoid introducing a second framework abstraction layer before
   evidence justifies one. The rune-based stores and Svelte components remain the
   framework-specific migration surface.
   [Conversion](../src/lib/domain/conversion.ts),
   [calculator](../src/lib/domain/calculator.ts),
   [chart data](../src/lib/domain/index-charts.ts),
   [market controller](../src/lib/stores/market.svelte.ts).

## What a valid comparative spike must measure

Start with **A: the current production SvelteKit build**, **B: an optimized version
of that build**, and **C: the same Svelte UI/state under a minimal Vite shell**.
Only add a Preact or Solid implementation after A–C show whether application
framework overhead is consequential. A toy calculator that omits features cannot
answer the migration question.

Use the same public API process and frozen authentic dataset, identical CSS/fonts,
same selected currencies and histories, same chart library, and both appearances.
Keep Docker serving/compression behavior equivalent. Freeze commit, lockfile,
browser/device version and build artifacts. Alternate test order and run enough
paired samples to expose noise; report distributions and uncertainty rather than
claiming a meaningful tail percentile from five observations. The existing
[measurement protocol](indices-performance.md) supplies a useful starting profile.

| Scenario | Required evidence |
| --- | --- |
| Fresh converter visit, empty caches/storage | FCP and LCP, time to usable input, time to first valid conversion, and a verified amount edit that changes another currency. |
| Saved online return, with slow or failed refresh | Time to restored amount and saved conversion; no reset or regression to older rates; whether typing remains responsive during refresh. |
| Offline return | Successful saved conversion and first opening of previously unopened converter panels, with no required network fetch. |
| Direct Indices visit and module switch | List, histories and chart readiness measured separately; converter-only visit must not fetch Indices code/data. |
| Optional module offline/update behavior | Uninstalled module unavailable appropriately; installed module and downloaded periods work; interrupted cache/update and old-shell cases recover. |
| Immediate interactions | Input-to-visible-result, calculator opening, reorder/swipe, chart selection/zoom, focus/keyboard behavior and reduced motion. Test first use and repeated use separately. |

Record encoded response bodies and actual transfer bytes separately, decoded
JavaScript and cache-storage bytes, request counts and dependency depth, time spent
parsing/evaluating/hydrating, long tasks, and memory during real interactions.
Measure offline installation and subsequent update traffic as additional windows;
do not hide those downloads outside a first-conversion cutoff. Use real iOS and
Android devices for input/gesture validation as well as controlled mobile emulation.
Do not label a scripted edit duration as field INP.

Candidates must pass equivalent
[startup](../tests/e2e/startup.spec.ts),
[Indices startup](../tests/e2e/indices-startup.spec.ts),
[PWA](../tests/offline/pwa.spec.ts) and
[module offline](../tests/offline/modules.spec.ts) checks, plus visual and gesture
parity. Record implementation effort, replacement infrastructure and remaining
regressions with the timings.

Choose a migration only if it produces a repeatable, user-visible improvement in
the primary scenarios, without weakening saved-state or offline behavior, and the
maintenance cost is acceptable. The required improvement threshold should be set
before the experiment. This review does not supply an invented percentage or
declare any alternative the fastest without that evidence.
