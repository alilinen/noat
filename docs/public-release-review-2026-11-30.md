# Public release review — 30 November 2026

**What this repo does:** Noat is a Docker-hosted currency converter and currency-strength viewer. One Node process collects shared data into SQLite; browsers keep their own preferences and offline caches. This review assumes the documented single-instance homelab deployment with a 512 MiB memory limit, one CPU and an HTTPS reverse proxy when exposed beyond the host.

The review covers the public source, its reachable Git history and release tags, the built Linux ARM64 image, and the documented maintenance image. It does not publish or change a live installation. The audit started at `7b985e8`; the changes accompanying this report address the findings below.

## Must fix — resolved

1. **A clean Docker build omitted its configuration and server entry point.**
   - **What this is:** `.dockerignore` selects the files Docker can copy into its build.
   - **Problem:** It still selected the removed `svelte.config.js`, excluding `app.config.js` and `server.mjs`. Building an exported Git snapshot reproduced a failure resolving the configuration.
   - **Fix:** Include both current files. The actual runtime and separate history-tools targets build successfully.
   - **If skipped:** A new self-hoster following README cannot build the app.

2. **The minimal image omitted some bundled-code notices.**
   - **What this is:** Runtime dependency tracing keeps only files the server loads. It cannot recover package notices after a bundler has combined their code.
   - **Problem:** Asset notices and the external `ws` licence remained, but bundled framework notices and the copied Node binary's notices were missing.
   - **Fix:** Include the installed dependency notices at `/licenses/dependencies.txt`, without local filesystem paths or executable development tools. Retain the matching Node release's notice inside the image. Include the upstream notice omitted from the npm archives for `sirv` and `@polka/url`.
   - **If skipped:** The minimal distribution loses notices that accompany its third-party code. Sources: [Node's release licence](https://raw.githubusercontent.com/nodejs/node/v24.22.3/LICENSE), [sirv licence](https://raw.githubusercontent.com/lukeed/sirv/v3.0.2/license), [Polka licence](https://raw.githubusercontent.com/lukeed/polka/v1.0.0-next.29/license). Dependency inventory uses [pnpm's licence command](https://pnpm.io/cli/licenses).

## Should fix — resolved

3. **Production chart and interaction checks had stale assumptions.**
   - **What this is:** The separate chart command verifies the packaged app, while the interaction suite verifies gestures and rendering.
   - **Problem:** Its fixtures assumed a fresh visitor still started with GBP and did not explicitly model the older history API. An index-renderer test also consumed the rate allowance shared by unrelated tests. A trackpad test measured its quiet interval outside the browser.
   - **Fix:** Use the explicit saved-device fixture and explicit compatibility responses. Give the index-renderer test its own verified fixture and measure the gesture interval in the browser. Both build aliases now share the notice-generation step. No production limits or gesture behaviour were relaxed.
   - **If skipped:** The checks produce failures determined by changed defaults, other tests' request volume and timing.

4. **The example proxy did not apply its history limit to every history endpoint.**
   - **What this is:** nginx applies a stricter request rate to history work than ordinary rate snapshots.
   - **Problem:** Reusable packs and indices fell into the general API rule. Application admission still protected them, but the independent proxy rule was inconsistent.
   - **Fix:** Include packs and both indices endpoints in the history rule. The updated configuration passed `nginx -t` in an isolated container.
   - **If skipped:** Those endpoints receive the weaker proxy allowance.

The public specification also now describes device-local indices preferences consistently, and the older security report points to its completed follow-ups and this review instead of presenting resolved findings as open.

## Security and privacy evidence

- Gitleaks found no credentials in the publishable tree or reachable public Git history. Additional checks compared configured local secret values against source and packaged output without printing those values.
- Reachable file, commit and tag objects contained no former operator name/email, personal home-directory path or private deployment identifiers. Authors, committers and annotated taggers use `Noat contributors <contributors@noat.invalid>`. Third-party copyright notices retain their own authors' attribution.
- `.env.example` contains empty provider credential fields. Actual environment files, Git metadata and local databases are outside the Docker build context. README requires operators to supply their own optional keys at runtime.
- The complete dependency audit reports zero known advisories. Trivy, with its 30 November advisory database, reports zero known OS/detected-package vulnerabilities in the final image. The separate dependency audit covers packages whose code is bundled and may not be identified by an image scanner.
- Twenty production HTTP probes passed: private/removed services and sensitive file paths are unavailable; malformed paths and queries, request bodies and unsupported methods are rejected; framing and MIME protections cover success and error responses.
- The compiled shell's enforced content security policy rejects injected inline JavaScript while allowing charts, editing and offline workers. All SQL values from request parameters use bindings; dynamic identifiers come from fixed internal choices. Provider hosts are fixed, responses are bounded and validated, and credentials stay in the backend.
- The server exposes HTTP only. SQLite lives on its data volume, has no database network listener, and was not retrievable through HTTP probes. Conversion amounts and local preferences have no server write endpoint in this distribution.
- Public caches reject private/no-store responses and cookies. Provider budgets persist across restarts. Per-client admission, bounded caches and cold history work remain in place; no shared read quota allows one client to consume every visitor's allowance.

## Requirements and verification

| Requirement | Evidence |
| --- | --- |
| MIT source; Docker self-hosting only | MIT licence, Compose instructions and public/private source separation checked |
| No accounts, sign-in, QR transfer or history-import UI | Feature-boundary tests; removed API routes return 404; bulk importer absent from the web image |
| Optional documented history maintenance | Separate image builds; synthetic cached month imports with networking disabled; rerun skips it safely |
| Shared backend collection and SQLite persistence | Fresh keyless instance collected 189 quoted assets and 40 indices; rates and daily request budget survived restart; database integrity returned `ok` |
| Local preferences, first-visit defaults, themes and interactions | 174 interaction tests passed in the final full run |
| Domain, storage, admission and provider logic | 115 unit/integration tests passed, without skips |
| Offline operation and packaged browser security | All 24 production offline checks passed against the final restricted container |
| Chart behaviour in both themes and motion modes | All four production chart journeys passed against the final container |
| Build and type safety | Clean Docker build; type checking reports zero errors and warnings; Compose configuration and nginx syntax checks pass |

The first broad test runs exposed the fixture/timing issues described above. Their corrections were followed by a complete passing interaction run and passing production offline/chart runs. The application design and offline implementation were not changed for this review.

The final web image is **155,419,039 bytes (155.4 MB)** uncompressed on Linux ARM64. Its ID is `sha256:5eb21255dd94d9379741900008bcf30db0fe8a573e1c425c4e71e19ea2ffa261`. Restoring notices adds approximately 0.59 MB; registry download size differs. The image runs as UID 1000 with a read-only root, dropped capabilities, temporary `/tmp` and the documented resource limits. Package managers and the bulk importer are absent. The final packaged-output audit covered 924 files with no findings. The dependency notice URL returns HTTP 200 as plain text.

Temporary test containers and databases are removed after verification. Real provider credentials, production databases and the live app are not modified.

## Nice to have

5. **Automate the release gate before subsequent releases.**
   - **What this is:** The release checks are documented commands, currently run manually.
   - **Problem:** The stale Docker allowlist and history fixtures survived earlier source-only checks.
   - **Fix:** Run clean-checkout Docker packaging, dependency/secret scans and production offline checks in a release workflow; keep workflow tokens read-only and do not provide provider secrets to pull requests.
   - **If skipped:** Future maintainers must repeat this manual gate to catch packaging regressions. This is a maintenance improvement, not an unresolved exploit in the reviewed image.

**Verdict:** no unresolved release-blocking defect or credential exposure was found in the reviewed public source and final image. The repository is ready for publication once the intended GitHub destination is accessible. Review the current main branch; earlier release tags predate these fixes.

**Not checked:** every line of UI code, a new physical-iPhone run, native Linux AMD64 execution, operators' proxy/TLS/firewall settings, other clones or unreachable/server-retained Git objects, old distributed images, third-party backups, new operators' provider entitlements, or resistance to sustained distributed attacks. GitHub repository security settings require access to the destination. This is a dated engineering review, not a guarantee against undiscovered vulnerabilities or a legal audit of provider data rights.
