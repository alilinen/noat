# Noat — product specification and implementation plan

Refined and approved on 17 November 2026. This document is the implementation source of truth for the public self-hosted Docker edition, updated on 29 November 2026. It replaces the initial OpenFX naming and the initial developer-API-first architecture.

## 1. Product and launch scope

Noat is an ad-free, open-source currency-conversion PWA for everyday use. The owner selected the MIT licence for the application code on 18 November 2026. Third-party artwork, fonts and market data retain their published terms. A traveller can enter an amount in the base card or a comparison currency and immediately see its equivalents, including offline after a successful online visit.

### Agreed launch requirements

- A combined catalog of at least 170 supported assets, presented in separate **Fiat** and **Crypto** groups. Count distinct supported assets with usable quotes. Retired currencies, metals, and accounting units do not pad the launch count.
- A shared Finnhub stream supplies supported major currencies. Open Exchange Rates supplies the broader hourly matrix. Derive currencies with a verified fixed parity from their anchor. Additional cryptocurrencies may use daily Frankfurter reference rates when a faster verified source is unavailable.
- Every conversion exposes the actual age of its underlying rates. Results are indicative estimates before card, bank, or cash-exchange fees.
- The base card and comparisons in other currencies are editable. The last edited currency and amount drive the conversion. The home currency independently anchors charts, unit-rate comparisons, and percentage changes.
- History ranges are **24H, 7D, 1M, 1Y, 5Y, Max**, with a matching-range change and an inline sparkline for each non-home row when data supports them.
- Open on the currency list. Selecting a row’s sparkline or Chart action opens that pair’s history beside the converter on desktop and in a full-screen view on mobile. Closing history returns focus to the currency’s chart button.
- Preferences and edited amounts save automatically on each device. The Docker edition has no accounts, preference synchronization or QR transfer.
- Bulk currency-history import is optional operator maintenance, excluded from the default web image. Daily collection and stored chart reads remain enabled.
- Saved rates remain usable indefinitely while valid. Show their observation date and warn prominently once the conversion's oldest rate is more than seven days old.
- The recurring hosting and data budget is a hard **£0**. When quotas are exhausted, retain saved data and report delayed updates. Paid upgrades require a later user decision.

The supported developer API, developer keys, billing, and API compatibility commitment are deferred. The app still has its own browser-facing data endpoints.

Each operator supplies their own provider credentials and verifies their permitted use, symbol availability and quotas during integration. The repository supplies no shared credentials or provider allowance.

## 2. First-use and returning-use behaviour

A fresh device with no saved user setup opens in Pocket with an amount of 1, USD and EUR bases, and USD, EUR, JPY, GBP and CNY comparisons. A delivery adapter may suggest the visitor’s local fiat currency through `X-Noat-Currency` on the existing bootstrap response: prepend it to the base stack, make it active, and deduplicate USD and EUR. Accept only a supported currency with a usable rate. This must add no startup request or loading gate. Never replace saved settings, including an existing Indices setup, or change the base after the user starts interacting. Save the first setup in browser local storage whether or not the app is installed. Preserve existing amounts and starting values, including the former implicit default of 100. In the UI, **base currency** is the name for the stored home currency. A sun/moon button in each module’s header switches immediately between Pocket’s light card grid and Signal’s dark list, saving the choice on this device. Appearance is no longer part of the Preferences form. Both put the editable base card directly below the app header. A compact Coin edge wordmark sits opposite the appearance, base calculator and Menu icon buttons. A 52px circular floating plus stays at the lower-right edge of the converter in both appearances and opens Add currency. It has no visible text, uses the theme accent with a subtle shadow, keeps the accessible name “Add currency”, and respects the device safe area. The plus stays in place when notifications arrive; mobile toasts appear above it. Its face subtly shrinks and softens during scrolling without changing the tap area. Opening expands the circle into the currency picker, and closing contracts it back. Only an empty background layer morphs: text and controls remain at their normal size and fade in or out separately. The plus returns without a second fade. Reduced motion skips these movements. Leave room below the final currency so it can scroll above the button; there is no visible Currencies heading. Menu opens Preferences and About. Fiat currencies carry country or currency-area flags. Crypto assets carry their own marks.

1. Render the shell and saved preferences immediately. Hydrate the last validated rate snapshot from IndexedDB without waiting for the network.
2. Start a latest-snapshot request and the shared stream connection. Order their results by snapshot revision so a late HTTP response cannot overwrite newer streaming state.
3. Changing a row's amount makes it the editing currency. Preserve the raw input while typing, including temporary empty or incomplete decimals. Focus alone does not change the conversion amount.
4. Keep the edited amount fixed during rate updates. Swiping the top card starts a new conversion in the next or previous selected base and recalls the last valid amount typed on that base. If there is no per-base edit, use the active shared calculator amount or the currency’s starting amount from Preferences. The selection wraps in the base stack’s own order. Tapping a currency code or using the arrow keys also switches bases. Charts and changes follow the selected base.
   In both appearances, the base input fills the space available beside its symbol. Leave clear space between the focused amount, currency symbol and Reset control. Show **Reset** whenever a shared calculator amount is active, a saved base amount differs from its default, or the current converted base amount differs from its default. Reset clears all working amounts, restores every base’s configured starting amount and recalculates the comparisons. Equivalent decimal values such as 10 and 10.00 count as equal.
   Pocket uses a Wallet stack with up to two 8px edges and equal-size codes centred beside the card. Signal uses Index tabs. The selected flag and code join a pale green, 62px-high card with the amount on the left and the name on the right. Multiple bases add a 3px bottom edge. The active code is bold. A left swipe uncovers the next base as the back edge fades in. A right swipe brings the previous card back on top. One base uses a single card.
   Keep the toolbar visible while the list scrolls. As the base card leaves view, its amount shrinks into a circle beside the Noat wordmark, calculator and Menu. Opening the circle expands an editor across that same toolbar row, focuses the amount field and selects its current value for immediate replacement. Keep the currency cards in place below it. Show the currency, the full card’s working amount, previous/next controls for multiple bases and a Close button. Scroll again, press Escape or tap Close to restore the toolbar. Returning to the top restores the full base card.
5. Maintain two independent ordered lists. **Add currency**, removing a row, Undo and comparison reordering change only the main list. Preferences selects one to five bases from the whole catalog and sets a custom starting amount for each. **Make base** explicitly selects a row as a base and offers a replacement when the stack is full. A currency can appear in either or both lists. When a row matches the active base, grey it out and show a hyphen and “Same as base”. Its only swipe action is left to remove it. Switching bases restores the row’s input and options. An empty main list is valid.
   On other rows, a right swipe or the options button opens **Make base**, **Chart** and **Calculator**. The toolbar calculator targets the active base. Both calculator entry points start empty. Applying the base calculator replaces all working base amounts with the same numeric result. A later typed edit overrides that amount for the edited base. The row calculator updates the selected row and its conversions, preserving all remembered base amounts. Only applying a result changes the converter. Type or tap decimal amounts with +, −, × and ÷. Evaluate multiplication and division before addition and subtraction, working left to right within each group. Keep intermediate fractions exact. Round a repeating final result to 16 significant digits. Show an error for division by zero, and enable the tick only for a complete, valid calculation. It writes the result to the chosen currency and recalculates the other amounts. Closing the calculator discards the draft. A committed left swipe removes only the comparison row and offers Undo. The currency picker also supports keyboard removal.
   Show the removal tray during the drag for touch, mouse and hovering trackpad swipes. Finish removal after release. A single gesture, including trackpad momentum, can remove at most one row. Respect reduced motion.
