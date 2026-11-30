# Noat

Noat is an MIT-licensed currency converter with Pocket and Signal layouts, a calculator, interactive history,
currency-strength indices, reorderable currencies, local preferences and offline support after an initial online visit.

Current release: **v0.1.6**. See [release notes](CHANGELOG.md).

## Self-host with Docker

Ready-built Linux AMD64 and ARM64 images are published at **`ghcr.io/alilinen/noat:0.1.6`**.
Download `compose.image.yaml` and `.env.example` from the [latest release](https://github.com/alilinen/noat/releases/latest).
Rename `.env.example` to `.env`, configure your installation and run `docker compose -f compose.image.yaml up -d`.
See [installation and upgrades](docs/releases.md). The source-build instructions below remain supported.

Requirements: Docker Engine and Docker Compose. Run one Noat instance per rate database.

```sh
cp .env.example .env
chmod 600 .env
```

Edit **`.env` before starting**. Use **your own** provider API keys if you enable live or hourly rates.
Leave optional values blank for the keyless daily-rate version. No keys are supplied with Noat; `.env.example` contains only
empty fields and local defaults. Set `ORIGIN` to your installation's URL.

Keep `.env` private: it is ignored by Git and excluded from the Docker build. Compose supplies its values
to the running server; do not put secrets in source files, browser variables, Docker build arguments or
an image you publish. Then start Noat:

```sh
docker compose up -d --build
```

Open **http://localhost:3000**. The container initializes and migrates its SQLite database, fetches daily
reference rates, and continues collecting while no browsers are open. Initial provider requests can take a
few seconds; unavailable providers leave previously stored data usable. The named `noat-data` volume retains
rates, history, migrations and provider budgets across container upgrades.

No provider key or sign-in is required for daily reference conversions. Coverage and freshness follow the
configured sources. Intraday prices require an optional live/hourly provider; daily values are never presented
as hourly observations. Chart requests use stored history, not direct provider requests from the browser.

## History

The normal app collects new observations and maintains recent daily history. Bulk imports of older currency
history are optional: the web image contains no bulk-import command or UI. Importing years of data is an
operator maintenance task, not part of startup.

After the first successful rate refresh, back up the data volume and run a bounded import:

```sh
docker compose stop noat
docker compose --profile maintenance run --build --rm history-import --from 2020-01 --to 2020-12 --limit 12
docker compose up -d noat
```

This explicitly builds a separate `history-tools` image and runs it against the same `noat-data` volume.
It exposes no port and needs no API key. Ordinary `docker compose up` does not start it; see [Compose profiles](https://docs.docker.com/compose/how-tos/profiles/). Stopping the app
avoids competing maintenance work; browser-saved conversions remain available offline.

Change the dates to the span you need. The importer resumes completed months, respects provider throttling,
and stores daily observations in monthly packs and annual read bundles. `--limit N` bounds the number of
months imported in one run; `--force` refreshes an existing span. Chart requests continue to read SQLite,
not the upstream provider, and show partial or unavailable history honestly until observations exist.

## Currency indices

Use the dropdown beside the Noat wordmark to switch between the converter and `/indices`. Compare up to eight
currencies using daily ECB effective exchange rate indices, with Trend, Balance, Range and Pulse views.
Indices measure movement against trading partners; they are separate from conversion rates.

No API key is needed. An empty database starts with a verified five-year snapshot, then the server checks for
business-day updates independently of currency collection. Native values are saved in annual packs and compact
period summaries; browser requests read stored data without contacting the ECB. To run a due update manually:

```sh
docker compose exec noat node scripts/indices/refresh.ts
```

The converter does not download the indices module until it is opened. After an online visit, the indices
page and downloaded currency periods remain available offline. Opening other periods or currencies for the
first time needs a connection. See [integration performance and checks](docs/indices-performance.md).

## Optional providers

Set your own `OXR_APP_ID` in `.env` for an hourly matrix. Set your own `FINNHUB_API_KEY` and verified
`FINNHUB_INSTRUMENTS` JSON for live collection. Each installation uses one upstream connection and publishes
stored snapshots once per minute. Keys remain on the server. Your provider account controls entitlements.

With Node 24 and development dependencies installed, stop the collector, then run:

```sh
NOAT_VERIFY_FEED_STOPPED=true pnpm providers:verify
```

The verifier reads your `.env`, checks actual fresh trades using one temporary connection, writes the selected
instrument JSON back into `.env`, and closes the connection. Restart Noat afterwards. Do not run verification
against a key already used by another collector. `.env` changes require `docker compose up -d --force-recreate`.

## Personal setup

The Docker edition has no sign-in, account database or QR transfer. Each browser saves its own currencies,
base amounts, appearance and other preferences automatically. Opening the same server on another device
shares the collected rates and history; its personal setup stays on that device. **Menu → Reset this device…** restores the starting setup after confirmation.

The server owns the provider keys and collection schedule. Every browser reads the same saved data from
SQLite, so adding a browser does not create another provider subscription. API request limits protect
individual client access; there is no app-wide read quota that one visitor can exhaust for everybody.

**Menu → About → Privacy policy** opens a static `/privacy` page, also available offline after installation.
The included notice describes the self-hosted app. If you serve it to other people, adapt
`src/lib/content/privacy.ts` to identify your operation, contact details and actual logging and retention practices,
then rebuild. The policy does not load the converter, account code or charts.

## Hosting, backups and updates

Put an HTTPS reverse proxy in front of port 3000 for a public installation and set `ORIGIN` to its public URL.
HTTPS is required for service workers outside localhost. The default port binding is loopback-only. For direct access from your home network, set
`NOAT_BIND_ADDRESS=0.0.0.0` and `ORIGIN` to your server URL in `.env`, then recreate the container. This makes
the app available to devices that can reach the host; it does not add authentication. Use HTTPS for offline
installation away from localhost. Only set
`ADDRESS_HEADER` when a trusted proxy replaces that header and clients cannot bypass the proxy.
See [public hosting](docs/hosting.md) for the nginx example, container resource limits and restoration checks.
The image retains bundled-library notices at `/licenses/dependencies.txt`, asset notices under `/licenses/`,
and the matching Node release's notices at `/usr/local/share/doc/node/LICENSE` inside the container.

Back up the `noat-data` volume while Noat is stopped so the database and its journal remain consistent.
Keep a backup before upgrades; SQLite migrations run automatically. Update with `docker compose up -d --build`. `docker compose down` retains
volumes; adding `--volumes` destroys stored data. Run a single collector; multiple replicas sharing SQLite are unsupported.

## Development and checks

Use Node 24 and pnpm 8.7.6.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
pnpm check
pnpm test
pnpm build
pnpm test:e2e
pnpm test:e2e:offline
```

Development uses http://localhost:4205. Set `ORIGIN` to match your development URL.
`pnpm db:fixture:local` supplies explicitly labelled sample rates in development; production rejects those fixtures.
`NOAT_DISABLE_INGEST=true` disables network collection for isolated tests. Browser tests use synthetic provider
fixtures; set `CHROME_EXECUTABLE` to an installed Chrome if not using Playwright's bundled Chromium.

Detailed history and Indices Trend use a deferred uPlot renderer. See [chart rendering](docs/chart-rendering.md)
for its interaction, state-preservation and offline contracts.

## Licence

Application code is MIT licensed. Third-party fonts, artwork, libraries and market data retain their own terms.
See `LICENSE`, `static/licenses`, and `Noat.md` for the product contract.
