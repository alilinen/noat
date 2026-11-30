# Reference history

History is stored as daily observations packed by month and asset, with annual bundles for long ranges. API reads use SQLite; the browser derives cross rates and chart statistics from those observations. The resumable backfill and backup commands are documented in the root README.

The history worker requests reusable currency/period packs from `/api/rates/packs`. Changing the base reuses the same observations, and adding a currency downloads only missing data. Current-year data refreshes through the bounded API. Existing `/archive`, `/history` and `/previews` routes support older installed clients. A rate-limit or unavailable response does not cause the current client to retry through a more expensive legacy route.

## Optional static archive

The Docker app works without this step. Operators who distribute completed history as static assets can export a verified SQLite snapshot before building:

```sh
pnpm history:export /path/to/verified-rates.sqlite static/history/v2
pnpm build
# Or build the ordinary Docker image from this source directory.
```

Run the exporter with a local Node version matching the repository requirements. It opens the source read-only, validates stored dates and rates, and writes immutable packs before publishing their small indexes. It contacts no provider and exports no credentials or personal preferences. Generated data stays outside Git. Market data retains its provider's terms independently of the code licence.

Each currency index points to the last completed year, recent five completed years and all completed observations. Every original daily value remains available for zoom and selected-period statistics. Current-year monthly/annual packs come from the API. A missing index means the server has no static publication, so the app uses its bounded database route; a missing or corrupt file referenced by a published index fails closed instead of silently amplifying database work.

Re-export and rebuild after a historical correction or at the start of a new year. Keep existing immutable files when updating a publication so cached indexes remain resolvable. Content hashes are stable for unchanged observations, including empty packs. A new index is checked hourly; known immutable files can be retained indefinitely. Configure your static server to serve hashed pack files with `Cache-Control: public, max-age=31536000, immutable` and currency indexes with `public, max-age=3600`. The ordinary app also keeps validated packs on-device, independently of HTTP caching.

## Offline and resource bounds

No complete archive is downloaded during startup or offline installation. Only requested packs enter the separate 32 MiB / 1,024-entry IndexedDB store. Downloads run in the history worker, with six concurrent requests, byte limits, date/rate validation and static-file checksum checks. Saved chart responses keep their existing cache and remain usable offline. Newer storage formats are preserved by older clients rather than overwritten.

The export contains observed reference data, not invented intraday ticks. The 24H transport, pair reversal, amount scaling, zoom, selection handles, daily high/low/change calculations and both visual designs retain their previous behaviour.