6. A first-ever visit without a cached snapshot shows an honest unavailable state and retry action. A previously loaded app continues to calculate offline.
7. Show rate age separately from connection state. A successful network response does not make an older quote current.

Format fiat results with appropriate currency precision and crypto results with sufficient significant digits. Avoid displaying a positive tiny conversion as an unexplained zero. Validate the complete entered number, support zero, and reject non-finite or malformed amounts. Keep calculation precision until display formatting.

Respect reduced-motion preferences, label inputs and icon buttons, retain visible focus indicators, and express rate movement with text or direction as well as colour. Input feedback targets under 50 ms on the documented test device. Measure cold and cached startup separately rather than claiming a universal 50 ms page load.

## 3. Rates, coverage, and provider usage

### Provider roles

| Provider | Role | Expected freshness | Usage model |
| --- | --- | --- | --- |
| Finnhub | Up to 25 discovered, verified fiat instruments, prioritising the most traded currencies; supported live crypto, including Bitcoin when available | New observations as the provider streams them | One upstream WebSocket shared by all users |
| Open Exchange Rates | Broad USD-based currency matrix and fresher fallback during stream outages | Hourly | One matrix request each hour, globally |
| Frankfurter v2 | Daily historical reference rates, additional crypto, and available reference fallback | Source publication date, generally daily | Cache shared responses and avoid per-conversion calls |

One hourly matrix request uses at most 744 calls in a 31-day month against the published 1,000-call free allowance. Reserve the remainder for bounded retries and verification. Continue the hourly job over weekends because the catalog includes assets with different trading calendars.

Finnhub's general public Free table currently lists 60 HTTP calls per minute and 50 streaming symbols, while its streaming documentation allows one connection per key. Treat these as published reference values, not proof of this account's FX entitlement. A subscription receives repeated updates without a fresh HTTP call for every tick. Typing an amount or adding a row calculates from shared data and adds no upstream subscription.

### Catalog and subscription verification

- Derive the visible catalog from supported, current metadata and usable quotes. Record asset type, code, display name, precision, permitted source mappings, and historical coverage.
- Verify at least 170 qualifying assets before announcing that coverage. A reference snapshot checked during planning contained more than 170 fiat-plus-crypto quotes; verify again at implementation and release.
- Discover Finnhub symbols through the provider's symbol endpoints, then verify actual positive, current quote messages during the relevant market session. Connection success or a ping is insufficient.
- Preserve discovered but silent fiat instruments as candidates on the same shared subscription, within the total symbol budget. Until a fresh valid trade arrives, keep their hourly/reference fallback. Accept the first qualifying trade through normal timestamp validation and durable ingestion, then switch automatically to live without a second socket or HTTP quote polling. Persist exact discovery metadata separately from actual trade evidence; unknown identities still require review.
- The live verifier must not hard-code the seven majors as a coverage limit. Prioritise the BIS most-traded currency list, then fill unused slots with other reviewed fiat instruments available on the streaming venue. Require the exact currency identity: never relabel CNH as CNY, or count commodity/index contracts as currencies. Publish actual verified coverage, and use the hourly matrix for missing or unverified currencies. Continue deriving verified fixed pegs from their anchors.
- Begin with approximately 25 verified subscriptions from the original major-currency list. The actual list is bounded by the account's allowance, not by the number of users or assets in the picker.
- Keep USD at exactly 1. Normalise USD-base pairs directly and USD-quote pairs by inversion. Reject zero, negative, non-finite, unknown-symbol, and older duplicate observations.
- Preserve instrument identity. Offshore CNH cannot be silently stored as onshore CNY. Preserve full crypto identifiers where tickers collide.
- FreeCurrencyAPI is not a coverage-equivalent hourly backup: its published free service covers 33 codes with daily updates. Remove that dependency and its secret from the initial build.

### Fixed exchange-rate pegs

Maintain a versioned register of official fixed parities. Each entry records the currency, its anchor, the exact number of currency units per anchor unit, its effective interval, the issuing authority’s source, and when that source was last verified. Store the multiplier as an exact decimal or ratio. Activate a rule only after checking the official terms. Currency bands, crawling rates, basket pegs and crypto price targets continue through observed market feeds.

