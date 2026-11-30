# Noat chart dependencies and smaller renderer options

Researched 27 November 2026 against Noat 0.1.1, commit `b5362ef44eafd9f04a11ac33364bb807f445eb8c`, installed package sources and official documentation. Context7 resolution was attempted first but returned a monthly-quota error; official documentation/source was used instead. This work changed no application code or dependencies.

## Recommendation

**Keep the existing chart interaction contract. Test removing ECharts' Toolbox first, then prototype uPlot behind the existing chart UI if reducing chart download and initialization cost remains worthwhile.** Noat already uses ECharts' modular imports and lazy loading. Merely “tree-shaking ECharts” is not a new optimization here. The isolated import experiment below found approximately **7.0 KB gzip** available from removing Toolbox, whereas uPlot plus its CSS was **22.7 KB gzip**, compared with **188.9 KB gzip** for the current ECharts registration set. These are vendor import measurements, not feature-equivalent app savings or runtime benchmarks.

uPlot is the best replacement candidate by measured vendor size and its time-series focus. Chart.js plus its current zoom plugin is a viable middle ground. A D3/native implementation gives the greatest control but transfers substantially more chart maintenance to Noat. Keep the existing custom Balance, Range and Pulse views: they already use Svelte/HTML/CSS and do not require a chart library. These recommendations are engineering judgments based on the code and measurements below.

## What the app actually uses

| Concern | Current implementation and migration consequence |
| --- | --- |
| Dependencies | `echarts ^6.1.0` resolves to **6.1.0**, with **zrender 6.1.0** and **tslib 2.3.0**. There is no chart wrapper dependency. [Package manifest](../package.json), [lockfile](../pnpm-lock.yaml). |
| Registration | `echarts/core` supplies `init`/`use`; registered modules are `LineChart`, `GridComponent`, `TooltipComponent`, `DataZoomInsideComponent`, `BrushComponent`, `ToolboxComponent`, `CanvasRenderer`. There is no full `echarts` import and no `MarkArea`, `Graphic`, `Legend`, `Dataset`, slider zoom or universal-transition registration. [Renderer](../src/lib/components/history-renderer.ts). |
| Converter loading | The small `HistoryChart.svelte` component is statically imported by the converter, but its renderer is dynamically imported only when the component mounts. ECharts type imports disappear at compilation. [Converter route](../src/routes/+page.svelte), [HistoryChart](../src/lib/components/HistoryChart.svelte). |
| Indices loading | The Trend renderer imports the shared history renderer. The route warms that dynamic import while Trend data loads; Balance, Range and Pulse do not depend on it. This saves duplicate chart engines, although the first Trend visit still downloads ECharts. [Indices route](../src/routes/indices/+page.svelte), [IndexTrend](../src/lib/components/indices/IndexTrend.svelte), [index renderer](../src/lib/components/indices/index-renderer.ts). |
| Offline loading | The offline build intentionally traverses dynamic imports for converter panels. Therefore lazy loading keeps chart execution out of initial converter rendering, but does **not** remove chart bytes from the subsequent core offline installation. Indices-specific assets are cached separately. Preserve this graph when replacing the renderer or adding uPlot CSS. [Offline build partition](../scripts/build/offline-modules.ts), [installation scheduler](../src/lib/storage/offline-install.ts). |
| Converter line | Canvas line/area chart, UTC time axis, value axis on the right, no smoothing, custom number formatting, axis tooltip/crosshair, and per-segment endpoint symbols. Chart animation is already disabled. [Renderer](../src/lib/components/history-renderer.ts). |
| Connected 24H history | For 24H, `historySegments(points, true)` filters unavailable observations and draws the known observations as one connected line. Other ranges split at missing points, source changes and carried-observation boundaries. Preserve this deliberate difference. [Segmentation](../src/lib/domain/history.ts), [renderer](../src/lib/components/history-renderer.ts). |
| Selection and gestures | ECharts `lineX` brush plus `takeGlobalCursor`, `brush`/`brushEnd` events and inside data zoom. Noat supplies the visible HTML handle buttons, pointer capture, keyboard adjustment, statistics, and a touch handler that releases the brush lock for two-finger zoom. Mouse dragging selects; wheel/pinch zoom. These are distinct actions. [HistoryChart](../src/lib/components/HistoryChart.svelte), [IndexTrend](../src/lib/components/indices/IndexTrend.svelte). |
| State preservation | `renderHistory` keys the viewport by an unordered currency pair plus range/domain. Reciprocal pair swapping and amount scaling keep zoom and selection; a zoomed live 24H viewport retains absolute times as its endpoint moves. Choosing another pair or range has separate reset behavior. Indices stores its zoom and selected times outside the renderer, retaining them when switching views or adding currencies. [Renderer](../src/lib/components/history-renderer.ts), [HistoryChart](../src/lib/components/HistoryChart.svelte), [Indices route](../src/routes/indices/+page.svelte). |
| Statistics | Inversion, scaling, source comparability, period low/high/change and daily-detail calculations live in domain code, not ECharts. A renderer migration should keep those calculations. In particular, weekly/monthly display samples must not replace daily observations used for selected-period statistics. [History calculations](../src/lib/domain/history-view.ts), [index calculations](../src/lib/domain/index-charts.ts). |
| Indices Trend | Up to eight rebased currency lines plus the dashed 100 reference line, multi-series tooltip, date snapping, selection statistics, and theme palette. It currently animates for 380 ms unless reduced motion is requested. [Index renderer](../src/lib/components/indices/index-renderer.ts), [Indices route](../src/routes/indices/+page.svelte). |
| Other Indices views | Ranked bars, observed-range bands/current dots, and a keyboard-accessible pulse grid are custom DOM/CSS. Their shared scales, colors, rebasing, interval calculations and controls can remain unchanged. [StrengthViews](../src/lib/components/indices/StrengthViews.svelte), [index calculations](../src/lib/domain/index-charts.ts). |
| Layout/access | Mobile modal versus desktop panel, theme observation, resize handling, focus restoration, loading/error states and keyboard controls are in Svelte. Changing a renderer does not inherently require changing those surfaces. [HistoryChart](../src/lib/components/HistoryChart.svelte), [IndexTrend](../src/lib/components/indices/IndexTrend.svelte). |

