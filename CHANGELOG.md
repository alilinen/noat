# Changelog

## 0.1.7 — 2026-12-02

- Assemble annual history from bounded monthly packs in memory, reducing database reads while retaining the same chart observations and atomic updates.
- Validate stored monthly packs and cover revisions, removed observations and lease changes with regression tests.
- Clarify how to download and rename the environment template from GitHub releases.
- Update the affected build dependency to resolve the release audit findings.

No new database migration is required. Existing rates, history, entered amounts and device preferences remain intact; Pocket, Signal and offline behavior are unchanged.

## 0.1.6 — 2026-11-30

First packaged GitHub release of the Docker edition.

- Publish versioned Linux AMD64 and ARM64 images, release notes, source archives and a ready-to-run Compose file.
- Add release checks for the public commit history, dependencies, compiled output and hardened production containers.
- Include Pocket and Signal, calculators, currency history, ECB indices, device-local preferences and offline support.
- Retain the reviewed mobile currency picker, server-owned provider collection and SQLite storage.

No new database migration is required for this release. Back up your existing data volume before upgrading; amounts, preferences, saved rates and history remain intact. Use your own optional provider keys in `.env`.

## 0.1.5 — 2026-11-29

- Update package and release metadata to v0.1.5. This maintenance release uses the same Docker app implementation as v0.1.4.

## 0.1.4 — 2026-11-29

- Add a static Privacy policy page linked from About and available offline after installation, with an operator-editable notice for self-hosting.
- Preserve indices selections independently of chart view and period, including temporarily unavailable currencies and storage failures.
- Keep cached indices responses on their five-minute freshness policy and reject provider redirects without following them.
- Add the device reset menu to Indices and wait for the page to become interactive before enabling it.

Existing rates, history, entered amounts and device preferences are retained. The Docker distribution continues to use device-local preferences without account sign-in or sync.

## 0.1.3 — 2026-11-28

- Reuse currency history across bases and watchlists with validated per-currency packs, optional static delivery for completed history, and bounded offline storage. Retain original observations, chart selection/zoom and the approved layouts.
- Bound concurrent cold history work and avoid expensive fallback requests when a backend is temporarily unavailable.
- Harden API path/method validation, reject encoded aliases before protected work, and make health checks database-free.
- Add browser security headers and a tested hash-based Content Security Policy. Start the production server through `server.mjs` so static responses receive the same protections.
- Upgrade SvelteKit and compatible build dependencies to resolve the reported advisories while preserving both modules, calculator, gestures and offline use.
- Remove terminal punctuation from the module menu descriptions.

Existing rates, history and browser preferences are retained. Back up the data volume before upgrading. See [security verification](docs/security-review-2026-11-28.md#follow-up-pre-launch-hardening) and [history delivery](docs/reference-history.md).

## 0.1.2 — 2026-11-28

- Make Add currency a more visible circular floating button in Pocket and Signal. Keep it stationary when toasts appear, quiet it during scrolling, and morph its background into the currency picker without stretching text or controls. Preserve focus, quick dismissal and reduced-motion behavior.
- Replace ECharts with the smaller uPlot renderer while retaining chart panels, selection handles, zoom, pair/amount controls, indices views and offline history. Move source attribution into About → Data sources.
- Improve compressed delivery, saved-rate fallback and individual history-cache reads; retain saved-first startup and background refresh.
- Reduce the Docker image with traced runtime dependencies and a minimal non-root image. Keep bulk history imports in an optional maintenance image with documented commands.
- Simplify self-hosted setup to device-local preferences: remove account sign-in, account storage and QR transfer from this distribution. Keep the converter, indices, calculator and offline features.
- Remove the shared API read cutoff so one client's request allowance cannot prevent other clients from reading rates. Retain per-client limits and server-owned provider collection.
- Document operator-supplied environment keys and retain anonymous contributor identities in public Git history.

Back up the data volume before upgrading. Existing rates, history and browser preferences are retained. Installations using the previous optional account service should preserve their account database separately; this distribution no longer serves account or transfer endpoints.

## 0.1.1 — 2026-11-27

- Confirm home-screen changes with a visible, accessible toast naming Converter or Indices.
- Share the rate-recovery toast's appearance, motion and 3.5-second duration; keep confirmations clear of Undo and other rate notices.
- Make notifications stand out from currency cards and rows: navy with white text in Pocket, warm ivory with navy text in Signal. Apply the same contrasting colours to Undo.

## 0.1.0 — 2026-11-27

First versioned release of the standalone Docker distribution.

- Add currency-strength indices with stored ECB history, comparison of up to eight currencies, four chart views and range selection.
- Load modules independently and show saved rates and charts immediately while refreshing in the background; retain downloaded modules offline.
- Add a module menu, device-local default module and shared Pocket/Signal appearance controls.
- Align each header with its content, keep consistent header heights and use square mobile buttons on one line.
- Restore percentage changes and feed labels on currency cards and rows; combine connection status and delayed-rate details in the refresh indicator.
- Show a notification when current rates return, preserving entered amounts and scroll position during updates.
- Keep minute HTTP updates working when an optional live connection is unavailable or full.
- Add request admission limits, bounded container resources and an example HTTPS reverse proxy for self-hosting.

Back up the application data and optional account database before upgrading. SQLite migrations run automatically, including the indices tables; optional account migrations retain their documented command. Provider credentials and Google sign-in configuration belong to each installation.
