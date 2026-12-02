# Docker distribution verification — 27 November 2026

The standalone distribution builds from this repository alone with Node 24 and the committed dependency lockfile.
The production image runs as the non-root `node` user and retains SQLite data on a named volume.

Verified locally:

- Type checking: no errors or warnings.
- Public unit/integration suite: 87 passed, with no skips, including an actual disposable Postgres instance.
- Browser regression suite: 114 passed, covering both designs, calculator, chart interactions, gestures,
  preferences, transfers, startup and minute HTTP updates.
- Production offline suite: 14 passed against the actual Docker container. The same suite also passed
  against the native production server.
- Fresh container: migrations applied automatically; keyless collection stored 189 usable assets and
  358 historical asset-month packs. These are observed test results, not a guaranteed provider coverage count.
- Restart: the rate snapshot and database persisted. A focused collector test also verified that provider
  budgets survive restart without fetching the daily matrix again.
- Optional account migrations completed twice without reapplying the schema. Account integration tests
  checked owner isolation, conditional writes, origin rejection and account-deletion cleanup.
- Rejected optional streams fall back to healthy minute HTTP updates in both designs, preserve raw input,
  animate only a newer revision, and recover through a real outage, offline editing and streaming resumption.
- Request admission checks run before protected handlers, with separate account/auth/history/read budgets,
  uncached rejections and fail-closed behavior if admission is unavailable. Static assets bypass those budgets.
- The production offline suite ran against a non-root container with a read-only root filesystem, a writable
  data volume, 64 MiB temporary storage, 512 MiB memory, one CPU and 128-process limits.
- A complete stopped SQLite volume restored into a new volume with integrity `ok`, the expected revision and
  history row, and a healthy restarted server. A disposable Postgres backup restored a synthetic user and
  saved GBP/USD/EUR preferences unchanged.
- The supplied nginx example passed syntax and certificate-path validation in the official nginx image.

History fixtures now explicitly select 7D where that is the scenario being tested. The default 24H preview
continues to show a flat latest-rate line when genuine intraday observations are unavailable. Gesture tests
wait for the startup overlay to clear before dragging.

Live Google authorization, operator-specific provider entitlements, the operator's actual reverse-proxy configuration and
an operator's long-term resource capacity remain environment-specific checks. This evidence verifies the
local distribution; it is not an uptime or abuse-resistance guarantee for an arbitrary deployment.

## Currency metadata follow-up — 27 November 2026

Restored the original signed percentage and compact feed label below each comparison amount in Pocket
and Signal. Verified real stored 7D changes in both appearances at 390px and 1200px, with no horizontal
overflow at 320px. Labels use the pair's actual feed cadence and distinguish saved, delayed and closed
feeds. No extra data requests were introduced.

Validation: 12 focused browser checks (metadata, daily-only chart fallback and reorder/swipe), 12 focused
rate/history domain checks, type checks, both deployment builds, and all 14 offline checks against the
updated production Docker image passed. These checks supplement the full suite recorded above.

## Combined status control — 27 November 2026

The countdown dot and top rail now open the same Rate status popup, with connection status above the
existing currency ages. The separate header warning button is removed. Verified both appearances and
countdown styles, mobile and desktop positioning, unchanged card geometry, reconnecting, offline amounts,
fresh-data recovery, Escape and outside-click dismissal. The animation and update cadence are unchanged.

Validation: 22 focused browser checks, 10 rate/countdown domain checks, type checking, the production
Docker build and all 14 production offline checks passed, including opening the combined popup offline.

## Nonblocking startup and recovery — 27 November 2026

Saved public rates and the latest server snapshot load concurrently. The app reveals after checking
local storage, with a 150ms post-mount escape for blocked storage. Quotes, chart history and fonts no
longer gate interaction. A compact rolling notice shows background work and a short recovery toast
confirms checked data without claiming delayed observations are fresh. Amounts and scroll survive.