| Anchor | Example official parity | Authority |
| --- | --- | --- |
| USD | 1 USD = 3.75 SAR | [Saudi Central Bank](https://www.sama.gov.sa/en-US/MediaCenter/News/Pages/news-557.aspx) |
| EUR | 1 EUR = 655.957 XOF | [BCEAO parity history](https://www.bceao.int/fr/content/histoire-du-franc-cfa) |
| GBP | 1 GBP = 1 GIP | [Gibraltar Currency Notes Act, section 6](https://www.gibraltarlaws.gov.gi/legislations/currency-notes-act-2011-2665/download) |
| ZAR | 1 ZAR = 1 NAD | [Bank of Namibia on the Common Monetary Area](https://www.bon.com.na/Informations/FAQ/Roles-of-the-Bank.aspx) |

- Fetch each required market anchor once. For an active rule, compute `usdRate[pegged] = usdRate[anchor] × unitsPerAnchor`. Validate the anchor path and reject cycles or overlapping rules. Direct conversions within the same anchor family use the ratio of the two multipliers.
- Exclude these currencies from Finnhub subscriptions, individual quote requests and per-currency history requests for the covered interval. A bulk hourly matrix can still contain them. Ignore those entries while the rule is active. The hourly matrix still costs one request.
- Publish the anchor update and its derived quotes in the same revision. Label the result **Official peg** and expose the multiplier, authority and anchor observation time. A fiat peg is an indicative official parity. Cash and card providers can have different prices.
- For crosses with a market leg, inherit its observation time, precision and staleness. For a purely fixed cross, keep the rule’s effective and verification dates in the underlying metadata and history details; the fixed parity alone does not warrant a warning. Recomputing a formula never advances either date. Use the cached rule and valid cached anchor offline.
- Review authority notices on a schedule and record each change with its effective date. A suspension, re-peg or withdrawal closes the old interval. Resume an eligible direct feed when necessary and mark a gap if neither a valid rule nor a quote covers the requested time. Apply the rule that held on each history date and keep gaps and regime changes visible.

## 4. Quote contract and freshness

A flat map of numbers and one global timestamp cannot describe mixed feeds correctly. Maintain a selected quote per asset with:

| Field | Meaning |
| --- | --- |
| `assetCode` | Validated catalog identifier |
| `usdRate` | Units of this asset per USD, positive and finite |
| `source` | Finnhub, Open Exchange Rates, Frankfurter, or official peg |
| `sourceSymbol` | Provider instrument identity where applicable |
| `observedAt` / `observedOn` | Provider timestamp, or source date for daily observations |
| `timePrecision` | Timestamp or date, preserving the source's precision |
| `receivedAt` | When Noat received this observation |
| `cadence` | Streaming, hourly, daily, or fixed parity |
| `peg` | For derived quotes, the anchor, rule version and multiplier, plus the underlying market source and observation time when relevant |

A snapshot also carries a schema version, durable increasing revision, and generation time. Generation time is never substituted for observation time. USD is the identity rate and does not age a cross-rate by itself.

### Selection and fallback rules

1. Validate each response before merging it. Failure retains the last valid state.
2. Resolve active official parities first. For market-priced assets, select the newest eligible observation. For equal observation times, prefer the verified live source, then the hourly source, then the daily reference source.
3. A newer hourly quote may replace an older Finnhub quote during a disconnect. A resumed Finnhub observation takes over when it is newer. An hourly update must not overwrite a newer live quote.
4. For date-only reference data, preserve the date and its uncertainty. A later download of the same daily observation is not a new market observation. Never invent intraday precision to win the comparison.
5. Keep the selected source and times with historical samples and stream deltas. Flag source changes so chart consumers can identify a change of feed.
6. Compute the conversion's age from both required non-USD legs. Mixed live/hourly conversions inherit the older leg's freshness. Show a yellow warning only for missing rates, offline/failing updates or delayed observations. Treat streaming observations with no recent trade as delayed using the existing venue-session rules, hourly observations older than two hours and daily observations older than three days as delayed; anything older than seven days still receives the prominent stale warning. Fixed crosses with no market leg do not age as market quotes. The countdown dot or top rail opens a unified, scrollable popup titled **Rate status** containing currency flags, codes and their own rate ages without moving card content. List the base once at the top if its own rate is affected; do not repeat the base name or issue labels on each row. Each yellow dot has a matching entry for that currency’s own quote or peg anchor. A delayed base does not mark another fresh currency as delayed. USD remains the arithmetic identity at 1, but its user-facing freshness follows the newest real fiat market observation in the USD-based dataset, using that observation’s precision and cadence. Ignore identity entries, synthetic peg quotes, crypto ticks, snapshot publication time and download time when selecting this timestamp. One shared USD status supplies the currency-list dot, base-card information icon (including swipe previews), and a single Rate status entry. Icon tooltips include the same compact age shown in the panel. If no FX observation is available, report unavailable with no invented age. A newer genuine FX observation advances USD freshness; re-downloading old observations does not. Fixed USD parities still have no market age of their own. Missing observations show a dash. Each affected amount has a yellow dot (7px in Pocket, 5px in Signal) instead of a warning button. The base card instead uses a 22px yellow information icon to the right of the amount, without visible status text; incoming swipe cards use the same icon and spacing. Warning tooltips identify the delayed quote or peg anchor. Healthy own observations have no list entry. Same-base disabled rows have no dot; the base may still appear once at the top of the list when its own observation is delayed. In the unified list: use ages such as 1d, 1w and 1m (min for minutes), and preserve the exact observation time as the tooltip and machine-readable time. Keep observation-age text and provider names out of the currency cards; retain source metadata internally. Compact feed labels follow the currency metadata specification below.
7. Keep valid cached conversions available when disconnected, a provider fails, or a quota is exhausted. Display a distinct unavailable state when a required rate has never been obtained.

A live connection is not a guarantee that every symbol is currently trading. Use provider-specific market-session information where available and stale-observation detection. The original fixed Friday/Sunday UTC rule is insufficient for daylight-saving changes, holidays, individual venues, and continuously traded crypto.

## 5. Architecture and deployment

The supported distribution is a self-contained Docker application. Use SvelteKit 2, Svelte 5, TypeScript,
Tailwind CSS, uPlot and the existing offline PWA. The Node adapter builds the HTTP server. SQLite
stores shared rates and archived history on a persistent volume. Personal settings remain in each browser; no account database is required.

Domain calculations, provider normalization, peg rules and storage contracts are separate from the runtime.
The public repository contains every file required to build, test and run this deployment. No private package,
service or repository is needed. Provider keys belong to the operator and never reach browser code.

The production container uses Node 24 on Alpine 3.23, with security package updates and traced runtime files.
Keep build tools, JavaScript package managers, local environment files and databases out of the image. Preserve the
documented migrations and verify both modules' offline behavior inside the restricted container. Keep bulk
history import in a separate opt-in `history-tools` build target and Compose maintenance profile. See `docs/security-review-2026-11-28.md` for measurements and remaining concerns.

## 6. Collection and persistence

Run one collector per installation. Maintain one Finnhub connection, bounded reconnect backoff, provider budget
persistence, daily reference collection and optional hourly matrix collection. Continue collecting without visitors.
Coalesce live observations into stored snapshots at one-minute intervals, persisting the revision before serving it.
The browser retrieves these snapshots every minute over HTTP and rejects older revisions. A temporary failure keeps
validated saved data available. Do not derive intraday observations from browser activity or daily-rate downloads.

Store genuine 15-minute history captures and keep the internal 48-hour recovery window. Derive longer chart ranges
from monthly/yearly daily-history packs in a browser worker. Selection statistics use the full daily observations.
Chart requests use the installation's own stored data. Limit expensive requests before database work.

## 7. Storage responsibilities

### SQLite

- `latest_snapshot`: one row containing snapshot revision, schema version, generation time, and quote JSON including source/observation metadata.
- `intraday_history`: one snapshot per 15-minute bucket, including the actual capture time and quote metadata. Use a primary key on the bucket and an idempotent upsert.
- Keep **193** consecutive bucket boundaries for a fully populated 48-hour window at 15-minute spacing. A 48-hour span contains 192 intervals and needs both endpoints. Missed buckets remain gaps.
- Keep catalog metadata and the last known good ingest status alongside snapshots if persistence is needed.
- `reference_months` stores daily history in monthly asset packs; `reference_years` stores annual read bundles. `reference_imports` and `reference_sync` track completed imports, revisions, leases and daily reconciliation.

Serialise the write responsibilities through ingestion. Avoid independent jobs overwriting parts of the singleton row. Index timestamp lookups, prune by bucket boundary, and avoid scanning the entire history separately for every visible row.

### Device

- Local preferences and raw edited currency/amount. Keep appearance, eligible bases, configured starting amounts, per-base edits and the shared calculator amount on the device.
- IndexedDB containing the last validated quote snapshot, catalog, and previously fetched history.

Handle storage denial, corruption, and schema upgrades. Retain a valid in-memory session when browser persistence fails and inform users when their setup cannot be saved.

## Daily reference refresh and stored archive

The server periodically checks provider budgets and stores daily reference updates independently of viewer activity.
Reference observations retain their actual publication dates. Resumable history imports write monthly packs and
annual read bundles, with indexed reads, bounded retention and daily reconciliation. Container restarts retain
both observations and provider budgets on the persistent volume.

## 8. History and calculations

For rates normalised to USD:

`rate(A → B) = usdRate[B] / usdRate[A]`

`convertedAmount = enteredAmount × rate(editedAsset → targetAsset)`

Return a missing-value result if either required quote is unavailable or invalid. The same supported asset converts to itself at 1. Never make an unknown asset valid merely because both input codes match. Zero is a valid entered amount, not a fallback exchange rate.

Calculate percentage changes from cross-rates at the two corresponding observations:

`change = (currentCrossRate / earlierCrossRate - 1) × 100`

Use the same time boundaries for both legs. If the comparison is unavailable, too sparse, or crosses an incompatible source change, show an unavailable change instead of assuming 0%. A real unchanged comparison may be 0%.

| Range | Data and aggregation |
| --- | --- |
| 24H | SQLite observations at 15-minute buckets, carrying original quote age and source |
| 7D / 1M / 1Y | Daily cross-rates from the stored Frankfurter USD-reference archive |
| 5Y | End-of-week samples from stored daily values; daily detail for statistics |
| Max | End-of-month samples from the pair’s first stored observation; daily detail for statistics |

- The current conversion uses the selected freshest quote. Longer charts show daily sampling; their methodology and attribution live in Menu → About → Data sources.
- Derive archived cross-rates by joining USD legs on the same date and source policy. Preserve gaps and historical peg regimes. Explain Noat-derived crosses in About → Data sources; rounded USD inputs may differ from a directly requested provider pair.
- Show actual available dates and gaps. New currencies or coins may have little history. Max is not a promise that every pair goes back to 1948.
- Connect available 24H observations as a single visual line without inventing samples. Keep source changes, missed captures and carried observations in coverage and comparison metadata; only a new provider observation counts as fresh movement.
- Before public launch, run ingestion long enough to gather the intended 24-hour window. Still support partial history after outages and newly added assets.
- Fetch one reusable intraday snapshot series for the current watchlist/home combination. Avoid reading the same 193 matrices once for each row.
- Historical observations can be revised. Use an explicit cache TTL rather than treating them as immutable.

## 9. Browser-facing endpoints and caching

| Endpoint | Contract |
| --- | --- |
| `GET /api/rates/bootstrap` | Combined verified catalog and USD snapshot, publicly cached for one minute |
| `GET /api/catalog` | Verified catalog with asset type, names, precision, supported sources, and history availability |
| `GET /api/rates/latest` | USD snapshot with schema version, revision, generation time, and per-asset quote metadata |
| `GET /api/rates/intraday?base=GBP&symbols=EUR,USD&range=48H` | Batched cross-rate series and actual coverage for 24H or 48H |
| `GET /api/rates/history?base=GBP&target=EUR&range=1M` | Validated, cached daily/weekly/monthly historical series |
| `GET /api/rates/archive?base=GBP&target=EUR&range=1M` | Cached monthly/yearly SQLite packs for browser-worker chart computation; `symbols` replaces `target` for batched previews |

Validate codes, supported ranges, parameter counts, URL size, JSON bodies, and numeric values at every external boundary. Canonicalise cache keys. Rate-limit expensive routes and connection attempts. Public data endpoints are read-only; administrative maintenance runs as an explicit operator command.

Cache only validated public rate/history responses with bounded lifetimes. Never share responses marked private or no-store.

The public startup endpoint `/api/rates/bootstrap` returns the validated catalogue and snapshot together, using a bounded one-minute response cache and coalescing simultaneous misses. It contains only public market data. Keep the original catalogue/latest endpoints for older offline shells. Prerender the app shell as a static asset; load local settings in the browser. Preserve the seven-day preview preload for offline use. Share the validated intraday capture window across different base/watchlist queries, with a five-minute response cache and at most two immutable capture windows per server process. Never share live `Response` streams between requests: coalesced work must return immutable data and create a fresh response per caller.

Successful minute HTTP snapshots are healthy updates, including when an optional live connection is full or unavailable. Keep the same converter, entered amounts, countdown and revision ordering through transport changes; do not show a connection warning solely because an optional socket was rejected. Background refreshes must not re-display loading states. A newer accepted revision can complete the countdown animation; duplicate or stale responses cannot. Bound each HTTP refresh to eight seconds, preserve validated saved data on failure, and retain honest offline and observation-age indicators. Retry optional connections after at least one minute, with jitter and a maximum delay of five minutes; stop retries offline and resume automatically. Stop fallback polling when streaming resumes. A transport's connection pool is not a visitor limit.

Apply separate per-address request budgets before database or expensive history work: 300 rate reads, 60 history requests and eight optional stream attempts per minute. There is no shared request allowance that one client can exhaust for the whole app. Bound address bookkeeping to 20,000 entries per scope; provider quotas remain separate and are enforced by the background collector. Use a trusted client address from the deployment adapter or configured reverse proxy. Return uncached rejection responses with a retry hint; static assets remain available. Validate and cache compatibility history requests and coalesce concurrent identical computation. Public Docker hosting includes a proxy example, filesystem/resource restrictions and tested backup restoration; see `docs/hosting.md`. Validate ordinary daily traffic separately from a simultaneous-user peak, and distinguish local measurements from production capacity.

Cache only validated public rate data. No session lookup is required for public rate endpoints.

## 10. Device preferences

Use a versioned schema for local storage. Version 2 stores the active base and an independent, unique ordered
comparison list. That list may be empty or include the active base. Keep the one-to-five-base stack and its
starting amounts on the device. Migrate a version 1 combined list by retaining its visible comparison rows and
the device's saved base choices. Bound payload size and list length by the catalog. Reject unknown versions
and malformed values. Handle storage denial without losing the current in-memory setup.

The server shares rates and history between devices, not personal preferences. Do not ship account endpoints,
authentication libraries, account migrations or QR scanning/export code in the public distribution.

## 11. Offline behaviour and cost control

On initial navigation in either module, restore local preferences and validated saved data first, including stale data. Give the saved content a paint before starting background refreshes; never blank a usable saved comparison while newer data loads. Accept only newer revisions/publications. Bound the storage check to 150ms and the paint wait to 100ms so blocked storage or a background tab cannot prevent online use. The brief initial coin-roll screen must not wait for network data, charts, fonts or offline installation. First-time visitors without saved data can type and scroll while their first server snapshot arrives. Use the shared cached server startup response rather than packaging a permanently dated rate table into each app release.

While saved rates are being checked, show a small nonblocking “Saved rates · updating” notice with the approved roll motion. A first visit without saved rates says “Getting rates”. Keep entered amounts, focus, preferences and scroll position through every refresh. Show a brief “Rates up to date” toast after confirmed startup/recovery; normal minute updates remain quiet. A successful request that still contains delayed observations says “Rates checked · some delayed” instead, retaining warning dots and actual observation ages. Mere reconnection, cached reads, development fixtures and background-tab updates must not fabricate a fresh-data notification.

Precache the application shell and required local assets with the PWA tooling. Persist validated public data explicitly in IndexedDB. Keep API responses out of the service-worker asset cache; validated public data uses its own bounded browser store. Update the service worker without discarding valid local preferences or an in-progress amount.

Prioritise the initial converter: start service-worker installation after initial rates and mini-chart requests settle and the page loads, using an idle opportunity with a one-second limit. A ten-second fallback starts installation if a request stalls. Retain the complete offline cache, including unopened panels, chart code, both themes' fonts and all currency marks. Load calculator, preferences and picker panels through one deferred JavaScript entry; use the approved coin-roll indicator while a panel loads. Serve losslessly compressed WOFF2 versions of the existing fonts, preserving glyphs, metrics, weights and licences; keep the original TTF files as sources but exclude them from the offline download. Verify offline first-use panels and compare fresh mobile performance against the saved baseline after changes.

Avoid stacking independent stale-while-revalidate strategies that can restore an old snapshot over newer streaming data. Revision checks apply whichever transport delivers the snapshot.

Track provider request budgets, reconnect errors, active sockets, SQLite usage and background task activity with bounded logs. Never log secrets or user-entered amounts.

Measure CPU, memory, disk growth and provider usage for the supported single-instance deployment. Provider budgets must remain bounded independently of viewer count.

Use bounded timer/retry scheduling. Bound traffic and storage, stop retries on quota errors, and keep the last valid snapshot accessible wherever the hosting allowance permits. Offline cached use remains available even when the server is unavailable.

The budget is a hard ceiling with graceful degradation, not a guarantee of unlimited free traffic. Use only free plans or explicit spending controls that prevent charges. Domains, existing subscriptions, and optional future paid services are outside an automatic deployment assumption.

## 12. Implementation sequence and completion criteria

Pocket and Signal are the selected appearances. Preserve the approved layouts and interactions through the browser regression suite.

### Phase 0 — verify provider and deployment contracts

- Verify the owner's Finnhub symbol set, streaming limit, normalisation rules, and one-connection behaviour without competing with a production connection.
- Fetch and validate provider catalogs and quote timestamps. Establish 170+ fiat/crypto coverage and a per-asset source policy.
- Verify each candidate peg and effective interval against its issuing authority. Count supported derived currencies once and count each upstream anchor once in the subscription budget.
- Verify provider quotas and the standalone Docker configuration, including the opt-in history maintenance profile.
- Capture sanitised representative fixtures and failure cases. Keep credentials outside the repository.

**Complete when:** the actual catalog, sources, account limits, sample messages, and a working standalone container are recorded. Record any failed capability explicitly; do not simulate it as production success.

### Phase 1 — scaffold and domain model

- Initialise SvelteKit, TypeScript, styling, the selected production design foundation, Docker and Compose configuration, and SQLite migrations.
- Implement asset/quote/preference validation, normalisation, cross-rates, missing-value handling, input parsing/formatting, and revision comparisons.
- Add focused tests for USD and inverse pairs, CNY/CNH separation, same-asset conversion, zero amounts, malformed values, and missing rates.
- Test fixed and inverse conversions, two currencies sharing an anchor, stale or missing anchors, invalid rules, and dates on both sides of a re-peg.

**Complete when:** type checking and domain tests pass, the container builds successfully, and migrations apply locally.

### Phase 2 — shared ingestion and rate delivery

- Implement the single upstream collector, verified subscriptions, reconnect policy, timestamp-aware fallback, bounded publication, durable revision, and minute snapshot persistence.
- Implement hourly matrix ingestion, daily reference supplementation, and idempotent 15-minute checkpoints/pruning.
- Exercise the fixed-parity register against a recorded anchor update and suspension. Verify zero dedicated quote or history requests for active pegged currencies and consistent provenance in snapshots, deltas and cached history.
- Implement the public catalog/latest/bootstrap endpoints with validation and traffic controls.

**Complete when:** recorded normal/outage/reconnect sequences preserve newer quotes, mixed-source metadata, and monotonic revisions; browser traffic adds no provider subscriptions; repeated jobs remain idempotent.

### Phase 3 — converter and offline PWA

- Build Pocket’s Wallet header and Signal’s Index tabs header, independent base and comparison lists, the shared base and row calculator, left-swipe removal with Undo, picker and source/age displays. Persist the editing currency separately from the base.
- Implement ordered HTTP/stream hydration, IndexedDB persistence, and the service worker.
- Exercise first-use, cached-use, denied storage, invalid cache, stale rates, and missing quotes.

**Complete when:** the agreed airplane-mode example works after one online visit, any-row editing behaves correctly, and a late HTTP response cannot revert live rates.

### Phase 4 — all chart ranges

- Render history with uPlot (no on-chart vendor branding), preserving the approved demo history panel in Pocket and Signal: paired flags, large current unit rate, signed absolute and percentage change for the selected timeframe when comparable, six range tabs, subtle filled line, right-hand value axis, and three columns for period low/high and change. Desktop side panel; full-screen on mobile. Retain hover inspection, scroll/pinch zoom, fit, focus return and offline history. Keep coverage in an expandable Details section and attribution in About → Data sources; Connect available 24H observations as one continuous line, retaining honest coverage and source metadata for statistics and Details. Longer history ranges retain their gap/source boundaries. Drag to select a period; keep its highlighted interval and chronological change/low/high after release. Dragging selects a period directly, with no mode controls or instruction text. Scrolling or pinching zooms. Visible grips on both selection edges provide larger mouse/touch targets and keyboard adjustment; their positions follow zoom and resizing. Arrow keys also provide keyboard selection. The pair swap reverses only the chart using reciprocal observations and recalculates all statistics; it does not change the converter base or fetch another feed. Compact UTC dates use day/month and hours/minutes, with years only when needed. Details stays collapsed; detailed sources are available in About → Data sources. Omit the converter fee disclaimer. The header’s copy-amount icon toggles between 1 and the amount currently displayed in the converter base field. This device-only choice persists across closing, range/pair changes and reloads until toggled off. Toggling the amount or reversing the chart pair preserves the current time-axis zoom, selected period and selection-handle positions; only values, statistics and currency labels update. While enabled, quote, tooltip, plot and absolute statistics follow that amount; reversing the pair keeps the same numeric amount in the displayed chart base. Original rates and provenance remain unscaled. Zero totals show zero absolute change and no percentage; invalid amounts show unavailable values. Pointer selection has no chart focus outline; keyboard focus remains visible.

- Add batched intraday reads, stored SQLite history/shared caches and inline sparklines. Empty card sparklines use a tappable flat-line placeholder without a No history label or invented change; the full history view still explains unavailable observations. Load the six-range history view when a currency’s chart is selected. Use a side panel on desktop and a full-screen dialog on mobile.
- Handle partial history, no history, source transitions, sparse data, and the distinction between current quotes and daily reference history.

**Complete when:** charts and preview changes remain anchored to home through amount edits, each range uses the specified data, and incomplete coverage is accurately labelled.

### Phase 5 — self-hosted operations

- Persist and migrate device preferences without an account service.
- Document operator-supplied credentials, SQLite backup/restore and upgrades.
- Package resumable bulk currency-history import in an opt-in maintenance image; keep it out of web startup.

**Complete when:** a default container serves both modules with local preferences and offline behavior; an
operator can explicitly import a bounded history span into the shared data volume and resume safely.

### Phase 6 — release verification

- Run type checking, focused unit/integration checks, production builds, and browser journeys appropriate to the implemented features.
- Check mobile and desktop layouts, keyboard use, reduced motion, PWA install/update on target browsers.
- Exercise 429/timeouts, invalid provider payloads, collector restart, missing stream revisions, quota exhaustion, cache isolation and denied device storage.
- Measure responsiveness and actual service usage. Collect the intended 48-hour history before the public launch where feasible and support honest partial history regardless.
- Verify the visible asset count, source attribution, provider timestamps, and absence of credentials in built assets/logs.

**Complete when:** the launch journeys pass, the observed usage fits the documented resource and provider budgets, and remaining limitations are explicitly documented with the release.

## 13. Documentation checked during refinement

Recheck current versions, plans, and account entitlements during implementation.

- [Finnhub streaming](https://finnhub.io/docs/api/websocket-trades), [symbols](https://finnhub.io/docs/api/forex-symbols), and [published pricing](https://finnhub.io/pricing).
- [Open Exchange Rates Free plan](https://openexchangerates.org/signup/free) and [catalog](https://openexchangerates.org/api/currencies.json).
- [Frankfurter API, history, source coverage, and usage FAQ](https://frankfurter.dev/) and [provider terms](https://frankfurter.dev/license/).

## Loading motion — 24 November 2026

Use the selected **Roll** animation from the Design Noat icon concepts chat: the exact Coin edge crescent and oval rotate clockwise together, one turn every two seconds with linear timing. A shared indicator covers rate loading, history data and chart-module loading, deferred settings panels. Use theme ink/currentColor, 24px inline and 40px in charts, with screen-reader status labels instead of extra visible loading copy. Existing charts remain usable during background refresh; their indicator sits in the corner. Reduced motion shows the still icon, and animation pauses offscreen or when the document is hidden.

### Currency arrangement and display preferences — 25 November 2026

- Hold a comparison tile (Pocket) or row (Signal) for 420ms, away from its input and buttons, to pick it up. Elevate it with a soft shadow, dim its neighbours, and shift neighbours as it crosses their positions. Release to settle into its new position and save the order through the existing preference mechanism. Escape cancels. Retain quick horizontal swipe actions, normal scrolling, and the keyboard order controls in Preferences. Respect reduced motion.
- Currency display preferences offer 2, 3 or 4 decimal places (default 2) for converted comparison amounts. Preserve raw input and full calculation precision while editing.
- Preview chart preferences offer 24H, 7D, 1M and 5Y. Default 24H retains the existing usable-intraday check and 7D fallback. Explicit longer ranges use that range and open it when tapped. Persist precision and preview range on-device. Fetch longer previews from cached SQLite batches, sharing archive reads across symbols; keep cached results usable offline.

### 24H latest-rate fallback — 25 November 2026

When 24H is selected, daily-only pairs and pairs without at least two genuine intraday observations show a single solid horizontal line spanning the last 24 hours at the latest available unit rate. Both contributing market legs must support hourly or streaming observations (identity and fixed pegs inherit their market anchor). The tile/row remains on 24H and opens the same view. The full chart says “24-hour chart data unavailable” and identifies the line as the latest available rate. It does not report a historical percentage, change, high/low, sample coverage or synthetic provenance for that fallback. Pair reversal and amount scaling still apply to the display. Missing current rates remain unavailable. Cached source history is unchanged. This supersedes the previous automatic 7D fallback. Explicit 7D, 1M and 5Y preferences continue to use stored history.

Preferences uses one scrollable dialog. Base currencies shows the selected bases by default (draft removals stay visible until Save); search finds other currencies and displays at most 12 matches, with a refine-search hint for broader results. The base list has no independent scrolling, so wheel and touch gestures over it scroll the dialog directly toward Currency order.

Preferences includes a Show all currencies button switching the existing Preferences dialog to a view containing the complete searchable base-currency catalogue, its current selections and starting amounts. Back or Escape returns to the same unsaved Preferences draft, restores its scroll position and focuses Show all currencies; Save preferences commits all changes, while Cancel discards them. The main Preferences page retains one scroll area. Currency order uses grip handles and the shared drag interaction with elevation, dimmed neighbours, live shifts and settling on release. Handles respond immediately to pointer/touch dragging and support ArrowUp/ArrowDown for keyboard reordering; visible up/down buttons are removed. Reordering remains a draft until Save.

Selected base currencies have drag handles to set their stack order, with the same elevation, dimmed neighbours, live shifts, settling and keyboard arrow support as comparison ordering. The active base remains active when its position changes. Base order stays in the Preferences draft until Save, survives viewing all currencies and returning, persists on device after Save, and is discarded by Cancel. All-currency browsing uses the same dialog element and backdrop; a Back control replaces modal stacking.

The favicon uses the approved A rounded-square asset: black Coin edge icon on a white background, consistently in Pocket and Signal.

## Refresh countdown — approved 25 November 2026

- Offer **Countdown animation** in Preferences: **Top rail** (default, including older saved setups) and **Dots & tick**. Save this display choice on the device alongside the theme.
- Top rail is a thin line draining along the sticky header's top edge. Dots & tick uses the approved traced reference motion: grow from 4px to 16px, split and reunite, finish in an 18px circle with the enlarged lighter tick, hold for one second, then shrink in 320ms.
- Countdown uses the accepted server snapshot's publication timestamp plus the existing one-minute cadence. It estimates the next publication, not each currency's observation freshness. Only a newer accepted market revision can trigger the finish; initial, duplicate, stale, cached and hidden-page state must not fabricate success. No additional polling, backend writes, sockets or heartbeat jobs.
- At zero, wait for an actual publication. On disconnection freeze, on reconnection use the current publication time, and retain offline conversion. Pause motion in hidden tabs and respect reduced motion. Selecting the dot style loads its vector animation separately; the offline shell precaches it for later offline preference changes.

### Currency tile and row metadata — 27 November 2026

Restore the approved mockup’s compact signed percentage and feed label beneath the amount: left-aligned beside the sparkline in Pocket, right-aligned beneath the amount in Signal. Colour positive changes green and negative changes red, with explicit signs. Changes use the selected preview range and stay anchored to the active base, independent of amounts entered. Show a dash when comparable history is unavailable, including the flat latest-rate 24H fallback; the range is available in the tooltip and accessible text. Do not duplicate the percentage beneath the sparkline.

Labels describe the displayed base pair’s slowest required feed: Live (delivered each minute), Hourly or Daily. A fixed cross with no market leg says Fixed. Use Saved offline or after a failed refresh, Delayed for overdue observations, and Closed outside known live-market hours. Keep the existing warning dots and shared Rate status panel. Same-base rows retain their disabled amount and no metadata or chart. Derive metadata from already-loaded snapshots and history without extra network requests.

### Combined refresh and rate status — 27 November 2026

Use the existing countdown indicator as the single header entry point for refresh status and rate warnings. Remove the separate warning icon. Both Dots & tick and Top rail open the same Rate status popup, with one compact connection/countdown line (Reconnecting, Offline · saved rates, Waiting for update, or the next-update countdown) above the existing flag, code and compact-age list. The affected base appears once at the top. The indicator turns yellow when displayed rates need attention, even if the connection itself is healthy, and returns to the normal theme colour after recovery. Keep a visible full rail while waiting, reconnecting or offline so its status entry remains discoverable. Preserve the dot animation, per-currency warning dots, base information icon and observation-age rules. The popup does not shift content; Escape, outside clicks and page scrolling dismiss it, while its own list can scroll. This presentation change adds no polling or backend work.

### Currency indices — source and Combined design approved, 27 November 2026

Use **ECB daily broad nominal effective exchange rate indices** for the new Indices page. The purpose is to show each currency's movement against its trading partners, with business-day publication. This is separate from the conversion-rate feeds. The live feed was verified: 40 currencies had numeric observations through 26 November 2026; recent RUB observations were missing, and BGN is discontinued. Recheck coverage at ingestion rather than promising a fixed count.

Preserve native indices (1999 Q1 = 100) and observation dates. Comparing currencies uses percentage changes or rebasing to 100 on a common start date; raw levels do not rank currencies by strength. Attribute the ECB and identify Noat's calculations in Menu → About → Data sources. Do not mix ECB and BIS series into one history.

The user approved the **Combined** layout: the shared visualisation sits beside compact selectable rows on desktop and above them on mobile. **Trend is the default**, with **Balance**, **Range** and **Pulse** available in both Pocket and Signal. Keep All/Selected filters, search and period-change sorting, with up to eight selected currencies and stable currency colours. Collection, Ledger and Compare remain reference concepts in the isolated prototype.

Trend uses the converter’s direct drag-to-select interaction, with adjustable handles that snap to actual observation dates and remain reachable when the interval is narrow. Each currency’s selected summary reports percentage change between the chosen endpoints and the interval’s low/high **plotted rebased index**, labelled as chart index. Selection does not rebase the chart again. Keep pointer dragging free of a focus frame while preserving keyboard focus; arrow keys select dates, and handles support Left/Right/Home/End. Clear or Escape clears the interval; Fit clears interval and zoom. Period presets and Reset comparison also clear both. Switching views or appearance, searching and changing selected currencies preserve the interval and zoom. Balance, Range, Pulse and the currency list continue to use the full preset period. Wheel/pinch zoom follows the converter, with physical multi-touch verification still outstanding.

Balance ranks signed period changes around a shared zero. Range shows observed cumulative low/high and latest on a common scale. Pulse shows consecutive daily, weekly, monthly or quarterly interval returns with actual dates, partial-edge labels, keyboard/tap inspection and a shared symmetric colour legend; its returns compound rather than add. Explain native **ECB 1999 Q1 = 100** separately from **Trend 100 at the selected preset’s start**.

The approved page is integrated at `/indices`. The Noat icon, wordmark and down arrow form one module-menu button in both modules, offering **Converter** and **Indices** with keyboard and outside-click dismissal. Give the caret a heavier stroke to match the wordmark. Each menu item has one short description: **Convert between currencies** and **Track currency strength** The converter's compact amount badge remains an independent edit control when scrolled. Returning to either module retains its device preferences and converter amounts. Saved indices and complete saved charts remain visible and interactive during refresh; mark them Saved until the corresponding newer data is available, preserving selections and zoom.

The caret retains its extra 5px spacing and 3px downward offset, rotating upward while the menu is open and downward on every close, with a 200ms ease-out transition and an immediate reduced-motion alternative. Both headers have the same sun/moon appearance switch. A home icon labelled **Make Converter default** or **Make Indices default** appears only on the module that is not the device’s default. Selecting it saves immediately and removes the button. Confirm the change with “Home screen set to Converter” or “Home screen set to Indices” for 3.5 seconds, using the same toast styling and motion as rate recovery. Toasts use navy with white text in Pocket and warm ivory with navy text in Signal, with matching icons, so they stand apart from currency cards and rows. Keep the notice nonblocking, above Undo when present, and show any device-storage failure instead of claiming the choice was saved. The app’s root launch opens that default (Converter for existing or new devices without a choice). Explicit module links, reloads of those links retain their intended destination. If the preferred module has not been saved offline, offline root launch falls back to the converter. This setting remains device-local, without server synchronization. Converter and Indices share header typography, padding, border and vertical alignment. The converter header lines up with its currency workspace, including when the desktop history panel expands it; Indices retains its 1188px frame, with the header and content sharing the same responsive gutters (34px desktop, 24px at 1000px, 18px at 760px and 10px at 350px). Both headers are 77px tall on desktop and 65px at 790px and below, plus any larger safe-area inset. Keep the entire header on one line on mobile, including the optional default-module button and countdown dot. Tighten gaps and use 30–36px square buttons on smaller screens; keep the complete wordmark visible and reduce its size only at the narrowest widths.

Keep modules separate on first load. The converter must not request indices APIs, the indices route or its renderer before navigation. The indices route fetches a compact summary for the chosen preset plus history for only the selected currencies; its Trend renderer loads in parallel with that data and reuses the lazily loaded uPlot adapter. Balance, Range and Pulse require no extra chart library. No browser request contacts the ECB. Additional modules must follow the same code, data and offline-cache boundaries.

The ordered Indices currency selection saves on the device, alongside the Exchange base stack and ordered comparison list. Indices chart view, period, zoom and colors remain local, as do amounts, calculator entries, appearance and home screen. The Docker edition has no accounts, cross-device preference sync or QR transfer.

Store native observations in annual packs and materialise the five period summaries server-side. A verified server-only bootstrap contains 51,240 authentic observations for 40 currencies, spanning 26 November 2021 to 26 November 2026; it initializes only an empty database and never ships in the browser bundle. The Docker runtime checks for daily business-day publication after 17:15 UTC independently of currency collection, reconciles recent observations and one older month per successful update, and keeps saved data usable on provider failure. `NOAT_DISABLE_INGEST=true` disables background collection for tests.

Converter installation retains all existing offline panels, fonts and charts. Indices-only assets are cached after the first indices visit, then refreshed with later app versions. Validated downloaded summaries and per-currency periods are saved in a bounded 5 MiB/100-entry device cache; the selected currencies, period and view are remembered separately. Previously visited periods work offline. An unopened module or unsaved period clearly asks for an online visit, and blocked storage never prevents online use. Preserve future saved-data versions rather than overwriting them.

Compare production first-load speeds before and after each module integration using identical rate data, an empty browser cache, slowed mobile networking/CPU and both appearances. Verify cached offline reloads separately. See [performance measurements](docs/indices-performance.md), [feed verification](docs/ecb-indices-feed-verification.md), [index and chart research](docs/indices-visualisation-research.md) and the [reference prototype](design-demos/indices-prototype/README.md). `pnpm demo:indices` retains the isolated design study.

### Delivery and cache refinement — 27 November 2026

Keep the existing designs, data calculations and offline features. Restore saved rates before the first refresh; give bootstrap the first network opportunity and defer preview history until it finishes, with a 500ms escape for slow requests. Opening a chart explicitly can start its work immediately. Background offline installation remains independent of interaction.

Learn the server's transport before opening an optional socket. Hidden tabs pause rate polling and reconnect attempts, then refresh when visible. Preserve reconnect backoff during successful fallback polling. Only a missing bootstrap route (404/405) invokes older catalog/latest endpoints; an outage must not multiply requests. A shared last-valid bootstrap may survive a failed database read for up to one day, retaining its original dates and an explicit stale response flag. It remains usable without reporting fresh confirmation.

The Docker server compresses bounded public rate/history/index JSON with gzip when accepted. Cache compressed bytes by body content within an 8 MiB/64-entry limit, coalesce identical compression work and leave private responses outside this path. Static assets retain their existing precompression. Slow matrix refresh and archive maintenance run outside subsequent minute publication, with only one task of each kind in flight.

Store each saved history response separately in IndexedDB, using a small transactional size/revision index. Preserve the converter's 24-entry/48 MiB and indices' 100-entry/5 MiB bounds. Migrate the old collection atomically; a failed migration retains the old record. Newer responses win across concurrent tabs, and future schema versions are preserved. Saved periods, amounts, preferences and unopened offline panels keep their existing behavior.

The user approved uPlot as the production replacement on 28 November 2026 after the separate converter-history and Indices Trend comparison. Reuse the approved panels, themes, calculated statistics, pair/amount controls, tooltips, selection grips, keyboard controls, wheel/pinch zoom, resize behavior and offline dependencies. Use uPlot in the main app and remove ECharts from its dependencies and offline bundle. Retain the measured comparison as historical evidence. Record application-level measurements, including one-time cache migration separately from normal saved-history reads; the converter still defers loading the detailed chart renderer until it is needed.

### About and data-source attribution — 28 November 2026

Both modules expose **Menu → About → Data sources**. Use one shared, deferred About panel with internal pages and a Back button; do not stack a second dialog over it. Keep provider names, links, peg authorities, methodology, source transitions and capture details in Data sources. Preserve the most recently viewed converter chart’s attribution there, including its displayed pair direction, until the visit ends. The index explanation remains accessible from its info controls and About, without provider names in that explanation.

Remove source names and attribution from the currency cards, chart details and indices footer. Retain useful freshness, Live/Hourly/Daily labels, sample cadence, available dates, gap information and delayed-rate warnings. Do not change data collection, calculations or provenance stored in the data itself. The About code loads only when requested and is included in the existing offline installation, so unopened About pages remain available offline.

### uPlot adopted — 28 November 2026

Use pinned uPlot 1.6.32 for Converter history and Indices Trend. Retain the approved Pocket and Signal views, source details under About, explicit upper/lower numeric scale labels, tooltips, drag selection and adjustable keyboard-accessible grips, scroll/pinch zoom, fit, reciprocal pairs, base-amount scaling, live updates and saved offline history. Amount and pair changes preserve the visible time range and selected dates. Balance, Range, Pulse and the mini charts keep their existing lightweight renderers.

The main app and offline installation contain one chart engine. Distribute uPlot’s MIT notice; historical design demos keep their own former engine and notices outside the app build. See [chart-rendering architecture](docs/chart-rendering.md) and the [measured comparison](docs/delivery-cache-uplot-2026-11-27.md).

## Reusable reference-history delivery — 28 November 2026

Keep the approved Pocket and Signal layouts, uPlot interactions and offline behaviour unchanged. Transfer reference observations by currency and calendar period, independently of the chosen base and watchlist. The browser's existing history worker fetches, validates and saves these packs, then applies the same dated peg rules, cross rates, sampling and exact daily selection statistics. Changing bases reuses observations already on the device; adding a currency fetches only its missing packs. Intraday collection and the 24H transport stay unchanged.

Use `/api/rates/packs` for bounded monthly/current-year reads. Closed history can be published as content-hashed static files with a small per-currency index. Bundle the last completed year, five completed years and all completed history so long charts do not make dozens of annual requests. Keep original daily observations; do not replace them with monthly averages. New publications change their hashes when stored observations or capture metadata change. The database remains authoritative; creating static files reads a verified snapshot and never calls a market-data provider.

Retain the existing saved-chart cache and add a separate validated pack cache, bounded to 1,024 records / 32 MiB. Download history on demand, outside the application precache, and limit concurrent downloads to six. The worker checks paths, date order, finite positive rates, payload bounds and published hashes. Preserve the last usable chart after a failed refresh. Backend throttling/unavailability must not trigger a second expensive legacy request; an older backend without the new route remains supported.

Measure initial mobile readiness and chart-data readiness separately against the prior production build, using the same public observations, isolated browser contexts and network settings. Record transfer size, database work, cold-chart latency and reuse across base/list changes. Publishing and refreshing static assets is an operator build step; it is not an automatic public deployment.

## Release security hardening — 28 November 2026

Every public API path and HTTP method has an explicit admission policy. Reject encoded route aliases, unknown endpoints, oversized URLs and unsupported request bodies before protected work. Public health is a database-free liveness response. Reusable history shares overlapping work and bounds distinct cold jobs and pending packs; temporary limits preserve the last usable offline data.

Use the patched SvelteKit 3 build with compatible adapters and explicit server-only environment variables. Apply security headers to static and dynamic responses, and a generated hash-based Content Security Policy to the HTML shell. Disallow framing, embedded objects and unapproved scripts without restricting the existing local chart workers, gestures or offline caches. The normal container starts through `server.mjs` so its static responses receive the same protections.

Verify production builds, browser interactions, offline navigation, dependency advisories and publishable artifacts after changes. Keep credentials in operator environment files; never compile them into browser output. Record the checks and their limits in `docs/security-review-2026-11-28.md`.

### Privacy notice

About links to `/privacy`, a prerendered document without client-side JavaScript or market/account requests.
Precache the page for offline access, and keep its content separate from presentation so each installation
can describe its own operator, contact details and data handling. The shared self-hosted notice describes
browser-local amounts and settings, shared server market data, and operator-controlled logs; it must not
claim that the Docker edition includes accounts or sync.

## Mobile PWA behavior

The installed app uses the approved black Noat icon on an opaque white background, with an explicit Apple touch icon and PNG manifest icons. The Pocket base list keeps its right content gutter on narrow phones. The amount area keeps a stable height when digits change, including while editing from the compact header. Keyboard resizing or browser focus scrolling must not submit, dismiss or move that editor; deliberate vertical scrolling and its existing Close/Escape actions still dismiss it.

The add-currency search mounts and focuses within the user's opening tap. On mobile the picker is top-aligned within the safe area and visual viewport, with the result list scrolling above the keyboard. Keep the underlying page fixed while the picker is open, including when the keyboard is visible or the filtered list is too short to scroll. The results are the only mobile scroll area; gestures at either end must not move the page behind it. On iOS with the search keyboard visible, contain one-finger gestures explicitly in that results list, with bounded momentum, because the native first-focus gesture can bypass CSS scroll locking. Preserve taps, text selection, pinch zoom, immediate search focus and normal native scrolling when the keyboard is closed; release the handlers on close. Closing restores the original page position and normal scrolling. Desktop remains centered. Its empty morph surface resizes without an elliptical flash or scaled text. Removal notifications stay on one line. Preferences use remove buttons for selected bases and add buttons for other choices; the five-base limit and draft/save behavior remain. Keep drag reordering, but remove the separate Reorder currencies menu item.

The currency picker keeps Fiat and Crypto icon buttons inside the search field, with Fiat selected on each opening. Both have accessible labels, a visible selected state and 44px tap targets; pointer selection keeps the search field focused. Use the short placeholder “Search”. On mobile, Done sits at the top right in place of the close icon, the footer is removed, and the header-to-search gap is 10px. Desktop retains its close icon and footer Done button. Keep a stable scrollbar gutter and inset row add/check icons by 16px so they do not collide with the scrollbar. These changes apply to Pocket and Signal.

A regular FX weekend is a healthy static blue status when the displayed currencies are fiat, delivery has been confirmed, and their closing quotes were valid. The status popup says “Weekend rates · markets closed”. Evaluate closing freshness at Friday 16:59 New York time, until Sunday 17:05, using Friday's daylight-saving offset. Do not excuse an outage that began before the close, missing data, unconfirmed saved data, an offline connection or stale crypto. Keep actual observation dates and all backend collection schedules unchanged.


## Public release distribution — 30 November 2026

Stable releases provide versioned Linux AMD64 and ARM64 Docker images, source downloads, release notes and a Compose file.
Release checks verify the clean public Git ancestry, package/tag agreement, dependencies, built output and hardened containers
before publication. Provider keys and databases stay outside source archives and images. Existing browser preferences,
offline functionality and server data survive upgrades; release notes describe any migration requirements.

See [installation and upgrades](docs/releases.md).
