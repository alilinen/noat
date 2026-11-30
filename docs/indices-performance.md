# Indices integration: first-load comparison

Measured on 27 November 2026 against production Node builds. The pre-integration build was preserved
before implementation; the candidate includes the module switcher, Indices and module-scoped offline
caching. Both serve the same frozen authentic public currency snapshot (revision 4764, 189 currencies).
No provider collection ran during these tests.

The converter's median first usable conversion was **78 ms slower in Pocket** and **223 ms slower in
Signal** in this sample. Its completed response-body download grew by **2,402 bytes at the median**,
including only **1,846 bytes of JavaScript**. Indices data and its renderer did not enter the converter's initial requests. The larger
feature remains isolated, but these measurements do not justify claiming identical loading time.

## Method

- Chrome 149.0.7827.54; production builds, no development server.
- 390 × 844 viewport, mobile/touch emulation, device scale 3.
- 4× CPU slowdown, 1.6 Mbps download, 750 Kbps upload, 150 ms latency.
- Five fresh browser contexts for each appearance and build: **20 cold converter visits**. Before/after
  visits were paired, with build order reversed on alternate rounds. No stored rates, service worker or
  HTTP cache was shared between samples. Only the chosen appearance was preselected.
- Server processes/data caches were allowed to remain warm, as they would for a shared public service.
- Interface readiness requires the base input to be active and the startup overlay to have disappeared.
  First-conversion readiness additionally requires a populated USD conversion. The script then edits
  GBP to 101 and verifies that USD changes.
- One subsequent offline reload per build/appearance verifies that the entered amount survives and
  saved rates are usable. These four offline observations are individual checks, not five-run medians.

## Cold converter results

All times below are medians of five runs, in seconds.

| Appearance | Measurement | Before | After | Difference |
| --- | --- | ---: | ---: | ---: |
| Pocket | First contentful paint | 0.648 | 0.632 | −0.016 |
| Pocket | Interface ready to type | 1.437 | 1.614 | +0.177 |
| Pocket | First conversion available | 2.298 | 2.375 | +0.078 |
| Signal | First contentful paint | 0.572 | 0.644 | +0.072 |
| Signal | Interface ready to type | 1.480 | 1.699 | +0.219 |
| Signal | First conversion available | 2.566 | 2.789 | +0.223 |

The first-conversion ranges were Pocket **2.144–2.314 s before / 2.229–2.394 s after**, and Signal
**2.465–2.680 s before / 2.489–2.820 s after**. The small sample and overlapping ranges limit claims
about significance. The Signal interface-ready increase is recorded rather than hidden by the overall
payload result. First contentful paint includes the initial loading UI; it does not mean rates are ready.

| Median completed response bodies at first conversion | Before | After | Difference |
| --- | ---: | ---: | ---: |
| JavaScript, either appearance | 74,401 B | 76,247 B | +1,846 B |
| CSS, either appearance | 11,334 B | 11,790 B | +456 B |
| All responses, Pocket | 290,778 B | 293,180 B | +2,402 B |
| All responses, Signal | 366,937 B | 369,339 B | +2,402 B |

Static JavaScript/CSS responses were compressed. These totals count encoded response bodies that
finished by the readiness mark; they exclude HTTP headers and in-flight bytes. Background history
responses sometimes complete before that mark and sometimes afterward, so these are measured medians,
not an invariant total app-download size. Signal requests its additional number fonts.

No converter sample requested `/api/indices`. Build-manifest/resource inspection also confirms that
the Indices route and Indices renderer remain outside the initial converter graph.

## Offline installation and return

The converter's background offline cache grew from **226 entries / 2,608,813 decoded bytes** to
**229 entries / 2,616,425 decoded bytes**: **7,612 additional decoded bytes**. Indices-only assets are
excluded from this core installation; visiting Indices caches that module separately. Cache sizes are
stored, decoded response bodies, not on-wire transfer estimates.

| Cached offline conversion available | Before | After |
| --- | ---: | ---: |
| Pocket | 0.604 s | 0.600 s |
| Signal | 0.665 s | 0.685 s |

All four reloads preserved GBP 101 and produced a saved-rate conversion. These speed observations
supplement the separate offline functionality suite; they do not replace it.

## Direct first visit to Indices

Ten additional cold visits used the same mobile profile, five per appearance, with the default 1M
Trend comparison of GBP, EUR and USD. A direct Indices visit starts no converter-rate requests.

| Median readiness | Pocket | Signal |
| --- | ---: | ---: |
| Currency list and summaries available | 1.850 s | 1.905 s |
| Selected histories available | 2.235 s | 2.326 s |
| Trend canvas rendered | 2.799 s | 3.037 s |

The initial data responses total **31,770 bytes**: 29,853 bytes of compact summaries and 1,917 bytes of
selected histories. This is **97.4% less data** than the prototype's 1,208,061-byte five-year/all-currency
JSON, because the production page requests only the selected period and histories. It is a payload
comparison, not a timed comparison of two equivalent servers. The production route has no earlier
production counterpart. Chart code loads separately and in parallel with Indices data, so users can use the list before the chart is ready.

An intermediate measurement before warming the renderer on route entry recorded chart readiness of
3.305 s / 3.410 s, with list readiness of 1.669 s / 1.682 s. Parallel loading reduced the chart wait by
about 0.51 s / 0.37 s, while the list arrived about 0.18 s / 0.22 s later as downloads shared bandwidth.
The tables above describe the exact final build; intermediate records are retained separately.

All 30 cold visits completed without uncaught page errors. The isolated server excludes public DNS,
TLS setup, geographic network delays and hosting cold starts. Page-target network/CPU emulation does
not establish controlled service-worker download throughput or physical-phone performance. The raw
automated edit timing includes focus/automation delay and should not be reported as INP.

## Reproduction and evidence

The compact per-run record is [`indices-performance-results.json`](indices-performance-results.json).
Full resource records are retained locally under `.impeccable/review/indices/performance/`.

Freeze the baseline build and its database before editing. Run each production server with
`NOAT_DISABLE_INGEST=true`, a separate copied `NOAT_DATABASE_PATH`, and different localhost ports.
Both bootstrap responses must match exactly; the comparison script checks this.

```sh
CHROME_EXECUTABLE='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
COMPARISON_ORIGIN=http://127.0.0.1:4208 \
node scripts/measure-first-load.ts http://127.0.0.1:4207 before /tmp/noat-indices-comparison-final.json 5

CHROME_EXECUTABLE='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' \
node scripts/measure-indices-load.ts http://127.0.0.1:4208 /tmp/noat-indices-direct-final.json 5
```

Use the platform's installed browser path or omit `CHROME_EXECUTABLE` when Playwright's matching
browser is installed. Keep builds and other browser tests stopped during the paired measurements.