Validation: 30 focused browser checks, 17 cache/rate/countdown/recovery unit checks, the existing Node
runtime checks, type checking, production builds, and all 14 Docker offline checks passed. The offline
suite still covers unopened panels, fonts, saved history, storage failures and service-worker updates.

Returning-mobile comparison on the production Docker builds, with a 390px viewport, 4x CPU slowdown,
150ms latency and 1.6Mbps download. Rate responses were deliberately held for 3 seconds and chart
responses for 5 seconds. Measure: reload to successfully editing the base and seeing its conversion.
These are individual controlled runs, not a general Internet loading guarantee.

| Appearance | Before | After |
| --- | ---: | ---: |
| Pocket | 9,304ms | 649ms |
| Signal | 9,009ms | 694ms |

The test reuses the installed offline shell and validated saved rates. A first visit has no device
snapshot: its interface is usable while the server's shared cached startup response arrives.

## Integrated currency indices — 27 November 2026

The approved Combined view now runs at `/indices` with Trend, Balance, Range and Pulse, 40 currently
available ECB currencies, saved comparison choices and a whole-brand module dropdown. Its code, data
requests and optional offline assets are separated from converter startup. The server stores annual
observations and precomputed summaries; visitor requests never call the ECB.

Validation: type checking with zero errors/warnings, 107 passing Node tests
(one environment-specific test skipped), five new indices browser checks, nine compact-header interaction
checks, and all 18 production offline checks passed. This includes delayed-period cancellation, blocked
storage, selection retention across chart views, the eight-currency cap, both appearances, keyboard and
pointer selection, saved converter amounts, unopened converter panels, installed module updates and
offline navigation. Existing API/private-data cache exclusions remain covered. Physical mobile pinch
testing remains outstanding; automated desktop/mobile viewports are not a physical device test.

After the final change to download the requested Trend renderer in parallel with its data, type/build
checks, all five indices browser checks and all four module-offline checks passed again. The complete
18-test offline run preceded that scoped loading change; the converter implementation was unchanged.

The independent finish review found one Signal canvas theme-timing issue. After correction, the verdict
pass scored that issue resolved at desktop and mobile widths and confirmed the reverse Pocket switch.
No detector suppressions were added; advisory differences inherited from the approved prototype remain
documented in [design conformance](indices-design-conformance.md).

Production before/after mobile measurements, exact network/CPU settings and raw run records are in
[indices performance](indices-performance.md). Measurements use a frozen shared rate snapshot and
isolated databases with collection disabled; they do not claim live-provider latency or hosted capacity.

## Saved-first module startup and navigation — 27 November 2026

Both modules now restore and paint saved data before starting their background refresh. This supersedes
the concurrent startup described above. The storage wait is bounded at 150ms, with a maximum 100ms paint
wait, so inaccessible storage cannot block online use. An existing indices chart, selected dates and
zoom remain visible while newer summary/history data arrives; failed or older responses retain the
saved publication. A device without saved data still needs its initial server response.

The module menu now uses a heavier header caret and one-line descriptions: “Convert between currencies.”
and “Track currency strength.” The shared control was checked in both appearances and at desktop and
390px mobile widths, including navigation between modules.

Validation: zero type errors/warnings, production build, 16 focused startup/indices browser checks
(including the four new saved-first checks rerun after their final changes), and all 18 production
offline checks passed. Slow updates, failed updates, older server responses, stalled storage, preserved
chart selection, saved amounts and offline module navigation are covered. No deployment was performed.

## Header appearance and default module — 27 November 2026

The module caret rotates up on opening and back down on every dismissal, with an immediate reduced-motion
alternative. Both modules share a header sun/moon switch; appearance is removed from the Preferences
draft. The non-default module exposes a home button to save it as this device’s default. Root startup
honours that choice before converter data work starts, while explicit converter links and QR imports
keep their destination. Offline root launch falls back to the converter if Indices is not installed.

Validation: 35 focused browser checks passed across the header, device, account, release, indices and
compact-editor suites; 11 preference/offline-module Node checks, type checking, the production build
and all 18 production offline checks also passed. Coverage includes appearance persistence, no overlap
at 320/390px, both themes, reduced motion, default changes in both directions, direct-link reloads,
preserved converter amounts, default launch offline and unchanged private-data cache exclusions.