## Measured import costs

These are **minified isolated production bundles** made with the app's installed Vite **8.3.8**, Rolldown **1.2.19**, Oxc minification, ES2022 target, no sourcemaps, on Node **24.19.0**. Each entry stores its retained chart API on `globalThis.NoatChartSize`; registered modules cannot disappear as unused imports. No Svelte wrapper, data, chart options, Noat interaction code, date-formatting callbacks or offline worker is included.

Gzip uses level 9; Brotli uses quality 11. All values are **bytes**, not KiB. CSS is compressed independently and summed with JavaScript. Alternative packages were fetched from the official npm registry into a temporary directory with install scripts disabled; the main app's package files and `node_modules` were untouched.

| Retained imports | Minified raw | Gzip | Brotli | Missing work / interpretation |
| --- | ---: | ---: | ---: | --- |
| **ECharts 6.1.0: actual registration set** | 564,807 | 188,903 | 159,960 | Current vendor baseline; includes Brush and Toolbox. |
| ECharts: remove Toolbox | 544,342 | 181,927 | 154,275 | Same Brush/inside zoom/tooltip modules. Saves 20,465 raw / 6,976 gzip / 5,685 Brotli, about 3.7% of baseline gzip. |
| ECharts: remove Brush and Toolbox | 513,797 | 171,690 | 145,842 | Selection would need replacing; cannot simply ship this and preserve UX. |
| ECharts: line + grid + Canvas only | 467,836 | 156,983 | 133,686 | Removes tooltip and zoom as well. Shows the substantial core cost remains. |
| ECharts: line + grid + tooltip + inside zoom + MarkArea + Canvas | 523,195 | 174,867 | 148,402 | Hypothesis only: MarkArea is not the current brush, and does not supply its pointer-selection interaction. |
| ECharts: no Toolbox, SVG instead of Canvas | 551,904 | 185,675 | 157,436 | Larger than the corresponding Canvas bundle; any runtime/memory benefit needs measurement. |
| **uPlot 1.6.32 + required CSS** | **52,648** | **22,696** | **20,413** | Wheel/pinch glue, touch-selection behavior, custom tooltip, handles and application styling not included. |
| Chart.js 4.6.2: line + LinearScale + Tooltip + Filler | 160,676 | 55,803 | 48,990 | No zoom, persistent selection, calendar-aware time scale or date adapter. |
| **Chart.js above + chartjs-plugin-zoom 3.0.2** | **181,486** | **62,509** | **54,848** | Wheel/pinch support included; Noat brush/handles and numeric timestamp-axis formatting still need implementing. |
| D3 time/linear scales + line/area + search helpers | 52,963 | 16,847 | 14,835 | No axes, brush, zoom, tooltip or chart component. |
| **D3 above + axes + brush + zoom + selection** | **104,936** | **32,674** | **28,808** | Useful primitives rather than a finished chart. Noat must supply rendering orchestration, tooltip, layout and gesture arbitration. |

