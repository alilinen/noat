# Public-release security and container review — 28 November 2026

Historical review: the publication privacy, shared-budget, framework and browser-header findings were addressed in the follow-ups below. See the [30 November publication review](public-release-review-2026-11-30.md) for the latest source, container and test results.

The original review below records the pre-simplification build.

**What this repo did at the initial review:** Noat is a self-hosted currency converter and currency-strength viewer, with server-side
rate collection, SQLite history, browser offline storage, and optional Google accounts backed by Postgres.

Assumed deployment: one Docker instance per rate database, behind an HTTPS reverse proxy, using the supplied
512 MiB/one-CPU limits. This review covers the public distribution and its reachable local Git history.
It does not establish production capacity or assess another deployment.

## Publication privacy

- Gitleaks found **zero secrets** in **498 publishable working files** and all **four reachable commits**.
  A separate pattern/privacy scan covered 602 historical file objects and checked credential URLs, private
  keys, common service-token formats, secret assignments, email addresses and local user paths.
- Matches were explicit test credentials, example URLs and the secret-scanner's own test strings. No actual
  provider credentials, account passwords, private keys or personal filesystem paths were found in those files.
- Local `.env` is ignored by Git. Its secret fields are blank in this checkout. `.env.example` contains empty
  credential fields and local defaults. The Docker context excludes environment files, including nested ones.
- **Git authorship is personal metadata:** the existing commits contain an author's name and email address.
  Publishing those commits publishes that identity. No history or authorship was rewritten. A private identity
  requirement needs a separate decision before publication; a future no-reply email does not alter old commits.
- A negative scan is evidence, not proof that arbitrary secrets can never exist. Re-run scanning against the
  exact commit and image selected for release. Ignoring a filename does not remove an earlier committed copy.

## Must fix before relying on availability at scale

1. **A small distributed burst can exhaust the shared API budget.** `src/lib/server/request-budget.ts` allows
   only 1,200 requests per scope per minute across all clients. Four addresses making 300 permitted rate reads
   each make a previously unseen address receive a rejection until reset. This was reproduced directly against
   admission logic. Static files and saved offline data remain available, but fresh data becomes unavailable to
   other visitors. Move shared cached reads outside the global expensive-work budget, retain per-client limits,
   and separately bound database/cache-miss concurrency; verify with a mixed legitimate/abusive traffic test.
   This behavior was documented, not changed in this review. Raising the global number alone is not a fix.

## Should fix