The first mixed browser run exhausted the shared development server’s history request quota. Affected
suites passed on isolated local servers; production rate limits were not relaxed. Header controls also
wait for hydration before accepting clicks, avoiding a dropped first click. Desktop and mobile preview
inspection confirmed the caret and both header controls. The original Pocket/Converter preference and
entered amount were restored after verification. No deployment was performed.

## Versioned release 0.1.0 — 27 November 2026

The first release tag includes the integrated indices module, saved-first startup, recovery notice,
request hardening and the latest module headers. Each header follows its own content edges while
sharing 65px mobile / 77px desktop heights and square mobile controls.

- Type checking: zero errors and warnings; native production and Docker image builds passed.
- Unit and account integration tests: 108 passed, no skips, including a disposable Postgres database.
- All 151 browser scenarios passed across isolated suite runs. The unconfigured-account scenario
  passed on the production image after a development-server cold compilation exceeded its assertion
  timeout. Two appearance assertions now inspect the shared body theme after the header refactor.
- All 18 offline tests and four production history interaction tests passed against the actual
  `noat:0.1.0` image, with collection disabled and disposable data. The containers ran as `node`, with
  read-only root filesystems, temporary `/tmp`, 512 MiB memory, one CPU and 128-process limits.
- The browser-asset audit checked 1,484 native/container files with zero findings. Configured
  credentials were absent from the source files prepared for publication.

Development browser tests which import source modules or accept fixture rates run in the development
harness; the separate production suites verify packaged assets, stored data and offline navigation.
This release verification does not deploy an installation or replace its provider, sign-in, proxy or
capacity checks.


## Patch release 0.1.1 — 27 November 2026

Home-screen changes now share the rate-recovery toast, with contrasting colours for Pocket and Signal.
Undo uses the same notification colours. This patch changes notification presentation and feedback;
provider collection, schemas and stored preference formats are unchanged.

- Type checking passed with zero errors and warnings.
- All 22 focused header/startup browser checks passed, covering saved-first loading, recovery notices,
  appearance, default-module persistence, narrow headers and unavailable offline defaults.
- The `noat:0.1.1` Docker image built successfully. A disposable container with network access disabled,
  read-only root, temporary data and resource limits served health, Converter and Indices with HTTP 200;
  its packaged version was verified as 0.1.1.
- All 742 packaged browser files passed the artifact audit. Source checks found no configured credential
  values in the files prepared for either repository and no private integration references in shared code.
- Desktop Pocket and 390px Signal previews showed the new toast colours without overflow. Text contrast
  is 14.25:1 in Pocket and 12.51:1 in Signal. Existing focus, timing and reduced-motion behaviour is retained.

The broader 0.1.0 test matrix is recorded above; the focused patch checks do not claim a repeat of that
entire matrix. No live deployment or remote data changes were performed for this release.

## Patch release 0.1.2 — 28 November 2026

This release collects the approved uPlot, delivery/cache, self-hosted packaging and Add currency changes
since 0.1.1. The circular button remains stationary during notifications. Only an empty background surface
morphs into the picker; text and controls retain their native dimensions while fading independently.
Quick dismissal, resizing, keyboard focus and reduced motion remain supported.

- Type checking: zero errors and warnings. Production Node and Docker builds passed.
- All 101 public unit/integration tests passed, with no skips.
- All 36 focused browser checks passed: About, delivery lifecycle, preferences, shared headers, history
  interactions, uPlot scale/tooltip/pinch behavior and the self-hosted account/transfer boundary.
- All 21 production offline checks passed against the actual `noat:0.1.2` Docker image, including both
  modules, unopened panels, calculator/preferences, saved history, cache migration and service-worker updates.
- The disposable container ran as UID 1000 with a read-only root, temporary data, 512 MiB memory, one CPU
  and 128-process limits. Its packaged version was 0.1.2; health, Converter and Indices returned 200, while
  the removed account and preferences endpoints returned 404. Collection was disabled and no provider
  credentials were supplied.