uPlot's JavaScript alone is 51,004 raw / 22,006 gzip / 19,868 Brotli; CSS adds 1,644 / 690 / 545 bytes. The D3 set used `d3-scale 4.0.3`, `d3-shape 3.2.1`, `d3-array 3.2.5`, and `d3-axis`, `d3-brush`, `d3-zoom`, `d3-selection` **3.0.1**. These exact versions and their official tarball provenance are recorded in the temporary experiment's lockfile. [uPlot package](https://registry.npmjs.org/uplot/1.6.32), [Chart.js package](https://registry.npmjs.org/chart.js/4.6.2), [zoom package](https://registry.npmjs.org/chartjs-plugin-zoom/3.0.2).

The experiment is not evidence that an equivalent uPlot app is 88% smaller, or that it renders Noat faster. It establishes a large vendor-size opportunity. The current converter does not execute ECharts at initial startup, so chart-byte savings primarily affect opening a cold chart, direct Indices Trend loading, and offline installation. Measure those paths separately from first usable conversion. The prior [Indices performance report](indices-performance.md) already distinguishes initial converter requests, chart readiness and decoded offline cache size.

### Reproduction recipe

Temporary artifacts are in `/private/tmp/noat-chart-size-20261127/`: `measure.mjs`, generated entries, `package-lock.json`, bundles, `results.json`, `smoke.mjs`, `smoke-results.json`. They are research artifacts, not new runtime dependencies. To reproduce elsewhere, create a fresh temporary npm project, install the versions above with `--ignore-scripts`, use the installed ECharts 6.1.0 and the same bundler versions, and build **one entry at a time** with:

```js
build({
  root: temporaryProject,
  configFile: false,
  build: {
    target: 'es2022', minify: 'oxc', sourcemap: false,
    write: false, modulePreload: false, cssMinify: 'lightningcss',
    rolldownOptions: { input: entry, output: { format: 'es' } }
  }
});
```

For the actual ECharts entry, import `init`/`use`, register the exact modules listed above, and assign `{ init }` to `globalThis.NoatChartSize`. Variants only change those registration imports. The Chart.js entry registers `LineController`, `LineElement`, `PointElement`, `LinearScale`, `Tooltip`, `Filler`, and optionally the zoom plugin, retaining `{ Chart }`. The uPlot entry retains `{ uPlot }` and imports `uplot/dist/uPlot.min.css`. The full D3 entry retains `scaleUtc`, `scaleLinear`, `line`, `area`, `bisector`, `extent`, `axisBottom`, `axisRight`, `brushX`, `zoom`, `zoomIdentity`, `select`, `pointer`. Compress emitted files separately with `gzipSync(..., {level: 9})` and `brotliCompressSync` quality 11.

## ECharts: useful trimming, limited ceiling

The existing imports already follow Apache's recommended modular approach. Choosing only one renderer avoids shipping the other renderer, but runtime options such as `animation: false` do not remove the engine implementing animation. [Official import guidance](https://echarts.apache.org/handbook/en/basics/import/).

The hidden Toolbox is a concrete candidate: its installer imports/registers SaveAsImage, MagicType, DataView, Restore and DataZoom, and installs DataZoomSelect. Noat's toolbox is hidden; visible controls are its own Svelte buttons. The brush cursor action is registered independently through `BrushController` → `interactionMutex`, so it is not inherently supplied by the Toolbox component. Brush still imports its own toolbox feature support. [Toolbox installer](https://github.com/apache/echarts/blob/6.1.0/src/component/toolbox/install.ts), [brush installer](https://github.com/apache/echarts/blob/6.1.0/src/component/brush/install.ts), [BrushController](https://github.com/apache/echarts/blob/6.1.0/src/component/helper/BrushController.ts), [cursor action](https://github.com/apache/echarts/blob/6.1.0/src/component/helper/interactionMutex.ts).

An isolated headless-Chrome smoke test used copied versions of the **real history renderer**, changing only the Toolbox import/registration and corresponding types. Both variants passed pointer brushing, wheel zoom, reciprocal/amount rerender with the same selected times and pixel positions, and a programmatic selection-edge update. They produced identical selected ranges and no page errors. **The synthetic pinch sequence did not zoom the baseline or the trimmed variant in this standalone harness. Pinch parity was therefore not established.** This limited smoke is evidence to try the trim, not a replacement for the app's mobile/touch tests. Brush preprocessing also synthesizes toolbox options; check development warnings when cleaning up hidden options. [Preprocessor](https://github.com/apache/echarts/blob/6.1.0/src/component/brush/preprocessor.ts).

Replacing ECharts' brush with an app overlay would save another roughly 10.2 KB gzip in this experiment, but entails gesture and selection work. Dropping tooltip/zoom too still leaves a 157.0 KB gzip line/grid bundle. Avoid a private fork or deep internal imports just to remove unused tooltip modes: that raises maintenance cost for modest additional savings.

Changing Canvas to SVG is a runtime/memory experiment, not a download win here. Apache recommends testing renderer choice against hardware, chart size and features; its documented tradeoffs do not prove a speedup for Noat. [Canvas/SVG guidance](https://echarts.apache.org/handbook/en/best-practices/canvas-vs-svg/).

## Replacement fit and migration work

### uPlot: strongest first spike

uPlot supplies Canvas time-series rendering, time/numeric axes, multiple series, lines/areas, missing-data handling and extensibility through hooks. Its aligned data format fits Indices especially well: Noat already intersects selected currency dates. Convert timestamps consistently—uPlot's default temporal axis uses seconds, while Noat/ECharts use milliseconds. Preserve Noat's 24H connection rule and non-24H segment boundaries during this conversion. [uPlot documentation](https://github.com/leeoniya/uPlot/blob/master/docs/README.md), [Noat index alignment](../src/lib/domain/index-charts.ts).

The installed 1.6.32 TypeScript API provides the needed bridge: `setData(data, false)` avoids automatically resetting scales, `setScale` controls the viewport, `setSelect` sets the visual range without zooming, `posToVal`/`valToPos` convert coordinates, `setSize` handles resize, and `destroy` cleans up. `cursor.drag.setScale: false` separates selection from its default drag-to-zoom behavior. Keep selected timestamps and visible x bounds in Noat state, and rebuild pixel selections after zoom/resize. [Published 1.6.32 package, including `dist/uPlot.d.ts`](https://registry.npmjs.org/uplot/-/uplot-1.6.32.tgz).

The substantial work is interaction polish: retain existing accessible HTML handles; implement/validate one-finger selection versus two-finger pinch; add wheel zoom with bounds and event cleanup; build the current tooltip and series highlighting; ensure edge hit targets remain useful on narrow screens. Official wheel and touch demos show hook-based implementations, but are examples to adapt and test, not a guarantee of Noat parity. [Wheel demo source](https://github.com/leeoniya/uPlot/blob/master/demos/zoom-wheel.html), [touch demo source](https://github.com/leeoniya/uPlot/blob/master/demos/zoom-touch.html).

uPlot deliberately omits animation and automatic tick-label collision avoidance. The converter already has no chart animation, but Indices currently does; decide whether its existing transition is required and test cramped UTC labels explicitly. Its often-cited performance table uses 2023 hardware/software and ECharts 5.4.1 / Chart.js 4.2.1, so it cannot establish a speed ranking for Noat's current versions. [uPlot README and benchmark methodology](https://github.com/leeoniya/uPlot#readme).

### Chart.js: larger vendor, more built-in chart behavior

Chart.js supports registering only the line controller, required elements, scale and chosen plugins; do not use `chart.js/auto` for a size-focused migration. The measured variant includes line/area fill and tooltip support. A numeric x axis with UTC callbacks avoids a date dependency, but requires Noat to own calendar tick placement/formatting. A true `TimeScale` requires a date library and adapter, which are **not** included in the measurement. [Integration](https://www.chartjs.org/docs/latest/getting-started/integration.html), [time-axis requirements](https://www.chartjs.org/docs/latest/axes/cartesian/time.html).

Current **chartjs-plugin-zoom 3.x uses native Pointer Events; it no longer requires Hammer.js**. The installed 3.0.2 package confirms no runtime dependency list and contains pointer-based gesture handling. It supports wheel/pinch, but its drag rectangle is for zooming. A persistent statistics selection with draggable handles still requires Noat code; leave plugin drag-to-zoom/pan disabled or coordinate them explicitly with selection. [Official plugin guide](https://www.chartjs.org/chartjs-plugin-zoom/latest/guide/), [plugin options](https://www.chartjs.org/chartjs-plugin-zoom/latest/guide/options.html), [published 3.0.2 package](https://registry.npmjs.org/chartjs-plugin-zoom/3.0.2).

Use prepared/sorted data with `parsing: false`, preserve bounds during updates, and disable unnecessary animation for the converter. Do not apply blanket `spanGaps` or decimation changes that erase Noat's source boundaries or alter selected-period statistics. Chart.js' documented performance switches describe mechanisms, not measured gains for this app. [Performance guidance](https://www.chartjs.org/docs/latest/general/performance.html).

### D3 or native SVG/Canvas: viable, higher ownership

D3 is a set of primitives rather than a chart component. Its `brushX` supplies SVG selection and edge handles, and `zoom` supports wheel and pinch with either SVG, Canvas or HTML. They can be combined, but their competing input gestures, domain conversion, axes, tooltip, layout, resize and accessibility still need orchestration. Noat should retain its own keyboard-accessible buttons even if D3 supplies the pointer brush. [D3 overview](https://d3js.org/what-is-d3), [brush](https://d3js.org/d3-brush), [zoom](https://d3js.org/d3-zoom).

A native SVG path plus existing HTML controls is plausible for Noat's modest individual series. It avoids a vendor renderer but is not “zero-cost”: Noat then owns tick generation, clipping, path segmentation, hit testing, zoom/pinch state, high-DPI rendering if using Canvas, and browser quirks. A hybrid can use only D3 scales/shapes with Svelte rendering. The smaller D3 measurement excludes all interaction primitives, so compare the finished implementation, not that attractive lower number. This is an engineering assessment, not a measured performance result.

| Option | Relative migration effort | Main reason |
| --- | --- | --- |
| Remove ECharts Toolbox | Low | One registration reduction; verify interactions/development warnings and both chart consumers. |
| Replace ECharts brush with custom overlay | Medium | Rebuild gesture ownership for relatively small vendor savings. |
| uPlot | Medium to high | Adapt data/options and build tooltip/touch/wheel parity; much of Noat's surrounding UI/domain logic remains reusable. |
| Chart.js + zoom | Medium to high | Chart primitives/zoom supplied; persistent brush and time-axis decisions remain. |
| D3/native | High | More control, but the app owns the chart component and its future maintenance. |

## Licenses and attribution UI

These are observations about the cited license/source texts, not a general legal opinion about all distributions or future versions. Keep the actual licenses/notices for the exact dependencies shipped.

| Library | Verified text | UI consequence supported by the source |
| --- | --- | --- |
| ECharts 6.1.0 | Apache-2.0 plus its NOTICE and included subcomponent notices. Apache §4 requires license/notice handling and gives multiple locations for NOTICE attribution. [LICENSE](https://github.com/apache/echarts/blob/6.1.0/LICENSE), [NOTICE](https://github.com/apache/echarts/blob/6.1.0/NOTICE). | These texts do not mandate an on-chart logo. Noat already distributes [ECharts license](../static/licenses/echarts-Apache-2.0.txt) and [NOTICE](../static/licenses/echarts-NOTICE.txt). |
| zrender 6.1.0 | BSD-3-Clause; retains copyright, conditions and disclaimer, with binary redistribution provisions. [LICENSE](https://github.com/ecomfe/zrender/blob/6.1.0/LICENSE). | No on-chart badge is specified by this license text. |
| uPlot 1.6.32 | MIT; copyright and permission notice must accompany copies/substantial portions. Verified against installed package and upstream [LICENSE](https://github.com/leeoniya/uPlot/blob/master/LICENSE). | No chart-logo display requirement appears in that text. |
| Chart.js 4.6.2 and zoom 3.0.2 | MIT, with their respective notices. [Chart.js license](https://github.com/chartjs/Chart.js/blob/master/LICENSE.md), [zoom license](https://github.com/chartjs/chartjs-plugin-zoom/blob/master/LICENSE.md). | Neither cited license specifies an on-chart logo. Include transitive dependency notices as applicable. |
| Measured D3 modules | ISC in the installed versions; copyright/permission notice must appear in copies. [D3 license](https://github.com/d3/d3/blob/main/LICENSE), [brush license](https://github.com/d3/d3-brush/blob/main/LICENSE), [zoom license](https://github.com/d3/d3-zoom/blob/main/LICENSE). | The cited license text does not mandate a chart logo. |
| TradingView Lightweight Charts | Apache-2.0 LICENSE and NOTICE, plus official documentation instructing public attribution and a TradingView link. [LICENSE](https://github.com/tradingview/lightweight-charts/blob/master/LICENSE), [NOTICE](https://github.com/tradingview/lightweight-charts/blob/master/NOTICE), [attribution documentation](https://tradingview.github.io/lightweight-charts/docs#license-and-attribution). | The default chart logo can be disabled when its linking requirement is otherwise fulfilled; disabling the logo does not erase the documented attribution requirement. [Layout option](https://tradingview.github.io/lightweight-charts/docs/api/interfaces/LayoutOptions#attributionlogo). |

The agreed product direction excludes returning to Lightweight Charts because its attribution UI was unwanted. The API's optional logo should not be presented as a way to remove all attribution obligations, and this report does not propose reversing that decision.

## Spike and parity gate

First try Toolbox removal in an isolated branch/copy, keeping both history and Indices consumers. Run the existing interaction suites, including touch/pinch, before calling it a safe production trim. Then, if pursuing a substantial renderer reduction, build **one uPlot adapter** used by both consumers. Keep data calculations, dialog/panel structure, buttons, and custom Indices views intact. Do not ship both vendor engines permanently: retain the baseline only as a temporary comparison control.

The adapter should expose create/destroy, resize, render data/theme, set/get visible x range, set selection, and x-coordinate conversion. Represent selected times and viewport bounds independently of pixel positions and renderer objects. That lets pair inversion, amount changes and live data updates keep their existing meaning.

Acceptance checklist:

- **Data meaning:** connected 24H observations; source/gap/carried segmentation elsewhere; latest-rate fallback; empty, single-point and flat-value data; reciprocal values; amount zero/invalid/large values; daily-detail selected statistics for sampled long ranges.
- **Selection:** mouse and one-finger drag; both handles; pointer capture/cancel; narrow/reversed drag; keyboard arrows/Home/End; selected-period low/high/change; clear/Fit; usable handle hit targets when edges overlap or leave the viewport.
- **Zoom:** wheel and two-finger pinch; selection survives pinch and brushing resumes after all fingers lift; bounds remain finite and clamped; resize/reorientation keeps time bounds; reciprocal pair/amount round trips preserve selected dates and handle positions; live 24H endpoint updates do not move an intentionally zoomed time window.
- **Indices:** one through eight currencies, stable palette, rebasing and dashed 100 line, multi-line inspection, snapped dates, add/remove currency, retained selection when leaving and returning to Trend, intentional resets on period change, unchanged Balance/Range/Pulse calculations and keyboard access.
- **Presentation:** Pocket/Signal, mobile modal and desktop panel, focus return, responsive tick/tooltip collision, reduced motion, loading/retry/error states, and the chosen treatment of Indices' current animation.
- **Offline:** cached rate/history data and new renderer/CSS load without network; the converter's unopened chart remains available after its offline installation; Indices remains module-scoped; incomplete module caches do not masquerade as usable offline charts.
- **Performance:** compare equal production builds/data at cold chart open and direct Trend navigation, then warm interactions and offline cache size. Record transferred versus decoded bytes separately; include custom adapter/plugin/CSS bytes, parse/evaluation time, time to first usable chart, wheel/drag/pinch frame behavior and retained memory after repeated open/close. Test on mobile hardware as well as emulation.

Reuse [ECharts interaction tests](../tests/e2e/echarts.spec.ts), [history layout/focus tests](../tests/history/chart.spec.ts), [Indices tests](../tests/e2e/indices.spec.ts), and the domain tests as executable requirements. The current tests already check mobile touch selection, handle movement, pinch preservation, and exact viewport persistence through amount/reciprocal changes. Extend them where needed for live-window and alternative-renderer behavior; vendor marketing benchmarks cannot replace this gate.