2. **Plan a tested framework security upgrade.** The final image still reports four SvelteKit advisories
   against 2.70.4: one high, one medium and two low. The high and medium issues require experimental remote
   functions, which are disabled and unused here. Noat also has no enhanced form actions and does not copy
   untrusted cache-control headers into prerendered pages. No exploitable path for these was found in this app.
   Upgrade to a compatible patched framework (the remote-function fixes are in 3.1.1+) before enabling those
   features, and run the account, chart and offline suites during that migration. Do not treat an unused feature
   as permanently exempt from maintenance. Sources: [remote-function denial of service](https://github.com/sveltejs/kit/security/advisories/GHSA-3r8g-jcqq-3p5j),
   [private batch collision](https://github.com/sveltejs/kit/security/advisories/GHSA-6cf5-gc4q-fm3x),
   [enhanced-form redirect](https://github.com/sveltejs/kit/security/advisories/GHSA-pfhg-q3qv-9q6r),
   [prerendered-header injection](https://github.com/sveltejs/kit/security/advisories/GHSA-27mw-82g8-phjj).

3. **Add browser security headers at the serving boundary.** The served document has no CSP, frame restriction,
   nosniff or explicit referrer policy, and the supplied proxy does not add them. An external site can frame the
   app and overlay misleading controls; browser storage and account actions deserve protection from that.
   Add an appropriate `frame-ancestors`/`X-Frame-Options` policy and the other headers to the actual static/HTML
   serving layer. Test a CSP with the chart worker, QR scanner and offline shell before enforcing it. No script
   injection was demonstrated; this is missing defense in depth, not a claim of an existing XSS exploit.

## Nice to have

4. **Automate checks on the artifact being published.** Keep secret-history and current-tree scans, a container
   vulnerability scan and the production offline suite in the release workflow. Base tags move and new
   advisories appear. Record the built image digest and refresh it regularly; the results below are dated.

## Changes made

- README now requires editing `.env` with the operator's own optional provider/account credentials before
  starting Compose, explains the keyless option, and distinguishes runtime secrets from image build inputs.
- Docker uses an allowlist of build inputs. Local credentials, databases, Git metadata and unrelated project
  artifacts do not enter the build context. Local provider variable files also have a Git ignore rule.
- A build-only `@vercel/nft` trace packages the built server, required dependency files, licences and maintenance
  commands. This removes optional build-tool peer dependencies that `pnpm prune --prod` retained. Static assets,
  migrations and the commands documented in README remain available.
- The final runtime contains Node's matching Alpine binary, required system libraries and certificates,
  with available Alpine security updates applied. npm, pnpm, Yarn and development tooling are absent. The
  non-root user, health check, persistent data path and Compose restrictions are retained.
- An offline test now reads the service-worker asset list from the server under test, instead of incorrectly
  comparing a container against a different host build.

## Measured container size

Uncompressed local Docker image sizes on Linux ARM64; registry download sizes and other architectures differ.
All three measurements use the current application source, including the prior uPlot changes.

| Build | Bytes | Decimal MB |
| --- | ---: | ---: |
| Original Dockerfile | 435,263,529 | 435.3 |
| Traced dependencies, original Debian base | 264,678,973 | 264.7 |
| Final Alpine runtime with security updates | 161,707,343 | 161.7 |

The final image is **62.8% smaller**, saving **273.6 MB**. Its application dependency directory is about
3 MiB. The older pre-existing local image was approximately 496 MB; it is not the like-for-like baseline above.

## Security checks and validation

- Trivy's final image scan: **no known OS-package findings** at review time; the four SvelteKit findings above
  remain. The dependency audit of the full development tree still reports six advisories, including the
  development-only esbuild server issue and cookie's untrusted-name/path/domain issue. Noat does not run that
  esbuild server or set cookie metadata from user input. Do not interpret the image scan as a clean dependency
  audit or as analysis of every bundled function.
- Type checking: zero errors/warnings. Unit suite: 112 passed, one optional Postgres test skipped. Postgres
  behavior was separately exercised against the actual container and a disposable database.
- Container API checks exercised real session validation, private cache headers, missing-session rejection,
  cross-origin rejection, owner isolation, optimistic revisions, oversized bodies, invalid history arguments,
  Google authorization-URL creation and cascading account deletion.
- Both migrations, a synthetic history download/import, a resumable import rerun, index initialization and
  provider retry backoff passed inside the restricted runtime. WebSockets worked without optional native
  accelerators. No live provider keys were used for these tests.
- All **21 production offline/browser checks passed** against the final patched container, covering Pocket and Signal, both modules, cached chart history, calculator
  and preference panels, fonts, offline startup, module isolation and service-worker updates.
- Public caches reject private/no-store responses and cookies. Preference writes derive ownership from the
  validated session. SQL input is bound, QR imports are validated, and the calculator does not evaluate code.

**Verdict:** no credential leak was found that blocks publishing the code. Resolve the Git-identity preference
before publication if anonymity is required. The image is substantially smaller and its OS findings are
addressed. The shared-budget availability issue and framework/browser hardening remain follow-up work; this
is not a guarantee that a public deployment cannot be disrupted.

**Not checked:** actual Google consent/callback configuration with real credentials; live provider entitlements;
internet-scale abuse/DDoS resistance; deployed reverse-proxy/TLS settings; x86-64 execution; remote-only branches,
deleted/unreachable Git objects, backups, issue trackers or attachments. No repository was published or history rewritten.

## Follow-up: public Docker simplification and publication privacy

Completed on 28 November 2026 after the owner approved anonymous public history and a local-only setup model.
This section supersedes the original Git-identity and shared-budget findings above.

- Rewrote every public branch and release tag to `Noat contributors <contributors@noat.invalid>` for authors,
  committers and annotated taggers. Forgejo's public-repo refs were updated atomically with explicit expected
  old values. Commit trees were preserved. Local old reflogs and unreachable objects were pruned, and the
  temporary rewrite mirror was removed. All 725 reachable objects and current publishable files had zero
  matches for the former author name/email. Future local commits use the generic identity.
- This verifies published Git refs and this checkout, not other clones, forge backups or server-side
  unreachable objects. Existing clones should be replaced or carefully reset before pushing again. The
  remote may need administrator garbage collection to remove retained unreachable objects.
- Removed the shared 1,200-request cutoff from the Node read limiter. Per-client limits remain (300 rate
  reads, 60 history reads per minute), with bounded address bookkeeping. A regression confirms four clients
  exhausting their own allowances do not block a fifth. Provider budgets and shared collection are separate.
- Removed account endpoints, Google authentication, QR transfer, Postgres migrations and their libraries from
  the public distribution. Device preferences, a confirmed device reset, both designs, charts and offline
  behavior remain. No sign-in service is exposed by the Docker image.
- Bulk currency-history import now uses a separate, explicitly built maintenance image and a named Compose
  profile. The normal image has no bulk-import script and ordinary startup does not run it. Normal daily
  collection and archived chart reads remain. README documents keys, LAN binding and bounded imports.

### Final container and checks

The final web image is **155,454,541 bytes (155.5 MB)** on Linux ARM64: **64.3% smaller** than the original
435.3 MB baseline and 6.3 MB smaller than the first optimized image. The optional history-tools image is
155,551,794 bytes and shares most layers with the web image. Download sizes differ from these local sizes.

- Redacted Gitleaks scan: **zero findings in 479 publishable files**, including uncommitted changes.
- Type checks: zero errors/warnings. Public units: **101 passed**. Production Docker offline/browser suite:
  **21 passed**, plus the self-hosted feature-boundary test (no account/transfer menu, no discovery requests,
  removed endpoints return 404, confirmed local reset, calculator and persisted edits).
- The actual restricted container runs as UID 1000, without package managers or account/QR dependencies.
  The opt-in importer imported a synthetic cached month and skipped it on rerun with networking disabled.
- A scan of the exported final image found **zero known OS or detected package vulnerabilities** in the
  downloaded advisory database. Bundled framework code is not fully represented by package discovery:
  the full development dependency audit still reports **five advisories** (four SvelteKit, one cookie).
  The framework exposure analysis and browser-header hardening recommendations above remain applicable.
- The separate deployment's retained account/transfer behavior passed 13 browser tests, account database
  integration, and its offline journeys, including unopened panels. A fresh local test database needed
  initialization before the indices checks; those checks passed after seeding the verified dataset.

No new application release or feature commit was pushed during this follow-up; only the requested public
Git identity rewrite was pushed. No production collector, database or web deployment was changed.

## Follow-up: pre-launch hardening

Completed on 28 November 2026. The earlier findings above remain the original review record; this section supersedes its dependency and browser-header status.

- Upgraded to SvelteKit 3.4.1, adapter-node 6.0.6 and compatible PWA/TypeScript tooling. Updated configuration, import aliases and explicit server-only environment declarations. A fresh complete dependency audit reports zero advisories, including development dependencies.
- Added canonical API path and method validation before protected work. Encoded route aliases and unknown API endpoints fail closed. Health now reports process liveness without querying the database and uses normal read admission.
- Limited simultaneous distinct cold history jobs to eight and pending packs to 256. Overlapping callers still share work; rejection and failures release capacity and preserve cached charts. Existing reusable-pack and static-history delivery remains intact.
- Added anti-framing, nosniff, referrer and permissions headers to dynamic responses and the production static server. The generated HTML CSP permits the required hashed bootstrap scripts and same-origin assets/workers, while rejecting an injected inline script. Inline styles remain permitted for chart positioning and gestures.
- Kept Pocket and Signal layouts, calculator, gestures, chart selection/zoom, cached startup and offline behaviour. UI code changes for this security work are import migrations, not a redesign.

Validation: 110 public unit tests; all 149 interaction cases covered by the full run and targeted reruns; 21 offline tests and two new production CSP/offline tests passed. Some old browser fixtures needed to explicitly simulate an older history backend after the earlier pack-delivery change. The indices startup tests now isolate their data instead of consuming the shared test server's IP budget. Type checking, production build and traced-runtime packaging passed.

Repeated scans found no configured provider credentials in publishable source, browser output or reachable Git blobs. Gitleaks found no secrets in either publishable files or the public Git history; public commit identities remain generic. Local operator environment files remain excluded. These checks do not cover other clones, unreachable server objects, old distributed images or third-party backups.

Run the container with `node server.mjs` (the Dockerfile and `pnpm start` do this), since bypassing the wrapper with `node build` would omit static-response headers. A health response confirms liveness, not provider freshness or database readiness. Keep any reverse proxy's trusted-client configuration aligned with the existing per-client limits. Offline availability and bounded work reduce disruption; they cannot guarantee a public server stays available against every sustained attack.