- Local Linux ARM64 image size: 155,464,992 bytes (155.5 MB). Image ID:
  `sha256:646b4382b34f8072a126c743d43aa70461c5adcab9f77c0e6e3b705279cb1552`.
  Registry transfer sizes and other architectures differ.
- Redacted source scanning found no leaks; the 481 publishable files contained no configured credential
  values or former personal identity references. Public Git authors/committers retain the generic identity.
  The artifact audit found zero findings across 1,003 native browser files and 745 container browser files.

The focused checks supplement the earlier chart-adoption and self-hosted verification records. They do not
repeat the entire browser matrix or constitute a new vulnerability audit; the documented framework and
browser-header follow-ups still apply. Physical mobile/Safari verification remains separate. This release
publishes source and tags only, without changing live services or stored provider data.


## Patch release 0.1.3 — 28 November 2026

This patch includes reusable history packs, completed-history static delivery, bounded cold work and the pre-launch security fixes. Pocket, Signal, chart interactions and offline behaviour are preserved. The preceding hardening run passed 110 public unit tests, all 149 interaction cases across the full run and targeted reruns, 21 offline tests and two new production CSP/offline tests. Both the type check and production build passed; the complete dependency audit reported zero advisories. Full details and scan scope are recorded in [the security follow-up](security-review-2026-11-28.md#follow-up-pre-launch-hardening).

The release is source and tags only. Environment-specific launch checks remain separate from the Docker distribution verification.

## Patch release 0.1.4 — 29 November 2026

This patch adds the static privacy page, indices selection persistence and menu, and the indices redirect/cache fixes. The self-hosted distribution remains account-free.

- Type checking passed with zero errors and warnings; all 112 public unit tests passed with no skips.
- The v0.1.4 production build passed. All 760 generated browser files passed the credential-pattern artifact audit.
- Configured-credential scanning found no matches in either repository's publishable source or browser assets and no tracked secret files. The public Git history retains the generic contributor identity.
- During implementation, six shared indices/self-hosting browser cases and seven production offline cases passed, covering saved module navigation and both appearances. The version bump reruns the unit, type and build checks above; it does not claim a new full browser-matrix run.

This release publishes repository source and a version tag. It does not publish a container image or change any running deployment, provider data or access controls.

## Patch release 0.1.5 — 29 November 2026

This maintenance release updates package and release metadata; the Docker app implementation matches v0.1.4.

- Type checking passed with zero errors and warnings; all 112 public unit tests passed with no skips.
- The v0.1.5 production build passed. The artifact audit scanned 760 generated browser files with zero findings.
- Configured-credential checks found no matches in publishable source or browser artifacts. Public-source identity checks passed, and new release metadata uses the generic contributor identity.
- No application behavior changed, so the previously recorded browser and offline checks were not repeated for this metadata update.

This release publishes source and a version tag without changing a running deployment or access controls.

## Patch release 0.1.7 — 2 December 2026

This release combines annual history from bounded monthly packs in memory and includes the environment-template download clarification. It preserves stored chart observations, monthly/annual atomic writes and lease fencing. No migration or UI change is required.

Release preparation passed all 122 app tests, including three build-helper archive compatibility tests; type checking reported no errors or warnings, the production build completed, and the explicit public-output scan found no matches in 924 files. All 12 isolated publication tests passed, including clean-root ancestry, immutable tags, rejected secret/database files and retries.

The dependency audit initially blocked publication on the build-only node-pre-gyp/tar chain. A version-scoped tar 8.0.5 override and compatibility patch resolve those findings without disabling checks; see [patch rationale](../patches/README.md). The normal CI suite exercises the patched callbacks and extraction completion. Both container architectures still require their existing build, hardened smoke-test and vulnerability-scan gates before images are published.

The established publisher appends one exported snapshot to the public GitHub lineage. No original Forgejo ancestry, old tags, private deployment files or credentials are published.
