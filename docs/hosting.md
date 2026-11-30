# Public self-hosting

Use one Docker instance per SQLite rate database. The supplied container runs without root privileges,
with a read-only root filesystem, writable `/data` and temporary `/tmp`, no extra capabilities, and limits
of 512 MiB, one CPU and 128 processes. Adjust `NOAT_MEMORY_LIMIT` and `NOAT_CPU_LIMIT` for your machine;
measure usage during history imports as well as ordinary browsing.

`deploy/nginx.conf` is an optional HTTPS reverse-proxy example for nginx on the same host. Replace its
domain and certificate paths, set `ORIGIN` to that exact HTTPS origin, and set
`ADDRESS_HEADER=x-noat-proxy-ip`. Validate with `nginx -t` before reloading nginx. The proxy replaces that
header with its own observed client address. Keep the supplied `127.0.0.1:3000` binding: do not expose a
direct route around the proxy. Additional proxies need an explicitly trusted real-IP configuration.

The example limits history and rate requests separately. It bounds request
bodies and stalled connections, returns `429` with `Retry-After`, and leaves app assets outside API
budgets. The application also checks request budgets before database work. Limits apply per
address and may need tuning for shared networks. Application counters reset on process restart; the
proxy provides an additional independent boundary. Neither is a guarantee against distributed abuse. The Node app has no shared 1,200-read cutoff: each client
gets its own allowance (300 rate reads and 60 history reads per minute). A bounded 20,000-entry address map
per scope prevents unbounded bookkeeping. Provider quotas are separate: the background collector shares
one upstream feed across all browsers, and its persisted provider budgets prevent excessive upstream calls.

Each installation uses its own provider credentials. There is no account service in this distribution. No requests need
to pass through another Noat installation. Never put provider credentials in browser configuration.

The production image uses Node 24 on Alpine 3.23. The build traces the server and documented maintenance
commands, copying their required files and licences into the runtime. JavaScript package managers, compilers, tests,
development tools and local configuration stay out of the image. Both stages use matching musl-based Node
and Alpine versions. Re-run the container and offline checks when adding native dependencies or commands;
unexpected unresolved imports fail packaging rather than silently producing an incomplete image.

The Docker build context is an explicit list of build inputs; `.env` and local database files are excluded.
Supply your own credentials at runtime through Compose's `.env`, and never publish that file or a database
backup. Refresh base images and security packages with `docker compose build --pull`, then recreate the app.
See the [public-release security review](public-release-review-2026-11-30.md) for the latest image measurements,
checks and their limits. A smaller image is not a guarantee against application or infrastructure vulnerabilities.

Public rate, history and index JSON is gzip-compressed by the Node server when the client accepts it.
An 8 MiB/64-entry content cache reuses compressed bodies; identical work is coalesced and concurrent
compression is bounded. Responses with cookies and private/no-store responses are excluded. A reverse
proxy may also provide compression, but should respect existing `Content-Encoding` and `Vary` headers.
Static assets continue to use the Node adapter's precompressed files.

Rate collection stays independent of browser tabs. A hidden browser pauses its delivery requests and
refreshes on return. Matrix/provider fetches and archive maintenance no longer hold subsequent minute
publication open. If a public database read fails, a validated shared bootstrap cached within the last
day can still serve conversions with its original dates and `X-Noat-Stale: true`; the UI does not announce
that fallback as a new update. Browser-saved rates remain available independently of this server cache.

# Backups and restoration

Stop Noat before copying the complete `noat-data` volume, including SQLite journal files. Resume it
after the copy completes. Encrypt private backups and keep a copy away from the Docker host.

Test restoration into a **new, empty volume** and a separate container with `NOAT_DISABLE_INGEST=true`.
Check `PRAGMA integrity_check`, the saved rate revision, history row counts and `/api/health` before using
the restored data. Start the restored instance only after stopping the original collector; two instances
must not share the same live provider key. A successful archive command alone is not a restoration test.

Before upgrading, record the image/version and take a database backup. Migrations may make an older image
incompatible with the new database; rollback may require restoring the matching backup. Never restore
over a running database, and never use `docker compose down --volumes` as an upgrade step.

# Release checks

Run type checks, unit/integration tests, the browser suite and production offline tests for each
release. Verify the actual container with its resource and filesystem restrictions. The shared transport
contract treats successful minute HTTP snapshots as healthy updates; a rejected optional socket does not
disable conversion. Keep cached rates and raw user input through outages, and show real observation ages.

References: [nginx request limits](https://nginx.org/en/docs/http/ngx_http_limit_req_module.html),
[proxy headers and timeouts](https://nginx.org/en/docs/http/ngx_http_proxy_module.html).

## Optional historical import

The default image excludes the bulk currency-history CLI. The `maintenance` Compose profile builds a separate
`history-tools` target only when explicitly requested. It shares the data volume but has no network listener
and no provider credentials. Back up the volume and stop the web container during a bulk import; see the
[bounded, resumable import commands](../README.md#history). Normal daily collection and chart reads are unchanged.
